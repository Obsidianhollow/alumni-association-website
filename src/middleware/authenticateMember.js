
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import Member from "../models/Member.js";

const authenticateMember = async (req, res, next) => {
  try {
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const token = req.cookies?.memberToken;

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication required. Please log in.",
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET,
      { algorithms: ["HS256"] }
    );

    if (
      !decoded ||
      typeof decoded !== "object" ||
      typeof decoded.memberId !== "string" ||
      !mongoose.isValidObjectId(decoded.memberId) ||
      !Number.isSafeInteger(decoded.tokenVersion) ||
      decoded.tokenVersion < 0
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
    }

    const member = await Member.findById(decoded.memberId);

    if (!member) {
      return res.status(401).json({
        success: false,
        message: "Member account not found.",
      });
    }

    if (member.accountStatus === "rejected") {
      return res.status(403).json({
        success: false,
        message: "Your member account is not active.",
      });
    }

    if (
      !Number.isSafeInteger(member.tokenVersion) ||
      member.tokenVersion < 0 ||
      decoded.tokenVersion !== member.tokenVersion
    ) {
      return res.status(401).json({
        success: false,
        message: "Your session has expired. Please log in again.",
      });
    }

    req.member = member;

    res.set("Cache-Control", "no-store");

    return next();
  } catch (error) {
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

export default authenticateMember;
