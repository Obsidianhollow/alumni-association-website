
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
