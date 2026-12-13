
import express from "express";
import multer from "multer";

import authenticateMember from "../../middleware/authenticateMember.js";
import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";

import {
  submitMembershipApplication,
  getMyMembershipStatus,
  getAllMembershipApplications,
  getMembershipStats,
  getMembershipApplicationById,
  approveMembershipApplication,
  rejectMembershipApplication,
} from "./membership.controller.js";

import {
  getMembershipPaymentInfo,
  getUpiPaymentQr,
  submitManualPayment,
  verifyManualPayment,
  rejectManualPayment,
} from "./payment.controller.js";

// ==========================================
// PAYMENT PROOF UPLOAD (memory -> Cloudinary)
// ==========================================

const ALLOWED_PROOF_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

const proofUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_PROOF_TYPES.includes(file.mimetype)) {
      const error = new Error("Only JPG, PNG, WEBP or PDF files are allowed.");
      error.statusCode = 400;
      return cb(error);
    }
    cb(null, true);
  },
}).single("paymentProof");

// Turn multer errors into 400s instead of generic 500s.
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

// ==========================================
// MEMBER ROUTES
// ==========================================

// Submit membership application
router.post(
  "/applications",
  authenticateMember,
  submitMembershipApplication
);

// Check own membership application status
router.get(
  "/my-application",
  authenticateMember,
  getMyMembershipStatus
);

// Payment details for an approved application
router.get(
  "/payment/info",
  authenticateMember,
  getMembershipPaymentInfo
);

// Dynamic UPI QR (amount + application reference locked in)
router.get(
  "/payment/upi-qr",
  authenticateMember,
  getUpiPaymentQr
);

// Submit UTR + screenshot after paying via UPI
router.post(
  "/payment/manual",
  authenticateMember,
  handleProofUpload,
  submitManualPayment
);

// ==========================================
// ADMIN ROUTES
// ==========================================

// Dashboard statistics
router.get(
  "/admin/stats",
  authenticateAdmin,
  requirePermission("membership.view"),
  getMembershipStats
);

// Get all membership applications
router.get(
  "/admin/applications",
  authenticateAdmin,
  requirePermission("membership.view"),
  getAllMembershipApplications
);

// Get individual application
router.get(
  "/admin/applications/:applicationId",
  authenticateAdmin,
  requirePermission("membership.view"),
  getMembershipApplicationById
);

// Approve application
router.patch(
  "/admin/applications/:applicationId/approve",
  authenticateAdmin,
  requirePermission("membership.approve"),
  approveMembershipApplication
);

// Reject application
router.patch(
  "/admin/applications/:applicationId/reject",
  authenticateAdmin,
  requirePermission("membership.reject"),
  rejectMembershipApplication
);

// Verify a submitted UPI / bank payment
router.patch(
  "/admin/applications/:applicationId/payment/verify",
  authenticateAdmin,
  requirePermission("membership.verify_payment"),
  verifyManualPayment
);

// Reject a submitted UPI / bank payment
router.patch(
  "/admin/applications/:applicationId/payment/reject",
  authenticateAdmin,
  requirePermission("membership.verify_payment"),
  rejectManualPayment
);

export default router;
