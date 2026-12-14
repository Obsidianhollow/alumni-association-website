
import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const memberSchema = new mongoose.Schema(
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

    phone: {
      type: String,
      trim: true,
      maxlength: 20,
      default: "",
    },

    // ======================================
    // ACADEMIC INFORMATION
    // ======================================

    graduationYear: {
      type: Number,
      min: 1900,
      max: 2100,
      default: null,
    },

    department: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },

    photo: {
      url: { type: String, default: "" },
      fileId: { type: String, default: "" },
    },

    // ======================================
    // ACCOUNT MANAGEMENT
    // ======================================

    accountStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },

    role: {
      type: String,
      enum: ["member"],
      default: "member",
      immutable: true,
    },
    
    tokenVersion: {
  type: Number,
  default: 0,
  min: 0,
},

    // ======================================
    // APPROVAL INFORMATION
    // ======================================

    approvedAt: {
      type: Date,
      default: null,
    },

    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// ==========================================
// HASH PASSWORD BEFORE SAVING
// ==========================================

memberSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }

  this.password = await bcrypt.hash(this.password, 12);
});

// ==========================================
// COMPARE PASSWORD
// ==========================================

memberSchema.methods.comparePassword = async function (
  enteredPassword
) {
  return bcrypt.compare(enteredPassword, this.password);
};

// ==========================================
// CREATE MEMBER MODEL
// ==========================================

const Member = mongoose.model("Member", memberSchema);

export default Member;
