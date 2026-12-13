
import mongoose from "mongoose";

const adminAuditLogSchema = new mongoose.Schema(
  {
    // ADMIN WHO PERFORMED THE ACTION
    admin: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
      immutable: true,
    },

    // ACTION PERFORMED
    action: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      immutable: true,
    },

    // MODULE AFFECTED
    module: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      immutable: true,
    },

    // TARGET RECORD
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },

    targetType: {
      type: String,
      default: "",
      trim: true,
      maxlength: 100,
      immutable: true,
    },

    // ADDITIONAL ACTION DETAILS
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
      immutable: true,
    },

    // REQUEST INFORMATION
    ipAddress: {
      type: String,
      default: "",
      maxlength: 100,
      immutable: true,
    },

    userAgent: {
      type: String,
      default: "",
      maxlength: 1000,
      immutable: true,
    },
  },
  {
    timestamps: true,
  }
);

// INDEXES FOR AUDIT HISTORY
adminAuditLogSchema.index({
  admin: 1,
  createdAt: -1,
});

adminAuditLogSchema.index({
  createdAt: -1,
});

adminAuditLogSchema.index({
  module: 1,
  createdAt: -1,
});

const AdminAuditLog = mongoose.model(
  "AdminAuditLog",
  adminAuditLogSchema
);

export default AdminAuditLog;
