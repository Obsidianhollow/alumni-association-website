
import mongoose from "mongoose";
import Membership from "../../models/Membership.js";
import Member from "../../models/Member.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

// ==========================================
// HELPERS
// ==========================================

const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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

  try {
    const application = await Membership.create({
      member: member._id,
      fullName: member.fullName,
      email: member.email,
      phone: member.phone,
      graduationYear: member.graduationYear,
      department: member.department,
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

  application.applicationStatus = "approved";
  application.reviewedBy = adminId;
  application.reviewedAt = new Date();
  application.adminRemarks = remarks;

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
    message: "Membership application approved. Payment is now unlocked.",
    data: {
      applicationReference: application.applicationReference,
      applicationStatus: application.applicationStatus,
      paymentStatus: application.payment.paymentStatus,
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
    message: "Membership application rejected.",
    data: {
      applicationReference: application.applicationReference,
      applicationStatus: application.applicationStatus,
    },
  });
};
