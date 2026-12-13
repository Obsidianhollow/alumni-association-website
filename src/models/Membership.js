
import mongoose from "mongoose";
import crypto from "crypto";

const paymentSchema = new mongoose.Schema(
  {
    amount: {
      type: Number,
      required: true,
      default: 1000,
      min: 0,
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
    },

    paymentMethod: {
      type: String,
      enum: ["razorpay", "upi", "bank_transfer"],
      default: null,
    },

    paymentStatus: {
      type: String,
      enum: [
        "not_started",
        "pending",
        "verification_pending",
        "verified",
        "rejected",
        "failed",
      ],
      default: "not_started",
    },

    transactionId: {
      type: String,
      trim: true,
      default: "",
    },

    paymentProof: {
      url: { type: String, default: "" },
      // ImageKit fileId (needed to delete or replace the file later)
      fileId: { type: String, default: "" },
    },

    gatewayOrderId: {
      type: String,
      default: "",
    },

    gatewayPaymentId: {
      type: String,
      default: "",
    },

    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    verifiedAt: {
      type: Date,
      default: null,
    },

    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
  },
  { _id: false }
);

const membershipSchema = new mongoose.Schema(
  {
    member: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Member",
      required: true,
      unique: true,
      index: true,
    },

    applicationReference: {
      type: String,
      unique: true,
      index: true,
      immutable: true,
    },

    // Snapshot of applicant information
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

    phone: {
      type: String,
      trim: true,
      default: "",
    },

    graduationYear: {
      type: Number,
      default: null,
    },

    department: {
      type: String,
      trim: true,
      default: "",
    },

    // Registration form details
    nameAtSchool: { type: String, trim: true, maxlength: 100, default: "" },
    classStream: { type: String, trim: true, maxlength: 100, default: "" },
    dateOfBirth: { type: Date, default: null },
    gender: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, maxlength: 500, default: "" },
    cityCountry: { type: String, trim: true, maxlength: 100, default: "" },
    profession: { type: String, trim: true, maxlength: 100, default: "" },
    organization: { type: String, trim: true, maxlength: 150, default: "" },
    contributions: { type: [String], default: [] },
    otherContribution: { type: String, trim: true, maxlength: 200, default: "" },
    participateInActivities: { type: Boolean, default: null },
    preferredCommunication: { type: String, trim: true, default: "" },

    declaration: {
      accepted: { type: Boolean, default: false },
      place: { type: String, trim: true, maxlength: 100, default: "" },
      date: { type: Date, default: null },
    },

    // Application review
    applicationStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    adminRemarks: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    // Payment information
    payment: {
      type: paymentSchema,
      default: () => ({}),
    },

    // Final membership activation
    membershipStatus: {
      type: String,
      enum: ["inactive", "active"],
      default: "inactive",
      index: true,
    },

    activatedAt: {
      type: Date,
      default: null,
    },

    expiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Generate a unique application reference
membershipSchema.pre("validate", function () {
  if (!this.applicationReference) {
    const year = new Date().getFullYear();
    const randomCode = crypto.randomBytes(4).toString("hex").toUpperCase();

    this.applicationReference = `AGCS-${year}-${randomCode}`;
  }
});

// Useful admin dashboard indexes
membershipSchema.index({ applicationStatus: 1, createdAt: -1 });
membershipSchema.index({ "payment.paymentStatus": 1, createdAt: -1 });
membershipSchema.index({ membershipStatus: 1, createdAt: -1 });

const Membership = mongoose.model("Membership", membershipSchema);

export default Membership;
