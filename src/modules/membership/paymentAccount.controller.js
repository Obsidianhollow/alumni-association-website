import crypto from "crypto";

import MembershipSettings from "../../models/MembershipSettings.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";
import {
  ACCOUNT_NUMBER_PATTERN,
  IFSC_PATTERN,
  UPI_ID_PATTERN,
  buildUpiIntent,
  getUpiConfig,
  resolveReceivingAccount,
  upiQrDataUrl,
} from "../../utils/upi.js";

// ==========================================
// RECEIVING ACCOUNT (where UPI QR payments land)
// Membership fees and donations both use this account.
// ==========================================

const sendError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const str = (value) => (typeof value === "string" ? value.trim() : "");

const maskAccount = (account) => {
  if (!account?.method) return null;
  if (account.method === "upi") return { method: "upi", upiId: account.upiId };
  return {
    method: "bank",
    accountNumber: `••••${String(account.accountNumber || "").slice(-4)}`,
    ifsc: account.ifsc,
  };
};

// Validate admin input. Returns { account } or { error }.
const parseAccountInput = (body = {}) => {
  const method = str(body.method);
  const payeeName = str(body.payeeName);

  if (!payeeName || payeeName.length > 100) {
    return { error: "Payee name is required (up to 100 characters). Use the exact account holder name." };
  }

  if (method === "upi") {
    const upiId = str(body.upiId);
    if (!UPI_ID_PATTERN.test(upiId)) {
      return { error: "Enter a valid UPI ID, e.g. association@sbi." };
    }
    return { account: { method, payeeName, upiId, accountNumber: "", ifsc: "", bankName: "" } };
  }

  if (method === "bank") {
    const accountNumber = str(body.accountNumber).replace(/\s/g, "");
    const confirmAccountNumber = str(body.confirmAccountNumber).replace(/\s/g, "");
    const ifsc = str(body.ifsc).toUpperCase();
    const bankName = str(body.bankName);

    if (!ACCOUNT_NUMBER_PATTERN.test(accountNumber)) {
      return { error: "Account number must be 9 to 18 digits." };
    }
    if (accountNumber !== confirmAccountNumber) {
      return { error: "Account numbers do not match." };
    }
    if (!IFSC_PATTERN.test(ifsc)) {
      return { error: "Enter a valid 11-character IFSC, e.g. SBIN0001234." };
    }
    if (bankName.length > 100) {
      return { error: "Bank name cannot exceed 100 characters." };
    }
    return { account: { method, payeeName, upiId: "", accountNumber, ifsc, bankName } };
  }

  return { error: "Choose either UPI ID or bank account." };
};

const getGlobalSettings = async () =>
  (await MembershipSettings.findOne({ key: "global" })) ||
  MembershipSettings.create({ key: "global" });

const effectiveSummary = async () => {
  try {
    const config = await getUpiConfig();
    return { source: config.source, payeeName: config.payeeName, payTo: config.payTo };
  } catch {
    return null;
  }
};

// GET  /admin/settings/payment-account
export const getPaymentAccount = async (req, res) => {
  const settings = await getGlobalSettings();
  const stored = settings.receivingAccount?.method ? settings.receivingAccount : null;

  return res.status(200).json({
    success: true,
    message: "Receiving account fetched.",
    data: {
      account: stored
        ? {
            method: stored.method,
            payeeName: stored.payeeName,
            upiId: stored.upiId,
            accountNumber: stored.accountNumber,
            ifsc: stored.ifsc,
            bankName: stored.bankName,
            updatedAt: stored.updatedAt,
          }
        : null,
      // What members are actually paying into right now.
      effective: await effectiveSummary(),
      canEdit: req.admin?.role === "super_admin",
    },
  });
};

// POST /admin/settings/payment-account/preview
// Builds a ₹1 test QR from unsaved input so the admin can scan it and check
// that their UPI app shows the right name before anything changes.
export const previewPaymentAccount = async (req, res) => {
  const { account, error } = parseAccountInput(req.body);
  if (error) return sendError(res, 400, error);

  const resolved = resolveReceivingAccount(account);
  const reference = `AGCS-TEST-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const upiIntent = buildUpiIntent({ ...resolved, amount: 1, note: reference });

  return res.status(200).json({
    success: true,
    message: "Test QR generated. Nothing has been saved.",
    data: {
      amount: 1,
      reference,
      payeeName: resolved.payeeName,
      payTo: resolved.payTo,
      upiIntent,
      qrDataUrl: await upiQrDataUrl(upiIntent),
    },
  });
};

// PUT  /admin/settings/payment-account   (super admin only)
export const updatePaymentAccount = async (req, res) => {
  const adminId = req.admin?._id;
  if (!adminId) return sendError(res, 401, "Admin authentication required.");

  const { account, error } = parseAccountInput(req.body);
  if (error) return sendError(res, 400, error);

  const settings = await getGlobalSettings();
  const previous = settings.receivingAccount?.method
    ? maskAccount(settings.receivingAccount)
    : { method: "env", upiId: process.env.UPI_ID || "" };

  settings.receivingAccount = {
    ...account,
    updatedBy: adminId,
    updatedAt: new Date(),
  };
  settings.updatedBy = adminId;
  await settings.save();

  // Changing where money lands is the most sensitive action in the system.
  await writeAdminAuditLog({
    adminId,
    action: "update_receiving_account",
    module: "settings",
    targetId: settings._id,
    targetType: "MembershipSettings",
    details: {
      previous,
      next: maskAccount(account),
      payeeName: account.payeeName,
    },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Receiving account updated. New QR codes will pay into this account.",
    data: {
      account: {
        method: account.method,
        payeeName: account.payeeName,
        upiId: account.upiId,
        accountNumber: account.accountNumber,
        ifsc: account.ifsc,
        bankName: account.bankName,
        updatedAt: settings.receivingAccount.updatedAt,
      },
      effective: await effectiveSummary(),
      canEdit: true,
    },
  });
};
