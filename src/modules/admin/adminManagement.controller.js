import crypto from "node:crypto";
import mongoose from "mongoose";

import Admin from "../../models/Admin.js";
import AdminAccessRequest from "../../models/AdminAccessRequest.js";
import AdminInvitation from "../../models/AdminInvitation.js";
import {
  ADMIN_PERMISSIONS,
  validatePermissions,
} from "../../config/adminPermissions.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

const ASSIGNABLE_ROLES = ["admin", "content_manager"];
const INVITATION_TTL_MS = 48 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sendError = (res, status, message) =>
  res.status(status).json({ success: false, message });

// Validates optional role/permissions from a request body.
// Returns { role, permissions } or { error }.
const readRoleAndPermissions = (body, defaults = {}) => {
  const role = body?.role ?? defaults.role;
  const permissions = body?.permissions ?? defaults.permissions;

  if (!ASSIGNABLE_ROLES.includes(role)) {
    return { error: "Role must be admin or content manager." };
  }

  if (!validatePermissions(permissions)) {
    return { error: "Invalid permissions." };
  }

  return { role, permissions };
};

// Shared by direct invites and approved access requests.
export const createInvitation = async ({
  fullName,
  email,
  role,
  permissions,
  invitedBy,
}) => {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  const invitation = await AdminInvitation.create({
    fullName,
    email,
    role,
    permissions,
    tokenHash,
    invitedBy,
    expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
  });

  return { invitation, rawToken };
};

// ==========================================
// PERMISSION CATALOG
// ==========================================

export const getPermissionCatalog = (req, res) =>
  res.status(200).json({
    success: true,
    message: "Permission catalog fetched.",
    data: { roles: ASSIGNABLE_ROLES, permissions: ADMIN_PERMISSIONS },
  });

// ==========================================
// ADMINS
// ==========================================

export const getAllAdmins = async (req, res) => {
  const admins = await Admin.find()
    .select(
      "fullName email role accountStatus accessSource permissions lastLoginAt createdAt"
    )
    .sort({ createdAt: 1 })
    .lean();

  return res.status(200).json({
    success: true,
    message: "Admins fetched.",
    data: admins,
  });
};

export const updateAdmin = async (req, res) => {
  const { adminId } = req.params;

  if (!mongoose.isValidObjectId(adminId)) {
    return sendError(res, 400, "Invalid admin ID.");
  }

  if (adminId === String(req.admin._id)) {
    return sendError(res, 400, "You cannot change your own account here.");
  }

  const admin = await Admin.findById(adminId);

  if (!admin) {
    return sendError(res, 404, "Admin not found.");
  }

  if (admin.role === "super_admin") {
    return sendError(res, 403, "The super admin account cannot be changed.");
  }

  const changes = {};

  if (req.body?.role !== undefined || req.body?.permissions !== undefined) {
    const result = readRoleAndPermissions(req.body, {
      role: admin.role,
      permissions: admin.permissions,
    });

    if (result.error) return sendError(res, 400, result.error);

    changes.role = result.role;
    changes.permissions = result.permissions;
  }

  if (req.body?.accountStatus !== undefined) {
    if (!["active", "suspended"].includes(req.body.accountStatus)) {
      return sendError(res, 400, "Status must be active or suspended.");
    }

    changes.accountStatus = req.body.accountStatus;
  }

  if (!Object.keys(changes).length) {
    return sendError(res, 400, "Nothing to update.");
  }

  const suspending =
    changes.accountStatus === "suspended" &&
    admin.accountStatus !== "suspended";

  Object.assign(admin, changes);
  admin.markModified("permissions");

  // Ends any live session of a suspended admin.
  if (suspending) admin.tokenVersion += 1;

  await admin.save();

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: suspending ? "suspend" : "manage_permissions",
    module: "admins",
    targetId: admin._id,
    targetType: "Admin",
    details: { email: admin.email, ...changes },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Admin updated.",
    data: {
      _id: admin._id,
      fullName: admin.fullName,
      email: admin.email,
      role: admin.role,
      accountStatus: admin.accountStatus,
      accessSource: admin.accessSource,
      permissions: admin.permissions,
      lastLoginAt: admin.lastLoginAt,
      createdAt: admin.createdAt,
    },
  });
};

// ==========================================
// INVITATIONS
// ==========================================

export const getPendingInvitations = async (req, res) => {
  const invitations = await AdminInvitation.find({
    status: "pending",
    expiresAt: { $gt: new Date() },
  })
    .select("fullName email role permissions expiresAt createdAt")
    .populate("invitedBy", "fullName")
    .sort({ createdAt: -1 })
    .lean();

  return res.status(200).json({
    success: true,
    message: "Pending invitations fetched.",
    data: invitations,
  });
};

export const inviteAdmin = async (req, res) => {
  const fullName =
    typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
  const email =
    typeof req.body?.email === "string"
      ? req.body.email.trim().toLowerCase()
      : "";

  if (!fullName || fullName.length > 100) {
    return sendError(res, 400, "Full name is required (up to 100 characters).");
  }

  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return sendError(res, 400, "Please provide a valid email address.");
  }

  const result = readRoleAndPermissions(req.body);

  if (result.error) return sendError(res, 400, result.error);

  if (await Admin.exists({ email })) {
    return sendError(res, 409, "An admin account with this email already exists.");
  }

  // Expired invitations are only removed by the TTL index periodically.
  await AdminInvitation.updateMany(
    { email, status: "pending", expiresAt: { $lte: new Date() } },
    { $set: { status: "expired" } }
  );

  let created;

  try {
    created = await createInvitation({
      fullName,
      email,
      role: result.role,
      permissions: result.permissions,
      invitedBy: req.admin._id,
    });
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "A pending invitation already exists for this email.");
    }
    throw error;
  }

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "invite",
    module: "admins",
    targetId: created.invitation._id,
    targetType: "AdminInvitation",
    details: { email, role: result.role },
    req,
  });

  return res.status(201).json({
    success: true,
    message: "Invitation created.",
    data: {
      email,
      role: result.role,
      invitationToken: created.rawToken,
      expiresAt: created.invitation.expiresAt,
    },
  });
};

export const revokeInvitation = async (req, res) => {
  const { invitationId } = req.params;

  if (!mongoose.isValidObjectId(invitationId)) {
    return sendError(res, 400, "Invalid invitation ID.");
  }

  const invitation = await AdminInvitation.findOneAndUpdate(
    { _id: invitationId, status: "pending" },
    { $set: { status: "revoked", revokedAt: new Date() } },
    { new: true }
  );

  if (!invitation) {
    return sendError(res, 404, "Pending invitation not found.");
  }

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "revoke_invitation",
    module: "admins",
    targetId: invitation._id,
    targetType: "AdminInvitation",
    details: { email: invitation.email },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Invitation revoked.",
  });
};

// ==========================================
// ACCESS REQUESTS
// ==========================================

export const rejectAdminAccessRequest = async (req, res) => {
  const { requestId } = req.params;
  const reason =
    typeof req.body?.reason === "string" ? req.body.reason.trim() : "";

  if (!mongoose.isValidObjectId(requestId)) {
    return sendError(res, 400, "Invalid request ID.");
  }

  if (reason.length > 500) {
    return sendError(res, 400, "Reason cannot exceed 500 characters.");
  }

  const accessRequest = await AdminAccessRequest.findOneAndUpdate(
    { _id: requestId, status: "pending" },
    {
      $set: {
        status: "rejected",
        reviewedBy: req.admin._id,
        reviewedAt: new Date(),
        rejectionReason: reason,
      },
    },
    { new: true }
  );

  if (!accessRequest) {
    return sendError(res, 404, "Pending access request not found.");
  }

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: "reject",
    module: "admins",
    targetId: accessRequest._id,
    targetType: "AdminAccessRequest",
    details: { applicantEmail: accessRequest.email, reason },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Access request rejected.",
  });
};

export { readRoleAndPermissions };
