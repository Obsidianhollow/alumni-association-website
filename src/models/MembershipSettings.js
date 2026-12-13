
import mongoose from "mongoose";

const membershipSettingsSchema = new mongoose.Schema(
  {
    // Only one global membership configuration
    key: {
      type: String,
      default: "global",
      unique: true,
      immutable: true,
    },

    membershipFee: {
      type: Number,
      required: true,
      default: 1000,
      min: 1,
    },

    currency: {
      type: String,
      default: "INR",
      uppercase: true,
      enum: ["INR"],
    },

    membershipType: {
      type: String,
      default: "lifetime",
      enum: ["lifetime"],
    },

    onlinePaymentEnabled: {
      type: Boolean,
      default: true,
    },

    manualPaymentEnabled: {
      type: Boolean,
      default: true,
    },

    manualPaymentInstructions: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    // Where UPI QR payments (membership + donations) are received.
    // Empty method => fall back to UPI_ID in .env.
    receivingAccount: {
      method: {
        type: String,
        enum: ["upi", "bank", null],
        default: null,
      },
      payeeName: { type: String, trim: true, maxlength: 100, default: "" },
      upiId: { type: String, trim: true, maxlength: 256, default: "" },
      accountNumber: { type: String, trim: true, maxlength: 18, default: "" },
      ifsc: { type: String, trim: true, uppercase: true, maxlength: 11, default: "" },
      bankName: { type: String, trim: true, maxlength: 100, default: "" },
      updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Admin",
        default: null,
      },
      updatedAt: { type: Date, default: null },
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const MembershipSettings = mongoose.model(
  "MembershipSettings",
  membershipSettingsSchema
);

export default MembershipSettings;
