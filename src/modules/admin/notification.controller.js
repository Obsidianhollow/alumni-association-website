// No new collection: a notification is a membership payment, an approval,
// a donation, or an access request that is already waiting. It disappears
// when that work is finished, so there is no separate read state.

import Membership from "../../models/Membership.js";
import Donation from "../../models/Donation.js";
import AdminAccessRequest from "../../models/AdminAccessRequest.js";

const LIMIT = 8;

const allowed = (admin, permission) => {
  if (admin.role === "super_admin") return true;

  const [module, action] = permission.split(".");
  return admin.permissions?.[module]?.[action] === true;
};

const rupees = (amount) => `₹${Number(amount || 0).toLocaleString("en-IN")}`;

export const getAdminNotifications = async (req, res) => {
  const admin = req.admin;
  const jobs = [];

  if (allowed(admin, "membership.verify_payment")) {
    jobs.push(
      Membership.find({
        applicationStatus: "pending",
        "payment.paymentStatus": "verification_pending",
      })
        .sort({ updatedAt: -1 })
        .limit(LIMIT)
        .select("fullName applicationReference updatedAt")
        .lean()
        .then((rows) =>
          rows.map((row) => ({
            id: `membership-payment-${row._id}`,
            title: "Payment to verify",
            detail: `${row.fullName} · ${row.applicationReference}`,
            createdAt: row.updatedAt,
            href: `/admin/membership?filter=payment&application=${row._id}`,
          }))
        )
    );
  }

  if (allowed(admin, "membership.approve")) {
    jobs.push(
      Membership.find({
        applicationStatus: "pending",
        "payment.paymentStatus": "verified",
      })
        .sort({ updatedAt: -1 })
        .limit(LIMIT)
        .select("fullName applicationReference updatedAt")
        .lean()
        .then((rows) =>
          rows.map((row) => ({
            id: `membership-approval-${row._id}`,
            title: "Ready for approval",
            detail: `${row.fullName} · ${row.applicationReference}`,
            createdAt: row.updatedAt,
            href: `/admin/membership?filter=ready&application=${row._id}`,
          }))
        )
    );
  }

  if (allowed(admin, "donations.verify_payment")) {
    jobs.push(
      Donation.find({ paymentStatus: "verification_pending" })
        .sort({ updatedAt: -1 })
        .limit(LIMIT)
        .select("donorName amount reference updatedAt")
        .lean()
        .then((rows) =>
          rows.map((row) => ({
            id: `donation-${row._id}`,
            title: "Donation to verify",
            detail: `${row.donorName} · ${rupees(row.amount)} · ${row.reference}`,
            createdAt: row.updatedAt,
            href: `/admin/donations?status=verification_pending&id=${row._id}`,
          }))
        )
    );
  }

  if (admin.role === "super_admin") {
    jobs.push(
      AdminAccessRequest.find({ status: "pending" })
        .sort({ createdAt: -1 })
        .limit(LIMIT)
        .select("fullName email createdAt")
        .lean()
        .then((rows) =>
          rows.map((row) => ({
            id: `access-${row._id}`,
            title: "Admin access request",
            detail: `${row.fullName} · ${row.email}`,
            createdAt: row.createdAt,
            href: "/admin/admins?tab=requests",
          }))
        )
    );
  }

  const items = (await Promise.all(jobs))
    .flat()
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .slice(0, 15);

  return res.status(200).json({
    success: true,
    message: "Notifications fetched.",
    data: { items },
  });
};
