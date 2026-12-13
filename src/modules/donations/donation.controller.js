import mongoose from "mongoose";

import Donation from "../../models/Donation.js";
import Membership from "../../models/Membership.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";
import { uploadToImageKit } from "../../utils/imageKit.js";
import {
  UPI_UTR_PATTERN,
  getUpiConfig,
  buildUpiIntent,
  upiQrDataUrl,
} from "../../utils/upi.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REFERENCE_PATTERN = /^AGCS-DON-\d{4}-[A-F0-9]{8}$/;
const MAX_AMOUNT = 500000;

const sendError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const publicDonation = (donation) => ({
  reference: donation.reference,
  donorName: donation.donorName,
  amount: donation.amount,
  currency: donation.currency,
  paymentStatus: donation.paymentStatus,
  rejectionReason: donation.rejectionReason || "",
});

const findByReference = async (reference, res) => {
  if (!REFERENCE_PATTERN.test(reference || "")) {
    sendError(res, 400, "Invalid donation reference.");
    return null;
  }

  const donation = await Donation.findOne({ reference });

  if (!donation) {
    sendError(res, 404, "Donation not found.");
    return null;
  }

  return donation;
};

const qrPayload = async (donation) => {
  const upi = await getUpiConfig();
  const upiIntent = buildUpiIntent({
    ...upi,
    amount: donation.amount,
    note: donation.reference,
  });

  return {
    ...publicDonation(donation),
    upiId: upi.upiId,
    payeeName: upi.payeeName,
    payTo: upi.payTo,
    upiIntent,
    qrDataUrl: await upiQrDataUrl(upiIntent),
  };
};

// ==========================================
// PUBLIC
// ==========================================

export const createDonation = async (req, res) => {
  const donorName =
    typeof req.body?.donorName === "string" ? req.body.donorName.trim() : "";
  const email =
    typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
  const message =
    typeof req.body?.message === "string" ? req.body.message.trim() : "";
  const amount = Number(req.body?.amount);

  if (!donorName || donorName.length > 100) {
    return sendError(res, 400, "Name is required (up to 100 characters).");
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return sendError(res, 400, "Please provide a valid email address.");
  }
  if (phone && !/^\d{10,15}$/.test(phone)) {
    return sendError(res, 400, "Phone must be 10 to 15 digits.");
  }
  if (message.length > 500) {
    return sendError(res, 400, "Message cannot exceed 500 characters.");
  }
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_AMOUNT) {
    return sendError(res, 400, "Amount must be a whole number from ₹1 to ₹5,00,000.");
  }

  try {
    await getUpiConfig();
  } catch (error) {
    console.error("UPI configuration error:", error.message);
    return sendError(res, 503, "UPI payments are not configured yet.");
  }

  const donation = await Donation.create({
    donorName,
    email,
    phone,
    message,
    amount,
  });

  return res.status(201).json({
    success: true,
    message: "Donation started. Scan the QR and then submit your transaction ID.",
    data: await qrPayload(donation),
  });
};

export const getDonationStatus = async (req, res) => {
  const donation = await findByReference(req.params.reference, res);
  if (!donation) return;

  return res.status(200).json({
    success: true,
    message: "Donation fetched.",
    data: publicDonation(donation),
  });
};

export const getDonationQr = async (req, res) => {
  const donation = await findByReference(req.params.reference, res);
  if (!donation) return;

  if (["verification_pending", "verified"].includes(donation.paymentStatus)) {
    return sendError(res, 409, "A payment has already been submitted.");
  }

  try {
    return res.status(200).json({
      success: true,
      message: "Donation QR generated.",
      data: await qrPayload(donation),
    });
  } catch (error) {
    console.error("UPI configuration error:", error.message);
    return sendError(res, 503, "UPI payments are not configured yet.");
  }
};

export const submitDonationPayment = async (req, res) => {
  const donation = await findByReference(req.params.reference, res);
  if (!donation) return;

  if (donation.paymentStatus === "verified") {
    return sendError(res, 409, "This donation has already been verified.");
  }
  if (donation.paymentStatus === "verification_pending") {
    return sendError(res, 409, "A payment is already awaiting verification.");
  }

  const transactionId =
    typeof req.body?.transactionId === "string" ? req.body.transactionId.trim() : "";

  if (!UPI_UTR_PATTERN.test(transactionId)) {
    return sendError(
      res,
      400,
      "UPI transaction ID (UTR) must be the 12-digit number shown in your UPI app."
    );
  }
  if (!req.file) {
    return sendError(res, 400, "Please upload your payment screenshot.");
  }

  const alreadyUsed =
    (await Donation.exists({
      _id: { $ne: donation._id },
      transactionId,
      paymentStatus: { $in: ["verification_pending", "verified"] },
    })) ||
    (await Membership.exists({
      "payment.transactionId": transactionId,
      "payment.paymentStatus": { $in: ["verification_pending", "verified"] },
    }));

  if (alreadyUsed) {
    return sendError(res, 409, "This transaction ID has already been submitted.");
  }

  const extension = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  }[req.file.mimetype];

  const proof = await uploadToImageKit({
    buffer: req.file.buffer,
    mimetype: req.file.mimetype,
    fileName: `${donation.reference}.${extension}`,
    folder: "/alumni-donations/payment-proofs",
    tags: ["donation", "payment-proof", donation.reference],
    errorMessage: "Unable to upload the payment screenshot. Please try again.",
  });

  donation.paymentStatus = "verification_pending";
  donation.transactionId = transactionId;
  donation.paymentProof = proof;
  donation.rejectionReason = "";
  donation.verifiedBy = null;
  donation.verifiedAt = null;

  try {
    await donation.save();
  } catch (error) {
    if (error.code === 11000) {
      return sendError(res, 409, "This transaction ID has already been submitted.");
    }
    throw error;
  }

  return res.status(200).json({
    success: true,
    message: "Payment proof submitted. Awaiting admin verification.",
    data: publicDonation(donation),
  });
};

// ==========================================
// ADMIN
// ==========================================

export const getDonationStats = async (req, res) => {
  const [verified] = await Donation.aggregate([
    { $match: { paymentStatus: "verified" } },
    { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);

  const awaiting = await Donation.countDocuments({
    paymentStatus: "verification_pending",
  });

  return res.status(200).json({
    success: true,
    message: "Donation stats fetched.",
    data: {
      verifiedCount: verified?.count || 0,
      verifiedTotal: verified?.total || 0,
      awaiting,
    },
  });
};

export const getAllDonations = async (req, res) => {
  const filter = {};

  if (req.query.paymentStatus) {
    filter.paymentStatus = req.query.paymentStatus;
  }

  const donations = await Donation.find(filter).sort({ createdAt: -1 }).limit(200).lean();

  return res.status(200).json({
    success: true,
    message: "Donations fetched.",
    data: donations,
  });
};

const reviewDonation = async (req, res, decision) => {
  if (!mongoose.isValidObjectId(req.params.donationId)) {
    return sendError(res, 400, "Invalid donation ID.");
  }

  const donation = await Donation.findById(req.params.donationId);

  if (!donation) return sendError(res, 404, "Donation not found.");
  if (donation.paymentStatus !== "verification_pending") {
    return sendError(res, 409, "No payment is awaiting verification.");
  }

  if (decision === "verified") {
    donation.paymentStatus = "verified";
    donation.verifiedAt = new Date();
    donation.rejectionReason = "";
  } else {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason || reason.length > 500) {
      return sendError(res, 400, "A rejection reason is required (up to 500 characters).");
    }
    donation.paymentStatus = "rejected";
    donation.verifiedAt = new Date();
    donation.rejectionReason = reason;
  }

  donation.verifiedBy = req.admin._id;
  await donation.save();

  await writeAdminAuditLog({
    adminId: req.admin._id,
    action: decision === "verified" ? "verify_payment" : "reject_payment",
    module: "donations",
    targetId: donation._id,
    targetType: "Donation",
    details: {
      reference: donation.reference,
      amount: donation.amount,
      transactionId: donation.transactionId,
      reason: donation.rejectionReason,
    },
    req,
  });

  return res.status(200).json({
    success: true,
    message: decision === "verified" ? "Donation verified." : "Donation rejected.",
    data: donation,
  });
};

export const verifyDonation = (req, res) => reviewDonation(req, res, "verified");
export const rejectDonation = (req, res) => reviewDonation(req, res, "rejected");
