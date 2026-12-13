
import crypto from "crypto";
import mongoose from "mongoose";
import QRCode from "qrcode";

import Membership from "../../models/Membership.js";
import MembershipSettings from "../../models/MembershipSettings.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

// ==========================================
// CONFIGURATION
// ==========================================

const IMAGEKIT_UPLOAD_URL = "https://upload.imagekit.io/api/v1/files/upload";

const getImageKitPrivateKey = () => {
  const { IMAGEKIT_PRIVATE_KEY } = process.env;

  if (!IMAGEKIT_PRIVATE_KEY) {
    throw new Error("ImageKit configuration is missing.");
  }

  return IMAGEKIT_PRIVATE_KEY;
};

const getRazorpayCredentials = () => {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = process.env;

  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay configuration is missing.");
  }

  return {
    keyId: RAZORPAY_KEY_ID,
    keySecret: RAZORPAY_KEY_SECRET,
  };
};

// UPI ID that receives membership payments, e.g. "agcsalumni@sbi".
// Kept in env (not the DB) so it can't be changed from a compromised admin UI.
const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

const getUpiConfig = () => {
  const upiId = (process.env.UPI_ID || "").trim();
  const payeeName = (process.env.UPI_PAYEE_NAME || "AGCS Haldia Alumni Association").trim();

  if (!UPI_ID_PATTERN.test(upiId)) {
    throw new Error("UPI_ID is missing or invalid.");
  }

  return { upiId, payeeName };
};

// Builds a UPI deep link (NPCI "upi://pay" spec). Same idea as PayFlow's
// upi_intent(): amount and reference are locked into the QR, so the member
// cannot pay a wrong amount, and the reference shows up in your bank statement.
const buildUpiIntent = ({ upiId, payeeName, amount, note }) => {
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: Number(amount).toFixed(2),
    cu: "INR",
    tn: note,
  });

  // URLSearchParams encodes spaces as "+", which some UPI apps show literally.
  // Keep "@" literal in the UPI ID; a few UPI apps don't decode "%40".
  return `upi://pay?${params
    .toString()
    .replace(/\+/g, "%20")
    .replace(/%40/g, "@")}`;
};

// A UPI UTR / RRN is a 12-digit number.
const UPI_UTR_PATTERN = /^\d{12}$/;

// ==========================================
// COMMON HELPERS
// ==========================================

const getMemberId = (req) => req.member?._id;

const getAdminId = (req) => req.admin?._id;

const sendError = (res, status, message) =>
  res.status(status).json({
    success: false,
    message,
  });

const getMembershipSettings = async () => {
  let settings = await MembershipSettings.findOne({
    key: "global",
  });

  if (!settings) {
    settings = await MembershipSettings.create({
      key: "global",
      membershipFee: 1000,
      currency: "INR",
      membershipType: "lifetime",
    });
  }

  return settings;
};

const getApprovedApplication = async (req, res) => {
  const memberId = getMemberId(req);

  if (!memberId) {
    sendError(res, 401, "Member authentication required.");
    return null;
  }

  const application = await Membership.findOne({
    member: memberId,
  });

  if (!application) {
    sendError(res, 404, "Membership application not found.");
    return null;
  }

  if (application.applicationStatus !== "approved") {
    sendError(
      res,
      403,
      "Your membership application must be approved before payment."
    );
    return null;
  }

  if (application.membershipStatus === "active") {
    sendError(res, 409, "Your lifetime membership is already active.");
    return null;
  }

  return application;
};

// ==========================================
// IMAGEKIT PAYMENT PROOF UPLOAD
// ==========================================

const PROOF_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

const uploadPaymentProof = async (file, applicationReference) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new Error("Valid payment screenshot is required.");
  }

  const extension = PROOF_EXTENSIONS[file.mimetype];

  if (!extension) {
    throw new Error("Only JPG, PNG, WEBP or PDF files are allowed.");
  }

  const maxSize = 5 * 1024 * 1024;

  if (file.size > maxSize) {
    throw new Error("Payment proof cannot exceed 5 MB.");
  }

  const privateKey = getImageKitPrivateKey();

  // Never trust the client's original file name; build our own.
  const form = new FormData();
  form.append(
    "file",
    new Blob([file.buffer], { type: file.mimetype }),
    `${applicationReference}.${extension}`
  );
  form.append("fileName", `${applicationReference}.${extension}`);
  form.append("folder", "/alumni-membership/payment-proofs");
  form.append("useUniqueFileName", "true");
  form.append("tags", `membership,payment-proof,${applicationReference}`);

  // Server-side upload: private key as Basic-auth username, empty password.
  const response = await fetch(IMAGEKIT_UPLOAD_URL, {
    method: "POST",
    headers: {
      Authorization:
        "Basic " + Buffer.from(`${privateKey}:`).toString("base64"),
    },
    body: form,
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok || !result.url || !result.fileId) {
    console.error("ImageKit upload error:", response.status, result);
    const error = new Error("Unable to upload payment proof. Please try again.");
    error.statusCode = 502;
    throw error;
  }

  return {
    url: result.url,
    fileId: result.fileId,
  };
};

// ==========================================
// ACTIVATE VERIFIED MEMBERSHIP
// ==========================================

const activateMembership = (application) => {
  application.payment.paymentStatus = "verified";
  application.payment.verifiedAt = new Date();
  application.membershipStatus = "active";
  application.activatedAt = new Date();

  // Lifetime membership has no expiry date.
  application.expiresAt = null;
};

// ==========================================
// 1. GET PAYMENT INFORMATION
// MEMBER
// ==========================================

export const getMembershipPaymentInfo = async (req, res) => {
  const application = await getApprovedApplication(req, res);

  if (!application) return;

  const settings = await getMembershipSettings();

  return res.status(200).json({
    success: true,
    message: "Membership payment information fetched.",
    data: {
      applicationReference: application.applicationReference,
      applicationStatus: application.applicationStatus,
      membershipStatus: application.membershipStatus,
      amount: settings.membershipFee,
      currency: settings.currency,
      membershipType: settings.membershipType,
      onlinePaymentEnabled: settings.onlinePaymentEnabled,
      manualPaymentEnabled: settings.manualPaymentEnabled,
      manualPaymentInstructions: settings.manualPaymentInstructions,
      paymentStatus: application.payment.paymentStatus,
      rejectionReason: application.payment.rejectionReason,
    },
  });
};

// ==========================================
// 2. CREATE RAZORPAY ORDER
// MEMBER
// ==========================================

export const createRazorpayOrder = async (req, res) => {
  const application = await getApprovedApplication(req, res);

  if (!application) return;

  const settings = await getMembershipSettings();

  if (!settings.onlinePaymentEnabled) {
    return sendError(res, 403, "Online payments are currently unavailable.");
  }

  if (application.payment.paymentStatus === "verified") {
    return sendError(res, 409, "Payment has already been verified.");
  }

  const { keyId, keySecret } = getRazorpayCredentials();

  const amountInPaise = Math.round(settings.membershipFee * 100);

  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization:
        "Basic " +
        Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountInPaise,
      currency: settings.currency,
      receipt: application.applicationReference,
      notes: {
        applicationReference: application.applicationReference,
        memberId: application.member.toString(),
      },
    }),
  });

  const order = await response.json();

  if (!response.ok) {
    console.error("Razorpay order error:", order);

    return sendError(
      res,
      502,
      "Unable to create payment order. Please try again."
    );
  }

  application.payment.amount = settings.membershipFee;
  application.payment.currency = settings.currency;
  application.payment.paymentMethod = "razorpay";
  application.payment.paymentStatus = "pending";
  application.payment.gatewayOrderId = order.id;
  application.payment.gatewayPaymentId = "";
  application.payment.transactionId = "";
  application.payment.verifiedAt = null;
  application.payment.verifiedBy = null;
  application.payment.rejectionReason = "";

  await application.save();

  return res.status(201).json({
    success: true,
    message: "Payment order created successfully.",
    data: {
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      keyId,
      applicationReference: application.applicationReference,
    },
  });
};

// ==========================================
// 3. VERIFY RAZORPAY PAYMENT
// MEMBER
// ==========================================

export const verifyRazorpayPayment = async (req, res) => {
  const application = await getApprovedApplication(req, res);

  if (!application) return;

  const {
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
  } = req.body || {};

  if (
    typeof razorpay_order_id !== "string" ||
    typeof razorpay_payment_id !== "string" ||
    typeof razorpay_signature !== "string" ||
    !razorpay_order_id ||
    !razorpay_payment_id ||
    !razorpay_signature
  ) {
    return sendError(res, 400, "Payment verification details are required.");
  }

  if (
    application.payment.paymentMethod !== "razorpay" ||
    application.payment.gatewayOrderId !== razorpay_order_id
  ) {
    return sendError(res, 400, "Payment order does not match.");
  }

  if (application.payment.paymentStatus === "verified") {
    return sendError(res, 409, "This payment has already been verified.");
  }

  const { keyId, keySecret } = getRazorpayCredentials();

  const expectedSignature = crypto
    .createHmac("sha256", keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest();

  let suppliedSignature;

  try {
    suppliedSignature = Buffer.from(razorpay_signature, "hex");
  } catch {
    return sendError(res, 400, "Invalid payment signature.");
  }

  if (
    suppliedSignature.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(expectedSignature, suppliedSignature)
  ) {
    return sendError(res, 400, "Payment signature verification failed.");
  }

  // Confirm the actual payment status directly with Razorpay.
  const paymentResponse = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
    {
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(`${keyId}:${keySecret}`).toString("base64"),
      },
    }
  );

  const gatewayPayment = await paymentResponse.json();

  if (!paymentResponse.ok) {
    return sendError(res, 502, "Unable to verify payment with Razorpay.");
  }

  const settings = await getMembershipSettings();
  const expectedAmount = Math.round(settings.membershipFee * 100);

  if (
    gatewayPayment.order_id !== razorpay_order_id ||
    gatewayPayment.status !== "captured" ||
    gatewayPayment.amount !== expectedAmount ||
    gatewayPayment.currency !== settings.currency
  ) {
    return sendError(
      res,
      400,
      "Payment is not captured or the amount does not match."
    );
  }

  application.payment.amount = settings.membershipFee;
  application.payment.currency = settings.currency;
  application.payment.gatewayPaymentId = razorpay_payment_id;
  application.payment.transactionId = razorpay_payment_id;
  application.payment.paymentMethod = "razorpay";

  activateMembership(application);

  await application.save();

  return res.status(200).json({
    success: true,
    message: "Payment verified. Your lifetime membership is now active.",
    data: {
      applicationReference: application.applicationReference,
      paymentStatus: application.payment.paymentStatus,
      membershipStatus: application.membershipStatus,
      activatedAt: application.activatedAt,
    },
  });
};

// ==========================================
// 3B. GET DYNAMIC UPI QR
// MEMBER
// ==========================================

export const getUpiPaymentQr = async (req, res) => {
  const application = await getApprovedApplication(req, res);

  if (!application) return;

  const settings = await getMembershipSettings();

  if (!settings.manualPaymentEnabled) {
    return sendError(res, 403, "UPI payments are currently unavailable.");
  }

  if (
    ["verification_pending", "verified"].includes(
      application.payment.paymentStatus
    )
  ) {
    return sendError(res, 409, "A payment has already been submitted.");
  }

  let upiConfig;

  try {
    upiConfig = getUpiConfig();
  } catch (error) {
    console.error("UPI configuration error:", error.message);
    return sendError(res, 503, "UPI payments are not configured yet.");
  }

  const upiIntent = buildUpiIntent({
    ...upiConfig,
    amount: settings.membershipFee,
    note: application.applicationReference,
  });

  const qrDataUrl = await QRCode.toDataURL(upiIntent, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
  });

  return res.status(200).json({
    success: true,
    message: "UPI payment details generated.",
    data: {
      applicationReference: application.applicationReference,
      amount: settings.membershipFee,
      currency: settings.currency,
      upiId: upiConfig.upiId,
      payeeName: upiConfig.payeeName,
      upiIntent,
      qrDataUrl,
    },
  });
};

// ==========================================
// 4. SUBMIT MANUAL PAYMENT
// MEMBER
// ==========================================

export const submitManualPayment = async (req, res) => {
  const application = await getApprovedApplication(req, res);

  if (!application) return;

  const settings = await getMembershipSettings();

  if (!settings.manualPaymentEnabled) {
    return sendError(res, 403, "Manual payments are currently unavailable.");
  }

  if (application.payment.paymentStatus === "verified") {
    return sendError(res, 409, "Payment has already been verified.");
  }

  const { transactionId, paymentMethod } = req.body || {};

  if (!["upi", "bank_transfer"].includes(paymentMethod)) {
    return sendError(
      res,
      400,
      "Payment method must be UPI or bank transfer."
    );
  }

  if (
    typeof transactionId !== "string" ||
    !transactionId.trim() ||
    transactionId.trim().length > 150
  ) {
    return sendError(res, 400, "A valid transaction reference is required.");
  }

  const cleanTransactionId = transactionId.trim();

  if (paymentMethod === "upi" && !UPI_UTR_PATTERN.test(cleanTransactionId)) {
    return sendError(
      res,
      400,
      "UPI transaction ID (UTR) must be the 12-digit number shown in your UPI app."
    );
  }

  if (!req.file) {
    return sendError(res, 400, "Please upload your payment screenshot.");
  }

  // One real payment must never activate two memberships.
  const utrAlreadyUsed = await Membership.exists({
    _id: { $ne: application._id },
    "payment.transactionId": cleanTransactionId,
    "payment.paymentStatus": { $in: ["verification_pending", "verified"] },
  });

  if (utrAlreadyUsed) {
    return sendError(
      res,
      409,
      "This transaction ID has already been submitted for another application."
    );
  }

  const uploadedProof = await uploadPaymentProof(
    req.file,
    application.applicationReference
  );

  application.payment.amount = settings.membershipFee;
  application.payment.currency = settings.currency;
  application.payment.paymentMethod = paymentMethod;
  application.payment.paymentStatus = "verification_pending";
  application.payment.transactionId = cleanTransactionId;
  application.payment.paymentProof.url = uploadedProof.url;
  application.payment.paymentProof.fileId = uploadedProof.fileId;
  application.payment.verifiedBy = null;
  application.payment.verifiedAt = null;
  application.payment.rejectionReason = "";

  await application.save();

  return res.status(200).json({
    success: true,
    message: "Payment proof submitted. Awaiting admin verification.",
    data: {
      applicationReference: application.applicationReference,
      paymentStatus: application.payment.paymentStatus,
      membershipStatus: application.membershipStatus,
    },
  });
};

// ==========================================
// 5. ADMIN VERIFIES MANUAL PAYMENT
// ADMIN
// ==========================================

export const verifyManualPayment = async (req, res) => {
  const adminId = getAdminId(req);
  const { applicationId } = req.params;

  if (!adminId) {
    return sendError(res, 401, "Admin authentication required.");
  }

  if (!mongoose.isValidObjectId(applicationId)) {
    return sendError(res, 400, "Invalid membership application ID.");
  }

  const application = await Membership.findById(applicationId);

  if (!application) {
    return sendError(res, 404, "Membership application not found.");
  }

  if (application.applicationStatus !== "approved") {
    return sendError(res, 409, "Membership application is not approved.");
  }

  if (
    !["upi", "bank_transfer"].includes(application.payment.paymentMethod) ||
    application.payment.paymentStatus !== "verification_pending"
  ) {
    return sendError(res, 409, "No manual payment is awaiting verification.");
  }

  application.payment.verifiedBy = adminId;
  activateMembership(application);

  await application.save();

  await writeAdminAuditLog({
    adminId,
    action: "verify_payment",
    module: "membership",
    targetId: application._id,
    targetType: "Membership",
    details: {
      applicationReference: application.applicationReference,
      transactionId: application.payment.transactionId,
      amount: application.payment.amount,
      paymentMethod: application.payment.paymentMethod,
    },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Payment verified. Lifetime membership activated.",
    data: {
      applicationReference: application.applicationReference,
      paymentStatus: application.payment.paymentStatus,
      membershipStatus: application.membershipStatus,
      activatedAt: application.activatedAt,
    },
  });
};

// ==========================================
// 6. ADMIN REJECTS MANUAL PAYMENT
// ADMIN
// ==========================================

export const rejectManualPayment = async (req, res) => {
  const adminId = getAdminId(req);
  const { applicationId } = req.params;
  const { reason } = req.body || {};

  if (!adminId) {
    return sendError(res, 401, "Admin authentication required.");
  }

  if (!mongoose.isValidObjectId(applicationId)) {
    return sendError(res, 400, "Invalid membership application ID.");
  }

  if (
    typeof reason !== "string" ||
    !reason.trim() ||
    reason.trim().length > 500
  ) {
    return sendError(
      res,
      400,
      "A rejection reason of up to 500 characters is required."
    );
  }

  const application = await Membership.findById(applicationId);

  if (!application) {
    return sendError(res, 404, "Membership application not found.");
  }

  if (
    application.payment.paymentStatus !== "verification_pending"
  ) {
    return sendError(res, 409, "No payment is awaiting verification.");
  }

  application.payment.paymentStatus = "rejected";
  application.payment.verifiedBy = adminId;
  application.payment.verifiedAt = new Date();
  application.payment.rejectionReason = reason.trim();

  await application.save();

  await writeAdminAuditLog({
    adminId,
    action: "reject_payment",
    module: "membership",
    targetId: application._id,
    targetType: "Membership",
    details: {
      applicationReference: application.applicationReference,
      transactionId: application.payment.transactionId,
      reason: reason.trim(),
    },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Manual payment rejected.",
    data: {
      applicationReference: application.applicationReference,
      paymentStatus: application.payment.paymentStatus,
      rejectionReason: application.payment.rejectionReason,
    },
  });
};
