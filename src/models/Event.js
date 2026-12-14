// New collection: MembershipSettings is one global row, so a growing event list
// there can't be published or ordered on its own. A membership application is
// one row per member and approving it activates membership, which an event must
// never do.

import mongoose from "mongoose";

const eventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },

    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },

    eventDate: {
      type: Date,
      required: true,
    },

    time: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },

    venue: {
      type: String,
      trim: true,
      maxlength: 200,
      default: "",
    },

    imageHeading: {
      type: String,
      trim: true,
      maxlength: 120,
      default: "",
    },

    // fileId is empty for the original site images under /images/events.
    image: {
      url: { type: String, default: "" },
      fileId: { type: String, default: "" },
    },

    // Poster shown in the landing popup. Kept separate so the events
    // page can keep its landscape photo.
    popupImage: {
      url: { type: String, default: "" },
      fileId: { type: String, default: "" },
    },

    registrationUrl: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    showPopup: {
      type: Boolean,
      default: false,
    },

    isPublished: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      default: null,
    },
  },
  { timestamps: true }
);

eventSchema.index({ isPublished: 1, eventDate: 1 });

const Event = mongoose.model("Event", eventSchema);

export default Event;
