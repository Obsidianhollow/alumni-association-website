import express from "express";
import multer from "multer";

import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";

import {
  NOTICE_FILE_EXTENSIONS,
  getPublishedNotices,
  getAllNotices,
  createNotice,
  updateNotice,
  deleteNotice,
} from "./notice.controller.js";

const noticeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!NOTICE_FILE_EXTENSIONS[file.mimetype]) {
      const error = new Error("Only JPG, PNG, WEBP or PDF files are allowed.");
      error.statusCode = 400;
      return cb(error);
    }
    cb(null, true);
  },
}).single("file");

const handleNoticeUpload = (req, res, next) => {
  noticeUpload(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      error.statusCode = 400;
      error.message =
        error.code === "LIMIT_FILE_SIZE"
          ? "Notice file cannot exceed 5 MB."
          : "Invalid notice upload.";
    }

    return next(error);
  });
};

const router = express.Router();

// Public notice board
router.get("/", getPublishedNotices);

router.get(
  "/admin",
  authenticateAdmin,
  requirePermission("notices.view"),
  getAllNotices
);

router.post(
  "/admin",
  authenticateAdmin,
  requirePermission("notices.create"),
  handleNoticeUpload,
  createNotice
);

router.patch(
  "/admin/:noticeId",
  authenticateAdmin,
  requirePermission("notices.edit"),
  updateNotice
);

router.delete(
  "/admin/:noticeId",
  authenticateAdmin,
  requirePermission("notices.delete"),
  deleteNotice
);

export default router;
