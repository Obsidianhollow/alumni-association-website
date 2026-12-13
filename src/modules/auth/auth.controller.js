
import jwt from "jsonwebtoken";
import Member from "../../models/Member.js";
import ApiError from "../../utils/ApiError.js";

// ==========================================
// REGISTER NEW MEMBER
// ==========================================

export const registerMember = async (req, res, next) => {
  try {
    const {
      fullName,
      email,
      password,
      phone,
      graduationYear,
      department,
    } = req.body;

    // ======================================
    // VALIDATE REQUIRED FIELDS
    // ======================================

    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !fullName.trim() ||
      !email.trim() ||
      !password
    ) {
      throw new ApiError(
        400,
        "Full name, email and password are required."
      );
    }

    const normalizedName = fullName.trim();
    const normalizedEmail = email.trim().toLowerCase();

    // ======================================
    // VALIDATE FIELD LENGTHS
    // ======================================

    if (normalizedName.length > 100) {
      throw new ApiError(
        400,
        "Full name cannot exceed 100 characters."
      );
    }

    if (normalizedEmail.length > 254) {
      throw new ApiError(
        400,
        "Email cannot exceed 254 characters."
      );
    }

    // ======================================
    // VALIDATE EMAIL
    // ======================================

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail)) {
      throw new ApiError(
        400,
        "Please enter a valid email address."
      );
    }

    // ======================================
    // VALIDATE PASSWORD
    // ======================================

    if (password.length < 8 || password.length > 128) {
      throw new ApiError(
        400,
        "Password must contain between 8 and 128 characters."
      );
    }

    // ======================================
    // VALIDATE OPTIONAL PHONE
    // ======================================

    let normalizedPhone = "";

    if (phone !== undefined && phone !== null && phone !== "") {
      if (
        typeof phone !== "string" ||
        phone.trim().length > 20
      ) {
        throw new ApiError(
          400,
          "Please provide a valid phone number."
        );
      }

      normalizedPhone = phone.trim();
    }

    // ======================================
    // VALIDATE GRADUATION YEAR
    // ======================================

    let normalizedGraduationYear = null;

    if (
      graduationYear !== undefined &&
      graduationYear !== null &&
      graduationYear !== ""
    ) {
      const year = Number(graduationYear);

      if (
        !Number.isInteger(year) ||
        year < 1900 ||
        year > 2100
      ) {
        throw new ApiError(
          400,
          "Please provide a valid graduation year."
        );
      }

      normalizedGraduationYear = year;
    }

    // ======================================
    // VALIDATE DEPARTMENT
    // ======================================

    let normalizedDepartment = "";

    if (
      department !== undefined &&
      department !== null &&
      department !== ""
    ) {
      if (
        typeof department !== "string" ||
        department.trim().length > 100
      ) {
        throw new ApiError(
          400,
          "Department cannot exceed 100 characters."
        );
      }

      normalizedDepartment = department.trim();
    }

    // ======================================
    // CHECK EXISTING MEMBER
    // ======================================

    const existingMember = await Member.findOne({
      email: normalizedEmail,
    });

    if (existingMember) {
      throw new ApiError(
        409,
        "Email is already registered."
      );
    }

    // ======================================
    // CREATE MEMBER ACCOUNT
    // ======================================

    const member = await Member.create({
      fullName: normalizedName,
      email: normalizedEmail,
      password,
      phone: normalizedPhone,
      graduationYear: normalizedGraduationYear,
      department: normalizedDepartment,

      // Every new member requires approval
      accountStatus: "pending",
    });

    // ======================================
    // SUCCESS RESPONSE
    // ======================================

    return res.status(201).json({
      success: true,
      message:
        "Registration submitted. Your account is awaiting admin approval.",

      data: {
        memberId: member._id,
        fullName: member.fullName,
        email: member.email,
        accountStatus: member.accountStatus,
      },
    });

  } catch (error) {

    // Handle simultaneous duplicate registrations
    if (error.code === 11000) {
      return next(
        new ApiError(
          409,
          "Email is already registered."
        )
      );
    }

    return next(error);
  }
};

// ==========================================
// MEMBER LOGIN
// ==========================================

export const memberLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      email.trim().length > 254 ||
      password.length > 128
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid email and password are required.",
      });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const member = await Member.findOne({
      email: email.trim().toLowerCase(),
    }).select("+password");

    if (!member || !(await member.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    if (member.accountStatus !== "approved") {
      return res.status(403).json({
        success: false,
        message:
          member.accountStatus === "pending"
            ? "Your account is awaiting admin approval."
            : "Your account has been rejected.",
      });
    }

    const token = jwt.sign(
      {
        memberId: member._id.toString(),
        tokenVersion: member.tokenVersion,
      },
      process.env.JWT_SECRET,
      {
        algorithm: "HS256",
        expiresIn: process.env.JWT_EXPIRES_IN || "1d",
      }
    );

    res.cookie("memberToken", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Member login successful.",
      data: {
        id: member._id,
        fullName: member.fullName,
        email: member.email,
        accountStatus: member.accountStatus,
      },
    });
  } catch (error) {
    return next(error);
  }
};


// ==========================================
// GET LOGGED-IN MEMBER PROFILE
// ==========================================

export const getMemberProfile = async (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.status(200).json({
    success: true,
    message: "Member profile fetched successfully.",
    data: {
      id: req.member._id,
      fullName: req.member.fullName,
      email: req.member.email,
      phone: req.member.phone,
      graduationYear: req.member.graduationYear,
      department: req.member.department,
      accountStatus: req.member.accountStatus,
    },
  });
};


// ==========================================
// MEMBER LOGOUT
// ==========================================

export const memberLogout = async (req, res, next) => {
  try {
    const result = await Member.updateOne(
      {
        _id: req.member._id,
        tokenVersion: req.member.tokenVersion,
      },
      {
        $inc: { tokenVersion: 1 },
      }
    );

    if (result.modifiedCount !== 1) {
      return res.status(409).json({
        success: false,
        message: "Session has changed. Please authenticate again.",
      });
    }

    res.clearCookie("memberToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Member logged out successfully.",
    });
  } catch (error) {
    return next(error);
  }
};
