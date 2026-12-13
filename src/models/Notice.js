// New collection: MembershipSettings is a single global row (a notice list there
// would be an unindexed array contending with fee edits) and AdminAuditLog is an
// append-only internal trail; notices need independent public CRUD and ordering.

import mongoose from "mongoose";

const noticeSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Notice title is required"],
      trim: true,
      maxlength: 200,
    },

    // ImageKit file (image or PDF)
    file: {
      url: { type: String, required: true },
      fileId: { type: String, required: true },
      mimeType: { type: String, required: true },
    },

    isPublished: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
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

noticeSchema.index({ isPublished: 1, createdAt: -1 });

const Notice = mongoose.model("Notice", noticeSchema);

export default Notice;
