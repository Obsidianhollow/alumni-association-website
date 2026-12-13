
import mongoose from "mongoose";

const adminInvitationSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },

    role: {
      type: String,
      enum: ["admin", "content_manager"],
      required: true,
    },

    permissions: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    tokenHash: {
      type: String,
      required: true,
      select: false,
    },

    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
    },

    status: {
      type: String,
      enum: ["pending", "accepted", "revoked", "expired"],
      default: "pending",
    },

    expiresAt: {
      type: Date,
      required: true,
    },

    acceptedAt: {
      type: Date,
      default: null,
    },

    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Find invitations by email and status
adminInvitationSchema.index({
  email: 1,
  status: 1,
});

// Prevent multiple pending invitations for the same email
adminInvitationSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: "pending",
    },
  }
);

// Invitation tokens must be unique
adminInvitationSchema.index(
  { tokenHash: 1 },
  { unique: true }
);

// Automatically remove expired invitation records
adminInvitationSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

const AdminInvitation = mongoose.model(
  "AdminInvitation",
  adminInvitationSchema
);

export default AdminInvitation;
