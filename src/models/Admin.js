
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const adminSchema = new mongoose.Schema(
  {
    // ======================================
    // PERSONAL INFORMATION
    // ======================================

    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
      maxlength: 100,
    },

    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },

    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: 8,
      maxlength: 128,
      select: false,
    },

    // ======================================
    // ADMIN ROLE
    // ======================================

    role: {
      type: String,
      enum: ["super_admin", "admin", "content_manager"],
      default: "admin",
    },

    // ======================================
    // ACCOUNT STATUS
    // ======================================

    accountStatus: {
      type: String,
      enum: ["pending", "active", "rejected", "suspended"],
      default: "pending",
      index: true,
    },

    // ======================================
    // ACCOUNT REGISTRATION SOURCE
    // ======================================

    accessSource: {
      type: String,
      enum: ["invitation", "access_request", "system"],
      default: "access_request",
      required: true,
    },

    // ======================================
    // ADMIN PERMISSIONS
    // ======================================

    permissions: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    // ======================================
    // APPROVAL INFORMATION
    // ======================================

    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    approvedAt: {
      type: Date,
      default: null,
    },

    // ======================================
    // LOGIN INFORMATION
    // ======================================

    lastLoginAt: {
      type: Date,
      default: null,
    },

    // ======================================
    // JWT SESSION REVOCATION
    // ======================================

    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);


// ==========================================
// DATABASE INDEXES
// ==========================================

// Prevent duplicate Super Admin accounts.
// MongoDB enforces this even during concurrent
// creation attempts.

adminSchema.index(
  { role: 1 },
  {
    unique: true,
    partialFilterExpression: {
      role: "super_admin",
    },
    name: "one_super_admin_only",
  }
);


// ==========================================
// PASSWORD HASHING
// ==========================================

adminSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }

  this.password = await bcrypt.hash(this.password, 12);
});


// ==========================================
// PASSWORD COMPARISON
// ==========================================

adminSchema.methods.comparePassword = async function (
  enteredPassword
) {
  return bcrypt.compare(enteredPassword, this.password);
};


// ==========================================
// CREATE ADMIN MODEL
// ==========================================

const Admin = mongoose.model("Admin", adminSchema);

export default Admin;
