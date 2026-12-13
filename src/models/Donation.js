// New collection: a membership payment is one per application, and verifying it
// unlocks membership approval. A donation must never do that, donors may have
// no account, and totals need their own rows to sum.

import mongoose from "mongoose";
import crypto from "crypto";

const donationSchema = new mongoose.Schema(
  {
    reference: {
      type: String,
      unique: true,
    },

    donorName: {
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
      maxlength: 15,
      default: "",
    },

    message: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    amount: {
      type: Number,
      required: true,
      min: 1,
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
    },

    paymentMethod: {
      type: String,
      enum: ["upi", "bank_transfer"],
      default: "upi",
    },

    paymentStatus: {
      type: String,
      enum: ["not_started", "verification_pending", "verified", "rejected"],
      default: "not_started",
    },

    transactionId: {
      type: String,
      trim: true,
      default: "",
    },

    paymentProof: {
      url: { type: String, default: "" },
      fileId: { type: String, default: "" },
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
  { timestamps: true }
);

donationSchema.pre("validate", function () {
  if (!this.reference) {
    const year = new Date().getFullYear();
    const code = crypto.randomBytes(4).toString("hex").toUpperCase();
    this.reference = `AGCS-DON-${year}-${code}`;
  }
});

donationSchema.index({ paymentStatus: 1, createdAt: -1 });

// One UTR cannot confirm two donations. Empty ids stay out of the index.
donationSchema.index(
  { transactionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      paymentStatus: { $in: ["verification_pending", "verified"] },
      transactionId: { $gt: "" },
    },
  }
);

const Donation = mongoose.model("Donation", donationSchema);

export default Donation;
