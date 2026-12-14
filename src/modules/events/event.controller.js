import mongoose from "mongoose";

import Event from "../../models/Event.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";
import { uploadToImageKit, deleteFromImageKit } from "../../utils/imageKit.js";

export const EVENT_IMAGE_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const sendError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const trim = (value) => (typeof value === "string" ? value.trim() : "");

const parseEvent = (body) => {
  const eventDate = new Date(body?.eventDate);
  const value = {
    title: trim(body?.title),
    category: trim(body?.category),
    description: trim(body?.description),
    eventDate,
    time: trim(body?.time),
    venue: trim(body?.venue),
    imageHeading: trim(body?.imageHeading),
    registrationUrl: trim(body?.registrationUrl),
    showPopup: body?.showPopup === "true" || body?.showPopup === true,
    isPublished: body?.isPublished !== "false",
  };

  if (!value.title || value.title.length > 150) {
    return { error: "Title is required (up to 150 characters)." };
  }
  if (!value.category || value.category.length > 80) {
    return { error: "Category is required (up to 80 characters)." };
  }
  if (!value.description || value.description.length > 2000) {
    return { error: "Description is required (up to 2000 characters)." };
  }
  if (Number.isNaN(eventDate.getTime())) {
    return { error: "A valid event date is required." };
  }
  if (value.time.length > 80 || value.venue.length > 200 || value.imageHeading.length > 120) {
    return { error: "Time, venue or image heading is too long." };
  }
  if (value.registrationUrl.length > 500) {
    return { error: "Registration link is too long." };
  }
  if (value.registrationUrl) {
    try {
      const url = new URL(value.registrationUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        return { error: "Registration link must start with http or https." };
      }
    } catch {
      return { error: "Registration link must be a valid URL." };
    }
  }

  return { value };
};

const clearOtherPopups = (eventId) =>
  Event.updateMany(
    { _id: { $ne: eventId }, showPopup: true },
    { showPopup: false }
  );

const uploadEventImage = (file) =>
  uploadToImageKit({
    buffer: file.buffer,
    mimetype: file.mimetype,
    fileName: `event-${Date.now()}.${EVENT_IMAGE_EXTENSIONS[file.mimetype]}`,
    folder: "/alumni-events",
    tags: ["event"],
    errorMessage: "Unable to upload the event image. Please try again.",
  });

// The four Retrace meets that used to be hardcoded. Inserted once, then editable.
const ORIGINAL_EVENTS = [
  {
    title: "Alumni Meet Retrace 2023",
    category: "THE BEGINNING",
    description:
      "A gathering that brought our alumni community together and celebrated the memories, friendships and connections that make our school special.",
    eventDate: new Date("2023-12-16"),
    time: "Details to be updated",
    venue: "Details to be updated",
    imageHeading: "A Journey Begins",
    image: { url: "/images/events/retrace-2023.jpg", fileId: "" },
  },
  {
    title: "Alumni Meet Retrace 2024",
    category: "ANOTHER CHAPTER",
    description:
      "Another memorable chapter in our alumni journey. A time to reconnect with old friends, revisit familiar memories and strengthen lifelong bonds.",
    eventDate: new Date("2024-12-21"),
    time: "Details to be updated",
    venue: "Details to be updated",
    imageHeading: "Stronger Together",
    image: { url: "/images/events/retrace-2024.jpg", fileId: "" },
  },
  {
    title: "Alumni Meet Retrace 2026",
    category: "MEMORIES THAT STAY",
    description:
      "A celebration of shared memories, familiar faces and the special connection that continues to unite generations of our school community.",
    eventDate: new Date("2026-01-24"),
    time: "Details to be updated",
    venue: "Details to be updated",
    imageHeading: "Campus Moments",
    image: { url: "/images/events/retrace-2026.jpg", fileId: "" },
  },
  {
    title: "Alumni Meet Retrace 2027",
    category: "UPCOMING GATHERING",
    description:
      "Reconnect, relive and reunite at Retrace 2027. Meet old friends and fellow alumni at AGCS Haldia. Registration fee ₹700.",
    eventDate: new Date("2027-01-09"),
    time: "4 PM onwards",
    venue: "AGCS Haldia",
    imageHeading: "Retrace 2027",
    image: { url: "/images/events/retrace-2027.jpg", fileId: "" },
    popupImage: { url: "/images/events/retrace-2027-poster.jpg", fileId: "" },
    registrationUrl:
      "https://docs.google.com/forms/d/e/1FAIpQLScaGxHPWED1xAga3m3DMCpFK_5n886E1zUj0pAorw7UhhZGYA/viewform",
    showPopup: true,
  },
];

export const seedOriginalEvents = async () => {
  if ((await Event.countDocuments()) > 0) return;
  await Event.insertMany(ORIGINAL_EVENTS);
};

export const getPublishedEvents = async (req, res) => {
  const events = await Event.find({ isPublished: true })
    .select(
      "title category description eventDate time venue imageHeading image popupImage registrationUrl showPopup"
    )
    .sort({ eventDate: 1 })
    .lean();

  return res.status(200).json({
    success: true,
    message: "Events fetched.",
    data: events,
  });
};

export const getAllEvents = async (req, res) => {
  const events = await Event.find().sort({ eventDate: -1 }).lean();

  return res.status(200).json({
    success: true,
    message: "Events fetched.",
    data: events,
  });
};

export const createEvent = async (req, res) => {
  const parsed = parseEvent(req.body);
  if (parsed.error) return sendError(res, 400, parsed.error);

  let image = { url: "", fileId: "" };
  let popupImage = { url: "", fileId: "" };

  if (req.files?.image?.[0]) {
    image = await uploadEventImage(req.files.image[0]);
  }
  if (req.files?.popupImage?.[0]) {
    popupImage = await uploadEventImage(req.files.popupImage[0]);
  }

  let event;

  try {
    event = await Event.create({
      ...parsed.value,
      image,
      popupImage,
      createdBy: req.admin._id,
    });
    if (event.showPopup) await clearOtherPopups(event._id);
  } catch (error) {
    await deleteFromImageKit(image.fileId);
    await deleteFromImageKit(popupImage.fileId);
    throw error;
  }

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "create",
    module: "events",
    targetId: event._id,
    targetType: "Event",
    details: { title: event.title },
    req,
  });

  return res.status(201).json({
    success: true,
    message: "Event created.",
    data: event,
  });
};

export const updateEvent = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.eventId)) {
    return sendError(res, 400, "Invalid event ID.");
  }

  const event = await Event.findById(req.params.eventId);
  if (!event) return sendError(res, 404, "Event not found.");

  const parsed = parseEvent(req.body);
  if (parsed.error) return sendError(res, 400, parsed.error);

  const previousFileId = event.image?.fileId;
  const previousPopupFileId = event.popupImage?.fileId;
  let uploaded = null;
  let uploadedPopup = null;

  if (req.files?.image?.[0]) {
    uploaded = await uploadEventImage(req.files.image[0]);
  }
  if (req.files?.popupImage?.[0]) {
    uploadedPopup = await uploadEventImage(req.files.popupImage[0]);
  }

  Object.assign(event, parsed.value, { updatedBy: req.admin._id });
  if (uploaded) event.image = uploaded;
  if (uploadedPopup) event.popupImage = uploadedPopup;

  try {
    await event.save();
    if (event.showPopup) await clearOtherPopups(event._id);
  } catch (error) {
    await deleteFromImageKit(uploaded?.fileId);
    await deleteFromImageKit(uploadedPopup?.fileId);
    throw error;
  }

  if (uploaded && previousFileId) await deleteFromImageKit(previousFileId);
  if (uploadedPopup && previousPopupFileId) {
    await deleteFromImageKit(previousPopupFileId);
  }

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "edit",
    module: "events",
    targetId: event._id,
    targetType: "Event",
    details: { title: event.title },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Event updated.",
    data: event,
  });
};

export const deleteEvent = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.eventId)) {
    return sendError(res, 400, "Invalid event ID.");
  }

  const event = await Event.findById(req.params.eventId);
  if (!event) return sendError(res, 404, "Event not found.");

  await event.deleteOne();
  await deleteFromImageKit(event.image?.fileId);
  await deleteFromImageKit(event.popupImage?.fileId);

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "delete",
    module: "events",
    targetId: event._id,
    targetType: "Event",
    details: { title: event.title },
    req,
  });

  return res.status(200).json({ success: true, message: "Event deleted." });
};
