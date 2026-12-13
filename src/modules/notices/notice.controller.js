import mongoose from "mongoose";

import Notice from "../../models/Notice.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";
import { uploadToImageKit, deleteFromImageKit } from "../../utils/imageKit.js";

export const NOTICE_FILE_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const sendError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const normalizeTitle = (value) =>
  typeof value === "string" ? value.trim() : "";

const findNotice = async (req, res) => {
  const { noticeId } = req.params;

  if (!mongoose.isValidObjectId(noticeId)) {
    sendError(res, 400, "Invalid notice ID.");
    return null;
  }

  const notice = await Notice.findById(noticeId);

  if (!notice) {
    sendError(res, 404, "Notice not found.");
    return null;
  }

  return notice;
};

// ==========================================
// PUBLIC
// ==========================================

export const getPublishedNotices = async (req, res) => {
  const notices = await Notice.find({ isPublished: true })
    .select("title file createdAt")
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  return res.status(200).json({
    success: true,
    message: "Notices fetched.",
    data: notices,
  });
};

// ==========================================
// ADMIN
// ==========================================

export const getAllNotices = async (req, res) => {
  const notices = await Notice.find()
    .populate("createdBy", "fullName")
    .sort({ createdAt: -1 })
    .lean();

  return res.status(200).json({
    success: true,
    message: "Notices fetched.",
    data: notices,
  });
};

export const createNotice = async (req, res) => {
  const title = normalizeTitle(req.body?.title);

  if (!title || title.length > 200) {
    return sendError(res, 400, "Title is required (up to 200 characters).");
  }

  if (!req.file) {
    return sendError(res, 400, "Please attach an image or PDF.");
  }

  const extension = NOTICE_FILE_EXTENSIONS[req.file.mimetype];
  const uploaded = await uploadToImageKit({
    buffer: req.file.buffer,
    mimetype: req.file.mimetype,
    fileName: `notice-${Date.now()}.${extension}`,
    folder: "/alumni-notices",
    tags: ["notice"],
    errorMessage: "Unable to upload the notice file. Please try again.",
  });

  let notice;

  try {
    notice = await Notice.create({
      title,
      file: { ...uploaded, mimeType: req.file.mimetype },
      isPublished: req.body?.isPublished !== "false",
      createdBy: req.admin._id,
    });
  } catch (error) {
    await deleteFromImageKit(uploaded.fileId);
    throw error;
  }

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "create",
    module: "notices",
    targetId: notice._id,
    targetType: "Notice",
    details: { title },
    req,
  });

  return res.status(201).json({
    success: true,
    message: "Notice published.",
    data: notice,
  });
};

export const updateNotice = async (req, res) => {
  const notice = await findNotice(req, res);

  if (!notice) return;

  const changes = {};

  if (req.body?.title !== undefined) {
    const title = normalizeTitle(req.body.title);

    if (!title || title.length > 200) {
      return sendError(res, 400, "Title is required (up to 200 characters).");
    }

    changes.title = title;
  }

  if (req.body?.isPublished !== undefined) {
    if (typeof req.body.isPublished !== "boolean") {
      return sendError(res, 400, "isPublished must be true or false.");
    }

    changes.isPublished = req.body.isPublished;
  }

  if (!Object.keys(changes).length) {
    return sendError(res, 400, "Nothing to update.");
  }

  Object.assign(notice, changes, { updatedBy: req.admin._id });
  await notice.save();

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "edit",
    module: "notices",
    targetId: notice._id,
    targetType: "Notice",
    details: changes,
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Notice updated.",
    data: notice,
  });
};

export const deleteNotice = async (req, res) => {
  const notice = await findNotice(req, res);

  if (!notice) return;

  await notice.deleteOne();
  await deleteFromImageKit(notice.file.fileId);

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "delete",
    module: "notices",
    targetId: notice._id,
    targetType: "Notice",
    details: { title: notice.title },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Notice deleted.",
  });
};
