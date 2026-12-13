
import express from "express";

// ADMIN CONTROLLER
import {
  adminLogin,
  getAdminProfile,
  adminLogout,
  updateAdminAccount,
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

// ADMIN MANAGEMENT CONTROLLER
import {
  getPermissionCatalog,
  getAllAdmins,
  updateAdmin,
  getPendingInvitations,
  inviteAdmin,
  revokeInvitation,
  rejectAdminAccessRequest,
} from "./adminManagement.controller.js";

// MEMBER MANAGEMENT CONTROLLER
import {
  getMemberDashboardStats,
  getAllMembers,
  getMemberById,
  approveMember,
  rejectMember,
} from "./memberManagement.controller.js";

import { getAdminNotifications } from "./notification.controller.js";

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

// UPDATE LOGGED-IN ADMIN NAME OR PASSWORD
router.patch("/me", authenticateAdmin, updateAdminAccount);

// ADMIN LOGOUT
router.post("/logout", authenticateAdmin, adminLogout);

// WORK WAITING ON THIS ADMIN
router.get("/notifications", authenticateAdmin, getAdminNotifications);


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

// REJECT ADMIN ACCESS REQUEST
router.patch(
  "/access-requests/:requestId/reject",
  authenticateAdmin,
  requireSuperAdmin,
  rejectAdminAccessRequest
);

// ROLES AND PERMISSIONS THAT CAN BE ASSIGNED
router.get(
  "/admins/permission-catalog",
  authenticateAdmin,
  requireSuperAdmin,
  getPermissionCatalog
);

// LIST ADMINS
router.get("/admins", authenticateAdmin, requireSuperAdmin, getAllAdmins);

// CHANGE ROLE, PERMISSIONS OR STATUS
router.patch(
  "/admins/:adminId",
  authenticateAdmin,
  requireSuperAdmin,
  updateAdmin
);

// PENDING INVITATIONS
router.get(
  "/invitations",
  authenticateAdmin,
  requireSuperAdmin,
  getPendingInvitations
);

// INVITE AN ADMIN
router.post("/invitations", authenticateAdmin, requireSuperAdmin, inviteAdmin);

// REVOKE AN INVITATION
router.patch(
  "/invitations/:invitationId/revoke",
  authenticateAdmin,
  requireSuperAdmin,
  revokeInvitation
);

export default router;
