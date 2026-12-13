import express from "express";
import multer from "multer";

import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";

import {
  createDonation,
  getDonationStatus,
  getDonationQr,
  submitDonationPayment,
  getDonationStats,
  getAllDonations,
  verifyDonation,
  rejectDonation,
} from "./donation.controller.js";

const PROOF_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

const proofUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!PROOF_TYPES.includes(file.mimetype)) {
      const error = new Error("Only JPG, PNG, WEBP or PDF files are allowed.");
      error.statusCode = 400;
      return cb(error);
    }
    cb(null, true);
  },
}).single("paymentProof");

const handleProofUpload = (req, res, next) => {
  proofUpload(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      error.statusCode = 400;
      error.message =
        error.code === "LIMIT_FILE_SIZE"
          ? "Payment proof cannot exceed 5 MB."
          : "Invalid payment proof upload.";
    }

    return next(error);
  });
};

const router = express.Router();

router.get(
  "/admin/stats",
  authenticateAdmin,
  requirePermission("donations.view"),
  getDonationStats
);

router.get(
  "/admin",
  authenticateAdmin,
  requirePermission("donations.view"),
  getAllDonations
);

router.patch(
  "/admin/:donationId/verify",
  authenticateAdmin,
  requirePermission("donations.verify_payment"),
  verifyDonation
);

router.patch(
  "/admin/:donationId/reject",
  authenticateAdmin,
  requirePermission("donations.verify_payment"),
  rejectDonation
);

router.post("/", createDonation);
router.get("/:reference", getDonationStatus);
router.get("/:reference/qr", getDonationQr);
router.post("/:reference/payment", handleProofUpload, submitDonationPayment);

export default router;
