import QRCode from "qrcode";

import MembershipSettings from "../models/MembershipSettings.js";

export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

// A UPI UTR / RRN is a 12-digit number.
export const UPI_UTR_PATTERN = /^\d{12}$/;

const DEFAULT_PAYEE_NAME = "AGCS Haldia Alumni Association";

// Pure: turn a stored receiving account into what the QR needs.
// Only UPI IDs are supported. Bank-account QRs (account + IFSC) were tested
// and declined by PhonePe for security reasons, so a stored "bank" account
// is ignored and the .env UPI ID is used instead.
// Returns null when the account is missing, unsupported or invalid.
export const resolveReceivingAccount = (account) => {
  if (account?.method !== "upi") return null;

  const upiId = (account.upiId || "").trim();
  if (!UPI_ID_PATTERN.test(upiId)) return null;

  return {
    method: "upi",
    upiId,
    payeeName: (account.payeeName || DEFAULT_PAYEE_NAME).trim(),
    payTo: { method: "upi", label: `UPI ID: ${upiId}`, copyValue: upiId },
  };
};

// The account the QR pays into: admin-set account first, then .env.
export const getUpiConfig = async () => {
  const settings = await MembershipSettings.findOne({ key: "global" })
    .select("receivingAccount")
    .lean();

  const fromAdmin = resolveReceivingAccount(settings?.receivingAccount);
  if (fromAdmin) return { ...fromAdmin, source: "admin" };

  const fromEnv = resolveReceivingAccount({
    method: "upi",
    upiId: process.env.UPI_ID,
    payeeName: process.env.UPI_PAYEE_NAME,
  });
  if (fromEnv) return { ...fromEnv, source: "env" };

  throw new Error("No receiving account configured (admin settings or UPI_ID).");
};

// NPCI "upi://pay" link. Amount and reference are locked into the QR.
export const buildUpiIntent = ({ upiId, payeeName, amount, note }) => {
  const params = new URLSearchParams();
  params.set("pa", upiId);
  params.set("pn", payeeName);
  // Omit the amount when the payer should type it in their UPI app.
  if (amount != null && amount !== "") {
    params.set("am", Number(amount).toFixed(2));
  }
  params.set("cu", "INR");
  if (note) params.set("tn", note);

  // URLSearchParams encodes spaces as "+", which some UPI apps show literally.
  // Keep "@" literal in the UPI ID; a few UPI apps don't decode "%40".
  return `upi://pay?${params
    .toString()
    .replace(/\+/g, "%20")
    .replace(/%40/g, "@")}`;
};

export const upiQrDataUrl = (upiIntent) =>
  QRCode.toDataURL(upiIntent, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 320,
  });
