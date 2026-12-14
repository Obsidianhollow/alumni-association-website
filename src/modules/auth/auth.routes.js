
import express from "express";
import multer from "multer";

import {
  MEMBER_PHOTO_TYPES,
  registerMember,
  memberLogin,
  getMemberProfile,
  uploadMemberPhoto,
  memberLogout,
} from "./auth.controller.js";

import authenticateMember from "../../middleware/authenticateMember.js";

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!MEMBER_PHOTO_TYPES[file.mimetype]) {
      const error = new Error("Only JPG, PNG or WEBP photos are allowed.");
      error.statusCode = 400;
      return cb(error);
    }

    cb(null, true);
  },
}).single("photo");

const handlePhotoUpload = (req, res, next) => {
  photoUpload(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      error.statusCode = 400;
      error.message =
        error.code === "LIMIT_FILE_SIZE"
          ? "Photo cannot exceed 5 MB."
          : "Invalid photo upload.";
    }

    return next(error);
  });
};

const router = express.Router();

// ==========================================
// PUBLIC MEMBER ROUTES
// ==========================================

// Register new member
router.post("/register", registerMember);

// Member login
router.post("/login", memberLogin);

// ==========================================
// PROTECTED MEMBER ROUTES
// ==========================================

// Get logged-in member profile
router.get("/me", authenticateMember, getMemberProfile);

// Replace the photo shown on the public member card
router.post("/photo", authenticateMember, handlePhotoUpload, uploadMemberPhoto);

// Member logout
router.post("/logout", authenticateMember, memberLogout);

export default router;
