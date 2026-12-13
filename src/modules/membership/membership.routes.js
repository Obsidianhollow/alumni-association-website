
import express from "express";

import authenticateMember from "../../middleware/authenticateMember.js";
import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";

import {
  submitMembershipApplication,
  getMyMembershipStatus,
  getAllMembershipApplications,
  getMembershipApplicationById,
  approveMembershipApplication,
  rejectMembershipApplication,
} from "./membership.controller.js";

const router = express.Router();

// ==========================================
// MEMBER ROUTES
// ==========================================

// Submit membership application
router.post(
  "/applications",
  authenticateMember,
  submitMembershipApplication
);

// Check own membership application status
router.get(
  "/my-application",
  authenticateMember,
  getMyMembershipStatus
);

// ==========================================
// ADMIN ROUTES
// ==========================================

// Get all membership applications
router.get(
  "/admin/applications",
  authenticateAdmin,
  requirePermission("membership.view"),
  getAllMembershipApplications
);

// Get individual application
router.get(
  "/admin/applications/:applicationId",
  authenticateAdmin,
  requirePermission("membership.view"),
  getMembershipApplicationById
);

// Approve application
router.patch(
  "/admin/applications/:applicationId/approve",
  authenticateAdmin,
  requirePermission("membership.approve"),
  approveMembershipApplication
);

// Reject application
router.patch(
  "/admin/applications/:applicationId/reject",
  authenticateAdmin,
  requirePermission("membership.reject"),
  rejectMembershipApplication
);

export default router;
