import Membership from "../../models/Membership.js";
import Donation from "../../models/Donation.js";

const csvCell = (value) => `"${value == null ? "" : String(value).replace(/"/g, '""')}"`;

const toCsv = (rows) => rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

const monthKey = (date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  })
    .format(date)
    .slice(0, 7);

const last12Months = () => {
  const cursor = new Date();
  cursor.setDate(1);

  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(cursor);
    date.setMonth(cursor.getMonth() - (11 - index));
    const key = monthKey(date);
    const [year, month] = key.split("-");
    const label = new Date(Number(year), Number(month) - 1, 1).toLocaleDateString(
      "en-IN",
      { month: "short", year: "numeric" }
    );

    return { key, label };
  });
};

const countByMonth = (rows) =>
  Object.fromEntries(rows.map((row) => [row._id, row]));

const byMonth = (field) => [
  {
    $group: {
      _id: {
        $dateToString: {
          format: "%Y-%m",
          date: field,
          timezone: "Asia/Kolkata",
        },
      },
      count: { $sum: 1 },
      total: { $sum: "$amount" },
    },
  },
];

export const getReports = async (req, res) => {
  const [
    membershipStatus,
    membershipRevenue,
    activeMembers,
    awaitingMembership,
    donationStats,
    awaitingDonations,
    applicationsByMonth,
    membershipPaidByMonth,
    donationsByMonth,
  ] = await Promise.all([
    Membership.aggregate([
      { $group: { _id: "$applicationStatus", count: { $sum: 1 } } },
    ]),
    Membership.aggregate([
      { $match: { "payment.paymentStatus": "verified" } },
      { $group: { _id: null, total: { $sum: "$payment.amount" }, count: { $sum: 1 } } },
    ]),
    Membership.countDocuments({ membershipStatus: "active" }),
    Membership.countDocuments({
      applicationStatus: "pending",
      "payment.paymentStatus": "verification_pending",
    }),
    Donation.aggregate([
      { $match: { paymentStatus: "verified" } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    Donation.countDocuments({ paymentStatus: "verification_pending" }),
    Membership.aggregate(byMonth("$createdAt")),
    Membership.aggregate([
      { $match: { "payment.paymentStatus": "verified" } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: "$payment.verifiedAt",
              timezone: "Asia/Kolkata",
            },
          },
          count: { $sum: 1 },
          total: { $sum: "$payment.amount" },
        },
      },
    ]),
    Donation.aggregate([
      { $match: { paymentStatus: "verified" } },
      ...byMonth("$verifiedAt"),
    ]),
  ]);

  const applications = { total: 0, pending: 0, approved: 0, rejected: 0 };
  membershipStatus.forEach(({ _id, count }) => {
    if (_id) applications[_id] = count;
    applications.total += count;
  });

  const submitted = countByMonth(applicationsByMonth);
  const paid = countByMonth(membershipPaidByMonth);
  const donated = countByMonth(donationsByMonth);

  const months = last12Months().map(({ key, label }) => ({
    label,
    applications: submitted[key]?.count || 0,
    membershipPayments: paid[key]?.count || 0,
    membershipRevenue: paid[key]?.total || 0,
    donations: donated[key]?.count || 0,
    donationAmount: donated[key]?.total || 0,
  }));

  return res.status(200).json({
    success: true,
    message: "Reports fetched.",
    data: {
      membership: {
        applications,
        activeMembers,
        revenue: membershipRevenue[0]?.total || 0,
        verifiedPayments: membershipRevenue[0]?.count || 0,
        awaitingPayment: awaitingMembership,
      },
      donations: {
        verifiedCount: donationStats[0]?.count || 0,
        verifiedTotal: donationStats[0]?.total || 0,
        awaiting: awaitingDonations,
      },
      months,
    },
  });
};

const sendCsv = (res, filename, rows) => {
  res.set("Content-Type", "text/csv; charset=utf-8");
  res.set("Content-Disposition", `attachment; filename="${filename}"`);
  return res.status(200).send(`\uFEFF${toCsv(rows)}`);
};

export const exportReport = async (req, res) => {
  if (req.query.type === "membership") {
    const applications = await Membership.find()
      .select(
        "applicationReference fullName email graduationYear applicationStatus membershipStatus payment.amount payment.paymentStatus payment.transactionId createdAt payment.verifiedAt"
      )
      .sort({ createdAt: -1 })
      .lean();

    return sendCsv(res, "membership-report.csv", [
      [
        "Reference",
        "Name",
        "Email",
        "Passing year",
        "Application",
        "Membership",
        "Amount",
        "Payment",
        "Transaction ID",
        "Submitted",
        "Payment verified",
      ],
      ...applications.map((item) => [
        item.applicationReference,
        item.fullName,
        item.email,
        item.graduationYear,
        item.applicationStatus,
        item.membershipStatus,
        item.payment?.amount ?? "",
        item.payment?.paymentStatus ?? "",
        item.payment?.transactionId ?? "",
        item.createdAt ? new Date(item.createdAt).toISOString() : "",
        item.payment?.verifiedAt ? new Date(item.payment.verifiedAt).toISOString() : "",
      ]),
    ]);
  }

  if (req.query.type === "donations") {
    const donations = await Donation.find()
      .select(
        "reference donorName email phone amount paymentStatus transactionId createdAt verifiedAt"
      )
      .sort({ createdAt: -1 })
      .lean();

    return sendCsv(res, "donations-report.csv", [
      [
        "Reference",
        "Name",
        "Email",
        "Phone",
        "Amount",
        "Payment",
        "Transaction ID",
        "Submitted",
        "Verified",
      ],
      ...donations.map((item) => [
        item.reference,
        item.donorName,
        item.email,
        item.phone,
        item.amount,
        item.paymentStatus,
        item.transactionId,
        item.createdAt ? new Date(item.createdAt).toISOString() : "",
        item.verifiedAt ? new Date(item.verifiedAt).toISOString() : "",
      ]),
    ]);
  }

  return res.status(400).json({
    success: false,
    message: "Choose a membership or donations export.",
  });
};
