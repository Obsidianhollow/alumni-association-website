
import express from "express";

import {
  registerMember,
  memberLogin,
  getMemberProfile,
  memberLogout,
} from "./auth.controller.js";

import authenticateMember from "../../middleware/authenticateMember.js";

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

// Member logout
router.post("/logout", authenticateMember, memberLogout);

export default router;
