
import Admin from "../../models/Admin.js";
import AdminAccessRequest from "../../models/AdminAccessRequest.js";
import AdminInvitation from "../../models/AdminInvitation.js";
import {
  createInvitation,
  readRoleAndPermissions,
} from "./adminManagement.controller.js";

import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

// SUBMIT ADMIN ACCESS REQUEST
export const submitAdminAccessRequest = async (req, res, next) => {
  try {
    const { fullName, email, reason } = req.body;

    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof reason !== "string" ||
      !fullName.trim() ||
      !email.trim() ||
      !reason.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Full name, email and reason are required.",
      });
    }

    const normalizedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedReason = reason.trim();

    if (
      normalizedName.length > 100 ||
      normalizedEmail.length > 254 ||
      normalizedReason.length < 10 ||
      normalizedReason.length > 1000
    ) {
      return res.status(400).json({
        success: false,
        message: "Please check the length of your name, email and reason. Reason must be 10–1000 characters.",
      });
    }

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address.",
      });
    }

    const existingAdmin = await Admin.findOne({
      email: normalizedEmail,
    });

    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: "An admin account with this email already exists.",
      });
    }

    const existingRequest = await AdminAccessRequest.findOne({
      email: normalizedEmail,
      status: "pending",
    });

    if (existingRequest) {
      return res.status(409).json({
        success: false,
        message: "A pending request already exists for this email.",
      });
    }

    const accessRequest = await AdminAccessRequest.create({
      fullName: normalizedName,
      email: normalizedEmail,
      reason: normalizedReason,
    });

    return res.status(201).json({
      success: true,
      message: "Admin access request submitted successfully.",
      data: {
        id: accessRequest._id,
        fullName: accessRequest.fullName,
        email: accessRequest.email,
        status: accessRequest.status,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A pending request already exists for this email.",
      });
    }

    next(error);
  }
};

// GET ALL PENDING ADMIN ACCESS REQUESTS
export const getPendingAdminAccessRequests = async (req, res, next) => {
  try {
    const requests = await AdminAccessRequest.find({
      status: "pending",
    })
      .select("fullName email reason status createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      message: "Pending admin access requests fetched successfully.",
      count: requests.length,
      data: requests,
    });
  } catch (error) {
    next(error);
  }
};

// APPROVE ADMIN ACCESS REQUEST
export const approveAdminAccessRequest = async (req, res, next) => {
  let invitation = null;

  try {
    const { requestId } = req.params;

    const accessRequest = await AdminAccessRequest.findOne({
      _id: requestId,
      status: "pending",
    });

    if (!accessRequest) {
      return res.status(404).json({
        success: false,
        message: "Pending access request not found.",
      });
    }

    const existingAdmin = await Admin.findOne({
      email: accessRequest.email,
    });

    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: "An admin account with this email already exists.",
      });
    }

    const access = readRoleAndPermissions(req.body, {
      role: "admin",
      permissions: {},
    });

    if (access.error) {
      return res.status(400).json({
        success: false,
        message: access.error,
      });
    }

    const created = await createInvitation({
      fullName: accessRequest.fullName,
      email: accessRequest.email,
      role: access.role,
      permissions: access.permissions,
      invitedBy: req.admin._id,
    });

    invitation = created.invitation;
    const rawToken = created.rawToken;
    const { expiresAt } = invitation;

    // Update request only if still pending
    const updatedRequest = await AdminAccessRequest.updateOne(
      {
        _id: accessRequest._id,
        status: "pending",
      },
      {
        $set: {
          status: "approved",
          reviewedBy: req.admin._id,
          reviewedAt: new Date(),
        },
      }
    );

    if (updatedRequest.modifiedCount !== 1) {
      await AdminInvitation.deleteOne({
        _id: invitation._id,
      });

      invitation = null;

      return res.status(409).json({
        success: false,
        message: "This request has already been reviewed.",
      });
    }

    // Record Super Admin action
    await writeAdminAuditLog({
      adminId: req.admin._id,
      action: "approve",
      module: "admins",
      targetId: accessRequest._id,
      targetType: "AdminAccessRequest",
      details: {
        applicantEmail: accessRequest.email,
        invitationId: invitation._id,
      },
      req,
    });

    return res.status(200).json({
      success: true,
      message: "Request approved. Invitation generated successfully.",
      data: {
        email: accessRequest.email,
        role: access.role,
        invitationToken: rawToken,
        expiresAt,
      },
    });
  } catch (error) {
    if (invitation) {
      await AdminInvitation.deleteOne({
        _id: invitation._id,
      }).catch(() => {});
    }

    next(error);
  }
};
