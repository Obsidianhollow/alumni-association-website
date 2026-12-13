import QRCode from "qrcode";

import MembershipSettings from "../models/MembershipSettings.js";

export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const ACCOUNT_NUMBER_PATTERN = /^\d{9,18}$/;

// A UPI UTR / RRN is a 12-digit number.
export const UPI_UTR_PATTERN = /^\d{12}$/;

const DEFAULT_PAYEE_NAME = "AGCS Haldia Alumni Association";

// Pure: turn a stored receiving account into what the QR needs.
// Bank accounts use NPCI's "account@IFSC.ifsc.npci" payment address.
// Returns null when the account is missing or invalid.
export const resolveReceivingAccount = (account) => {
  if (!account?.method) return null;

  const payeeName = (account.payeeName || DEFAULT_PAYEE_NAME).trim();

  if (account.method === "upi") {
    const upiId = (account.upiId || "").trim();
    if (!UPI_ID_PATTERN.test(upiId)) return null;

    return {
      method: "upi",
      upiId,
      payeeName,
      payTo: { method: "upi", label: `UPI ID: ${upiId}`, copyValue: upiId },
    };
  }

  if (account.method === "bank") {
    const accountNumber = (account.accountNumber || "").trim();
    const ifsc = (account.ifsc || "").trim().toUpperCase();
    const bankName = (account.bankName || "").trim();

    if (!ACCOUNT_NUMBER_PATTERN.test(accountNumber) || !IFSC_PATTERN.test(ifsc)) {
      return null;
    }

    return {
      method: "bank",
      upiId: `${accountNumber}@${ifsc}.ifsc.npci`,
      payeeName,
      payTo: {
        method: "bank",
        label: `A/C ${accountNumber} · IFSC ${ifsc}${bankName ? ` · ${bankName}` : ""}`,
        copyValue: accountNumber,
      },
    };
  }

  return null;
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
