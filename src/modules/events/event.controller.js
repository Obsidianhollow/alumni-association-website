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

  return { value };
};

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
      "The next chapter of our alumni journey is waiting to unfold. Another opportunity to reconnect, celebrate our roots and create new memories together.",
    eventDate: new Date("2027-01-09"),
    time: "To be announced",
    venue: "To be announced",
    imageHeading: "The Story Continues",
    image: { url: "/images/events/retrace-2027.jpg", fileId: "" },
  },
];

export const seedOriginalEvents = async () => {
  if ((await Event.countDocuments()) > 0) return;
  await Event.insertMany(ORIGINAL_EVENTS);
};

export const getPublishedEvents = async (req, res) => {
  const events = await Event.find({ isPublished: true })
    .select("title category description eventDate time venue imageHeading image")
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

  if (req.file) {
    image = await uploadEventImage(req.file);
  }

  let event;

  try {
    event = await Event.create({
      ...parsed.value,
      image,
      createdBy: req.admin._id,
    });
  } catch (error) {
    await deleteFromImageKit(image.fileId);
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
  let uploaded = null;

  if (req.file) {
    uploaded = await uploadEventImage(req.file);
  }

  Object.assign(event, parsed.value, { updatedBy: req.admin._id });
  if (uploaded) event.image = uploaded;

  try {
    await event.save();
  } catch (error) {
    await deleteFromImageKit(uploaded?.fileId);
    throw error;
  }

  if (uploaded && previousFileId) await deleteFromImageKit(previousFileId);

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
