
import mongoose from "mongoose";
import { z } from "zod";
import Membership from "../../models/Membership.js";
import Member from "../../models/Member.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

// ==========================================
// HELPERS
// ==========================================

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Public cards. Email, phone, and address stay off this response.
export const getMemberCards = async (req, res, next) => {
  try {
    const memberships = await Membership.find({ membershipStatus: "active" })
      .select(
        "fullName graduationYear department profession organization cityCountry member"
      )
      .populate({ path: "member", select: "photo" })
      .sort({ fullName: 1 })
      .lean();

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      data: memberships.map((row) => ({
        id: String(row._id),
        fullName: row.fullName,
        graduationYear: row.graduationYear,
        department: row.department || "",
        profession: row.profession || "",
        organization: row.organization || "",
        city: row.cityCountry || "",
        photo: row.member?.photo?.url || "",
      })),
    });
  } catch (error) {
    return next(error);
  }
};

const getMemberId = (req) =>
  req.member?._id || req.user?._id;

const getAdminId = (req) =>
  req.admin?._id;

const getPagination = (req) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
  );

  return { page, limit, skip: (page - 1) * limit };
};

const optionalText = (max) => z.string().trim().max(max).optional().default("");
const requiredText = (label, max) =>
  z.string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} cannot exceed ${max} characters.`);

const applicationSchema = z.object({
  fullName: requiredText("Full name", 100),
  nameAtSchool: optionalText(100),
  passingYear: z.coerce
    .number()
    .int()
    .min(1900, "Please enter a valid year of passing.")
    .max(new Date().getFullYear(), "Please enter a valid year of passing."),
  classStream: requiredText("Class / stream", 100),
  dateOfBirth: z.coerce
    .date({ error: "Please enter a valid date of birth." })
    .max(new Date(), "Please enter a valid date of birth."),
  gender: z.enum(["Male", "Female", "Other / Prefer not to say"], {
    error: "Please select your gender.",
  }),
  phone: requiredText("Mobile number", 20),
  address: requiredText("Current address", 500),
  cityCountry: requiredText("City / country", 100),
  profession: optionalText(100),
  organization: optionalText(150),
  contributions: z
    .array(
      z.enum([
        "Mentoring",
        "Career Guidance",
        "Placement Support",
        "Academic Support",
        "Events",
        "School Development",
        "Other",
      ])
    )
    .optional()
    .default([]),
  otherContribution: optionalText(200),
  participate: z.enum(["Yes", "No"], {
    error: "Please tell us if you would like to participate.",
  }),
  communication: z.enum(["WhatsApp", "Email", "Phone"], {
    error: "Please select a preferred mode of communication.",
  }),
  declarationAccepted: z.literal(true, {
    error: "Please accept the declaration.",
  }),
  declarationPlace: requiredText("Place", 100),
  declarationDate: z.coerce.date({ error: "Please enter a valid declaration date." }),
});

// ==========================================
// 1. SUBMIT MEMBERSHIP APPLICATION
// ==========================================

export const submitMembershipApplication = async (req, res) => {
  const memberId = getMemberId(req);

  if (!memberId) {
    return res.status(401).json({
      success: false,
      message: "Please log in to submit a membership application.",
    });
  }

  const member = await Member.findById(memberId).select(
    "fullName email phone graduationYear department"
  );

  if (!member) {
    return res.status(404).json({
      success: false,
      message: "Member account not found.",
    });
  }

  const existingApplication = await Membership.findOne({
    member: member._id,
  });

  if (existingApplication) {
    return res.status(409).json({
      success: false,
      message: "You have already submitted a membership application.",
      data: {
        applicationReference: existingApplication.applicationReference,
        applicationStatus: existingApplication.applicationStatus,
      },
    });
  }

  const parsed = applicationSchema.safeParse(req.body || {});

  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0].message,
    });
  }

  const form = parsed.data;

  try {
    const application = await Membership.create({
      member: member._id,
      fullName: form.fullName,
      email: member.email,
      phone: form.phone,
      graduationYear: form.passingYear,
      department: member.department,
      nameAtSchool: form.nameAtSchool,
      classStream: form.classStream,
      dateOfBirth: form.dateOfBirth,
      gender: form.gender,
      address: form.address,
      cityCountry: form.cityCountry,
      profession: form.profession,
      organization: form.organization,
      contributions: form.contributions,
      otherContribution: form.contributions.includes("Other")
        ? form.otherContribution
        : "",
      participateInActivities: form.participate === "Yes",
      preferredCommunication: form.communication,
      declaration: {
        accepted: true,
        place: form.declarationPlace,
        date: form.declarationDate,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Membership application submitted successfully.",
      data: {
        applicationReference: application.applicationReference,
        applicationStatus: application.applicationStatus,
        membershipStatus: application.membershipStatus,
        createdAt: application.createdAt,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A membership application already exists for this account.",
      });
    }

    throw error;
  }
};

// ==========================================
// 2. GET MEMBER'S OWN APPLICATION STATUS
// ==========================================

export const getMyMembershipStatus = async (req, res) => {
  const memberId = getMemberId(req);

  if (!memberId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  const application = await Membership.findOne({
    member: memberId,
  }).select("-payment.gatewayOrderId");

  if (!application) {
    return res.status(404).json({
      success: false,
      message: "No membership application found.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Membership status fetched successfully.",
    data: application,
  });
};

// ==========================================
// 3. GET ALL MEMBERSHIP APPLICATIONS
// ADMIN
// ==========================================

export const getAllMembershipApplications = async (req, res) => {
  const { page, limit, skip } = getPagination(req);

  const filter = {};

  const allowedStatuses = ["pending", "approved", "rejected"];

  if (req.query.status) {
    if (!allowedStatuses.includes(req.query.status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid application status filter.",
      });
    }

    filter.applicationStatus = req.query.status;
  }

  const allowedPaymentStatuses = [
    "not_started",
    "pending",
    "verification_pending",
    "verified",
    "rejected",
    "failed",
  ];

  if (req.query.paymentStatus) {
    if (!allowedPaymentStatuses.includes(req.query.paymentStatus)) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment status filter.",
      });
    }

    filter["payment.paymentStatus"] = req.query.paymentStatus;
  }

  if (req.query.search?.trim()) {
    const search = escapeRegex(req.query.search.trim());

    filter.$or = [
      { fullName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
      { applicationReference: { $regex: search, $options: "i" } },
    ];
  }

  if (req.query.department?.trim()) {
    filter.department = {
      $regex: `^${escapeRegex(req.query.department.trim())}$`,
      $options: "i",
    };
  }

  const [applications, total] = await Promise.all([
    Membership.find(filter)
      .populate("member", "fullName email")
      .populate("reviewedBy", "fullName email")
      .populate("payment.verifiedBy", "fullName email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    Membership.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    message: "Membership applications fetched successfully.",
    data: {
      applications,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    },
  });
};

// ==========================================
// DASHBOARD STATISTICS
// ADMIN
// ==========================================

export const getMembershipStats = async (req, res) => {
  const [
    statusCounts,
    readyForApproval,
    paymentsAwaitingVerification,
    activeMembers,
    revenue,
    totalAccounts,
  ] =
    await Promise.all([
      Membership.aggregate([
        { $group: { _id: "$applicationStatus", count: { $sum: 1 } } },
      ]),
      Membership.countDocuments({
        applicationStatus: "pending",
        "payment.paymentStatus": "verified",
      }),
      Membership.countDocuments({
        applicationStatus: "pending",
        "payment.paymentStatus": "verification_pending",
      }),
      Membership.countDocuments({ membershipStatus: "active" }),
      Membership.aggregate([
        { $match: { "payment.paymentStatus": "verified" } },
        { $group: { _id: null, total: { $sum: "$payment.amount" } } },
      ]),
      Member.countDocuments(),
    ]);

  const applications = { total: 0, pending: 0, approved: 0, rejected: 0 };

  statusCounts.forEach(({ _id, count }) => {
    applications[_id] = count;
    applications.total += count;
  });

  return res.status(200).json({
    success: true,
    message: "Membership statistics fetched successfully.",
    data: {
      totalAccounts,
      applications,
      readyForApproval,
      paymentsAwaitingVerification,
      activeMembers,
      revenue: revenue[0]?.total || 0,
    },
  });
};

// ==========================================
// 4. GET SINGLE MEMBERSHIP APPLICATION
// ADMIN
// ==========================================

export const getMembershipApplicationById = async (req, res) => {
  const { applicationId } = req.params;

  if (!mongoose.isValidObjectId(applicationId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid membership application ID.",
    });
  }

  const application = await Membership.findById(applicationId)
    .populate("member", "fullName email phone graduationYear department")
    .populate("reviewedBy", "fullName email")
    .populate("payment.verifiedBy", "fullName email");

  if (!application) {
    return res.status(404).json({
      success: false,
      message: "Membership application not found.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Membership application fetched successfully.",
    data: application,
  });
};

// ==========================================
// 5. APPROVE MEMBERSHIP APPLICATION
// ADMIN
// ==========================================

export const approveMembershipApplication = async (req, res) => {
  const adminId = getAdminId(req);
  const { applicationId } = req.params;

  if (!adminId) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required.",
    });
  }

  if (!mongoose.isValidObjectId(applicationId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid membership application ID.",
    });
  }

  const application = await Membership.findById(applicationId);

  if (!application) {
    return res.status(404).json({
      success: false,
      message: "Membership application not found.",
    });
  }

  if (application.applicationStatus !== "pending") {
    return res.status(409).json({
      success: false,
      message: `Application is already ${application.applicationStatus}.`,
    });
  }

  const remarks = req.body?.remarks?.trim() || "";

  if (remarks.length > 1000) {
    return res.status(400).json({
      success: false,
      message: "Remarks cannot exceed 1000 characters.",
    });
  }

  if (application.payment.paymentStatus !== "verified") {
    return res.status(409).json({
      success: false,
      message: "Payment must be verified before the application can be approved.",
    });
  }

  application.applicationStatus = "approved";
  application.reviewedBy = adminId;
  application.reviewedAt = new Date();
  application.adminRemarks = remarks;

  // Lifetime membership: active from approval, no expiry.
  application.membershipStatus = "active";
  application.activatedAt = new Date();
  application.expiresAt = null;

  await application.save();

  await writeAdminAuditLog({
    adminId,
    action: "approve",
    module: "membership",
    targetId: application._id,
    targetType: "Membership",
    details: {
      applicationReference: application.applicationReference,
      applicantEmail: application.email,
    },
    req,
  });

  return res.status(200).json({
    success: true,
    message: "Application approved. Lifetime membership activated.",
    data: {
      applicationReference: application.applicationReference,
      applicationStatus: application.applicationStatus,
      paymentStatus: application.payment.paymentStatus,
      membershipStatus: application.membershipStatus,
      activatedAt: application.activatedAt,
    },
  });
};

// ==========================================
// 6. REJECT MEMBERSHIP APPLICATION
// ADMIN
// ==========================================

export const rejectMembershipApplication = async (req, res) => {
  const adminId = getAdminId(req);
  const { applicationId } = req.params;

  if (!adminId) {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required.",
    });
  }

  if (!mongoose.isValidObjectId(applicationId)) {
    return res.status(400).json({
      success: false,
      message: "Invalid membership application ID.",
    });
  }

  const application = await Membership.findById(applicationId);

  if (!application) {
    return res.status(404).json({
      success: false,
      message: "Membership application not found.",
    });
  }

  if (application.applicationStatus !== "pending") {
    return res.status(409).json({
      success: false,
      message: `Application is already ${application.applicationStatus}.`,
    });
  }

  const remarks = req.body?.remarks?.trim() || "";

  if (!remarks) {
    return res.status(400).json({
      success: false,
      message: "Please provide a rejection reason.",
    });
  }

  if (remarks.length > 1000) {
    return res.status(400).json({
      success: false,
      message: "Rejection reason cannot exceed 1000 characters.",
    });
  }

  application.applicationStatus = "rejected";
  application.reviewedBy = adminId;
  application.reviewedAt = new Date();
  application.adminRemarks = remarks;

  await application.save();

  await writeAdminAuditLog({
    adminId,
    action: "reject",
    module: "membership",
    targetId: application._id,
    targetType: "Membership",
    details: {
      applicationReference: application.applicationReference,
      applicantEmail: application.email,
      reason: remarks,
    },
    req,
  });

  return res.status(200).json({
    success: true,
    message:
      application.payment.paymentStatus === "verified"
        ? "Application rejected. The applicant has already paid, so a refund is due."
        : "Membership application rejected.",
    data: {
      applicationReference: application.applicationReference,
      applicationStatus: application.applicationStatus,
    },
  });
};
