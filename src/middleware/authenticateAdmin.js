
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Admin from "../models/Admin.js";

const authenticateAdmin = async (req, res, next) => {
  try {
    // ======================================
    // JWT CONFIGURATION
    // ======================================

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    // ======================================
    // READ AUTHENTICATION COOKIE
    // ======================================

    const token = req.cookies?.adminToken;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please log in.",
      });
    }

    // ======================================
    // VERIFY JWT
    // ======================================

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      {
        algorithms: ["HS256"],
      }
    );

    // ======================================
    // VALIDATE TOKEN PAYLOAD
    // ======================================

    if (
      !decoded ||
      typeof decoded !== "object" ||
      typeof decoded.adminId !== "string" ||
      !mongoose.isValidObjectId(decoded.adminId) ||
      !Number.isSafeInteger(decoded.tokenVersion) ||
      decoded.tokenVersion < 0
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }

    // ======================================
    // FIND ADMIN ACCOUNT
    // ======================================

    const admin = await Admin.findById(decoded.adminId);

    if (!admin) {
      return res.status(401).json({
        success: false,
        message: "Admin account not found.",
      });
    }

    // ======================================
    // CHECK ACCOUNT STATUS
    // ======================================

    if (admin.accountStatus !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your admin account is not active.",
      });
    }

    // ======================================
    // CHECK SESSION VERSION
    // ======================================

    if (
      !Number.isSafeInteger(admin.tokenVersion) ||
      admin.tokenVersion < 0 ||
      decoded.tokenVersion !== admin.tokenVersion
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please log in again.",
      });
    }

    // ======================================
    // ATTACH AUTHENTICATED ADMIN
    // ======================================

    req.admin = admin;

    // Prevent caching of authenticated responses
    res.set("Cache-Control", "no-store");

    return next();

  } catch (error) {

    // Handle invalid or expired JWT
    if (
      error.name === "JsonWebTokenError" ||
      error.name === "TokenExpiredError" ||
      error.name === "NotBeforeError"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token.",
      });
    }

    return next(error);
  }
};

export default authenticateAdmin;
