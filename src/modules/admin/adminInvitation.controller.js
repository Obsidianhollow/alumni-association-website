
import crypto from "node:crypto";
import mongoose from "mongoose";

import Admin from "../../models/Admin.js";
import AdminInvitation from "../../models/AdminInvitation.js";
import { validatePermissions } from "../../config/adminPermissions.js";

// ACCEPT ADMIN INVITATION
export const acceptAdminInvitation = async (req, res, next) => {
  const { token, password } = req.body;

  try {
    // Validate input
    if (
      typeof token !== "string" ||
      typeof password !== "string" ||
      !token.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Invitation token and password are required.",
      });
    }

    if (!/^[a-f0-9]{64}$/i.test(token.trim())) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation token.",
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must contain between 8 and 128 characters.",
      });
    }

    // Hash the submitted token
    const tokenHash = crypto
      .createHash("sha256")
      .update(token.trim())
      .digest("hex");

    // Find invitation
    const invitation = await AdminInvitation.findOne({
      tokenHash,
      status: "pending",
    }).select("+tokenHash");

    if (!invitation) {
      return res.status(400).json({
        success: false,
        message: "Invalid, expired or already used invitation.",
      });
    }

    // Check expiration explicitly
    if (invitation.expiresAt <= new Date()) {
      await AdminInvitation.updateOne(
        {
          _id: invitation._id,
          status: "pending",
        },
        {
          $set: {
            status: "expired",
          },
        }
      );

      return res.status(400).json({
        success: false,
        message: "This invitation has expired.",
      });
    }

    // Never allow Super Admin creation through invitations
    if (!["admin", "content_manager"].includes(invitation.role)) {
      return res.status(403).json({
        success: false,
        message: "Invalid invitation role.",
      });
    }

    // Validate assigned permissions
    if (!validatePermissions(invitation.permissions)) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation permissions.",
      });
    }

    // Check whether the email is already registered
    const existingAdmin = await Admin.findOne({
      email: invitation.email,
    });

    if (existingAdmin) {
      return res.status(409).json({
        success: false,
        message: "An admin account with this email already exists.",
      });
    }

    // Create account and consume invitation atomically
    const session = await mongoose.startSession();

    let createdAdmin = null;

    try {
      await session.withTransaction(async () => {
        const currentInvitation = await AdminInvitation.findOne({
          _id: invitation._id,
          status: "pending",
          expiresAt: { $gt: new Date() },
        }).session(session);

        if (!currentInvitation) {
          throw new Error("INVITATION_NO_LONGER_VALID");
        }

        const created = await Admin.create(
          [
            {
              fullName: currentInvitation.fullName,
              email: currentInvitation.email,
              password,
              role: currentInvitation.role,
              permissions: currentInvitation.permissions,
              accountStatus: "active",
              accessSource: "invitation",
              approvedBy: currentInvitation.invitedBy,
              approvedAt: new Date(),
            },
          ],
          { session }
        );

        const updatedInvitation = await AdminInvitation.updateOne(
          {
            _id: currentInvitation._id,
            status: "pending",
          },
          {
            $set: {
              status: "accepted",
              acceptedAt: new Date(),
            },
          },
          { session }
        );

        if (updatedInvitation.modifiedCount !== 1) {
          throw new Error("INVITATION_NO_LONGER_VALID");
        }

        createdAdmin = created[0];
      });
    } finally {
      await session.endSession();
    }

    return res.status(201).json({
      success: true,
      message: "Invitation accepted. Your admin account has been created.",
      data: {
        id: createdAdmin._id,
        fullName: createdAdmin.fullName,
        email: createdAdmin.email,
        role: createdAdmin.role,
        accountStatus: createdAdmin.accountStatus,
      },
    });
  } catch (error) {
    if (error.message === "INVITATION_NO_LONGER_VALID") {
      return res.status(400).json({
        success: false,
        message: "This invitation is no longer valid or has already been used.",
      });
    }

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An admin account with this email already exists.",
      });
    }

    next(error);
  }
};
