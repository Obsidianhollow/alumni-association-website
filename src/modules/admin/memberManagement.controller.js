
import mongoose from "mongoose";

import Member from "../../models/Member.js";
import ApiError from "../../utils/ApiError.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

// ==========================================
// DASHBOARD SUMMARY
// ==========================================

export const getMemberDashboardStats = async (req, res, next) => {
  try {
    const stats = await Member.aggregate([
      {
        $group: {
          _id: "$accountStatus",
          count: { $sum: 1 },
        },
      },
    ]);

    const summary = {
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
    };

    stats.forEach((item) => {
      summary[item._id] = item.count;
      summary.total += item.count;
    });

    return res.status(200).json({
      success: true,
      message: "Member statistics fetched successfully.",
      data: summary,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// GET ALL MEMBERS
// ==========================================

export const getAllMembers = async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);

    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(req.query.limit, 10) || 10)
    );

    const skip = (page - 1) * limit;

    const { status, search, department, graduationYear } = req.query;

    const filter = {};

    if (status) {
      const allowedStatuses = ["pending", "approved", "rejected"];

      if (!allowedStatuses.includes(status)) {
        throw new ApiError(400, "Invalid member status filter.");
      }

      filter.accountStatus = status;
    }

    if (search && search.trim()) {
      const searchTerm = search.trim().slice(0, 100);

      const escapedSearch = searchTerm.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );

      const searchRegex = new RegExp(escapedSearch, "i");

      filter.$or = [
        { fullName: searchRegex },
        { email: searchRegex },
        { phone: searchRegex },
      ];
    }

    if (department && department.trim()) {
      filter.department = department.trim();
    }

    if (graduationYear !== undefined) {
      const year = Number(graduationYear);

      if (!Number.isInteger(year) || year < 1900 || year > 2100) {
        throw new ApiError(400, "Invalid graduation year filter.");
      }

      filter.graduationYear = year;
    }

    const [members, total] = await Promise.all([
      Member.find(filter)
        .select("-password")
        .populate("approvedBy", "fullName email")
        .populate("rejectedBy", "fullName email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Member.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      message: "Members fetched successfully.",
      data: {
        members,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasNextPage: page * limit < total,
          hasPreviousPage: page > 1,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// GET SINGLE MEMBER DETAILS
// ==========================================

export const getMemberById = async (req, res, next) => {
  try {
    const { memberId } = req.params;

    if (!mongoose.isValidObjectId(memberId)) {
      throw new ApiError(400, "Invalid member ID.");
    }

    const member = await Member.findById(memberId)
      .select("-password")
      .populate("approvedBy", "fullName email")
      .populate("rejectedBy", "fullName email")
      .lean();

    if (!member) {
      throw new ApiError(404, "Member not found.");
    }

    return res.status(200).json({
      success: true,
      message: "Member details fetched successfully.",
      data: member,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// APPROVE MEMBER
// ==========================================

export const approveMember = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { memberId } = req.params;
    const adminId = req.admin._id;

    if (!mongoose.isValidObjectId(memberId)) {
      throw new ApiError(400, "Invalid member ID.");
    }

    let approvedMember = null;

    await session.withTransaction(async () => {
      approvedMember = await Member.findOneAndUpdate(
        {
          _id: memberId,
          accountStatus: "pending",
        },
        {
          $set: {
            accountStatus: "approved",
            approvedAt: new Date(),
            approvedBy: adminId,
            rejectedAt: null,
            rejectedBy: null,
          },
        },
        {
          new: true,
          runValidators: true,
          session,
        }
      ).select("-password");

      if (!approvedMember) {
        const existingMember = await Member.findById(memberId)
          .select("accountStatus")
          .session(session)
          .lean();

        if (!existingMember) {
          throw new ApiError(404, "Member not found.");
        }

        throw new ApiError(
          409,
          `This application cannot be approved because its current status is ${existingMember.accountStatus}.`
        );
      }

      await writeAdminAuditLog({
        adminId,
        action: "approve",
        module: "members",
        targetId: approvedMember._id,
        targetType: "Member",
        details: {
          memberName: approvedMember.fullName,
          memberEmail: approvedMember.email,
          previousStatus: "pending",
          newStatus: "approved",
        },
        req,
        session,
      });
    });

    return res.status(200).json({
      success: true,
      message: "Member approved successfully.",
      data: approvedMember,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};

// ==========================================
// REJECT MEMBER
// ==========================================

export const rejectMember = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { memberId } = req.params;
    const adminId = req.admin._id;

    if (!mongoose.isValidObjectId(memberId)) {
      throw new ApiError(400, "Invalid member ID.");
    }

    let rejectionReason = "";

    if (req.body?.reason !== undefined) {
      if (typeof req.body.reason !== "string") {
        throw new ApiError(400, "Rejection reason must be text.");
      }

      rejectionReason = req.body.reason.trim();

      if (rejectionReason.length > 500) {
        throw new ApiError(
          400,
          "Rejection reason cannot exceed 500 characters."
        );
      }
    }

    let rejectedMember = null;

    await session.withTransaction(async () => {
      rejectedMember = await Member.findOneAndUpdate(
        {
          _id: memberId,
          accountStatus: "pending",
        },
        {
          $set: {
            accountStatus: "rejected",
            rejectedAt: new Date(),
            rejectedBy: adminId,
            approvedAt: null,
            approvedBy: null,
          },
        },
        {
          new: true,
          runValidators: true,
          session,
        }
      ).select("-password");

      if (!rejectedMember) {
        const existingMember = await Member.findById(memberId)
          .select("accountStatus")
          .session(session)
          .lean();

        if (!existingMember) {
          throw new ApiError(404, "Member not found.");
        }

        throw new ApiError(
          409,
          `This application cannot be rejected because its current status is ${existingMember.accountStatus}.`
        );
      }

      await writeAdminAuditLog({
        adminId,
        action: "reject",
        module: "members",
        targetId: rejectedMember._id,
        targetType: "Member",
        details: {
          memberName: rejectedMember.fullName,
          memberEmail: rejectedMember.email,
          previousStatus: "pending",
          newStatus: "rejected",
          rejectionReason,
        },
        req,
        session,
      });
    });

    return res.status(200).json({
      success: true,
      message: "Member rejected successfully.",
      data: rejectedMember,
    });
  } catch (error) {
    next(error);
  } finally {
    await session.endSession();
  }
};
