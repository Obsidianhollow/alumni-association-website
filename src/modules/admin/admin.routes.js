
import express from "express";

// ADMIN CONTROLLER
import {
  adminLogin,
  getAdminProfile,
  adminLogout,
} from "./admin.controller.js";

// ADMIN ACCESS REQUEST CONTROLLER
import {
  submitAdminAccessRequest,
  getPendingAdminAccessRequests,
  approveAdminAccessRequest,
} from "./adminAccessRequest.controller.js";

// ADMIN INVITATION CONTROLLER
import {
  acceptAdminInvitation,
} from "./adminInvitation.controller.js";

// MEMBER MANAGEMENT CONTROLLER
import {
  getMemberDashboardStats,
  getAllMembers,
  getMemberById,
  approveMember,
  rejectMember,
} from "./memberManagement.controller.js";

// MIDDLEWARE
import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requireSuperAdmin from "../../middleware/requireSuperAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";

const router = express.Router();

// ========================================
// ADMIN AUTHENTICATION
// ========================================

// ADMIN LOGIN
router.post("/login", adminLogin);

// GET LOGGED-IN ADMIN PROFILE
router.get("/me", authenticateAdmin, getAdminProfile);

// ADMIN LOGOUT
router.post("/logout", authenticateAdmin, adminLogout);


// ========================================
// PUBLIC ADMIN ROUTES
// ========================================

// SUBMIT ADMIN ACCESS REQUEST
router.post("/access-request", submitAdminAccessRequest);

// ACCEPT ADMIN INVITATION
router.post("/accept-invitation", acceptAdminInvitation);


// ========================================
// MEMBER MANAGEMENT ROUTES
// ========================================

// GET MEMBER DASHBOARD STATISTICS
router.get(
  "/members/stats",
  authenticateAdmin,
  requirePermission("members.view"),
  getMemberDashboardStats
);

// GET ALL MEMBERS
router.get(
  "/members",
  authenticateAdmin,
  requirePermission("members.view"),
  getAllMembers
);

// GET INDIVIDUAL MEMBER DETAILS
router.get(
  "/members/:memberId",
  authenticateAdmin,
  requirePermission("members.view"),
  getMemberById
);

// APPROVE MEMBER APPLICATION
router.patch(
  "/members/:memberId/approve",
  authenticateAdmin,
  requirePermission("members.approve"),
  approveMember
);

// REJECT MEMBER APPLICATION
router.patch(
  "/members/:memberId/reject",
  authenticateAdmin,
  requirePermission("members.reject"),
  rejectMember
);


// ========================================
// SUPER ADMIN ONLY ROUTES
// ========================================

// GET ALL PENDING ADMIN ACCESS REQUESTS
router.get(
  "/access-requests",
  authenticateAdmin,
  requireSuperAdmin,
  getPendingAdminAccessRequests
);

// APPROVE ADMIN ACCESS REQUEST
router.patch(
  "/access-requests/:requestId/approve",
  authenticateAdmin,
  requireSuperAdmin,
  approveAdminAccessRequest
);

export default router;
