import express from "express";
import multer from "multer";

import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";

import {
  EVENT_IMAGE_EXTENSIONS,
  getPublishedEvents,
  getAllEvents,
  createEvent,
  updateEvent,
  deleteEvent,
} from "./event.controller.js";

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    if (!EVENT_IMAGE_EXTENSIONS[file.mimetype]) {
      const error = new Error("Only JPG, PNG or WEBP images are allowed.");
      error.statusCode = 400;
      return cb(error);
    }
    cb(null, true);
  },
}).fields([
  { name: "image", maxCount: 1 },
  { name: "popupImage", maxCount: 1 },
]);

const handleImageUpload = (req, res, next) => {
  imageUpload(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      error.statusCode = 400;
      error.message =
        error.code === "LIMIT_FILE_SIZE"
          ? "Event image cannot exceed 5 MB."
          : "Invalid event image.";
    }

    return next(error);
  });
};

const router = express.Router();

router.get("/", getPublishedEvents);

router.get(
  "/admin",
  authenticateAdmin,
  requirePermission("events.view"),
  getAllEvents
);

router.post(
  "/admin",
  authenticateAdmin,
  requirePermission("events.create"),
  handleImageUpload,
  createEvent
);

router.patch(
  "/admin/:eventId",
  authenticateAdmin,
  requirePermission("events.edit"),
  handleImageUpload,
  updateEvent
);

router.delete(
  "/admin/:eventId",
  authenticateAdmin,
  requirePermission("events.delete"),
  deleteEvent
);

export default router;
