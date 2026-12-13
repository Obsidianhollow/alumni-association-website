
import jwt from "jsonwebtoken";
import Admin from "../../models/Admin.js";
import writeAdminAuditLog from "../../utils/writeAdminAuditLog.js";

// ==========================================
// ADMIN LOGIN
// ==========================================

export const adminLogin = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};

    // Validate input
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

    // Check JWT configuration
    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    // Find admin account
    const admin = await Admin.findOne({
      email: email.trim().toLowerCase(),
    }).select("+password");

    if (!admin) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    // Verify password
    const isPasswordValid = await admin.comparePassword(password);

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    // Check account status
    if (admin.accountStatus !== "active") {
      return res.status(403).json({
        success: false,
        message: "Your admin account is not active.",
      });
    }

    // Validate session version
    if (
      !Number.isSafeInteger(admin.tokenVersion) ||
      admin.tokenVersion < 0
    ) {
      throw new Error("Invalid admin session configuration.");
    }

    // Generate JWT
    const token = jwt.sign(
      {
        adminId: admin._id.toString(),
        tokenVersion: admin.tokenVersion,
      },
      process.env.JWT_SECRET,
      {
        algorithm: "HS256",
        expiresIn: process.env.JWT_EXPIRES_IN || "1d",
      }
    );

    // Update last login
    admin.lastLoginAt = new Date();
    await admin.save();

    // Set HTTP-only authentication cookie
    res.cookie("adminToken", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 24 * 60 * 60 * 1000,
    });

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Admin login successful.",
      data: {
        id: admin._id,
        fullName: admin.fullName,
        email: admin.email,
        role: admin.role,
        permissions: admin.permissions,
      },
    });
  } catch (error) {
    return next(error);
  }
};


// ==========================================
// GET LOGGED-IN ADMIN PROFILE
// ==========================================

export const getAdminProfile = async (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.status(200).json({
    success: true,
    message: "Admin profile fetched successfully.",
    data: {
      id: req.admin._id,
      fullName: req.admin.fullName,
      email: req.admin.email,
      role: req.admin.role,
      permissions: req.admin.permissions,
      accountStatus: req.admin.accountStatus,
    },
  });
};


// ==========================================
// ADMIN LOGOUT
// ==========================================

export const adminLogout = async (req, res, next) => {
  try {
    // Increment session version.
    // All previously issued JWTs for this admin
    // will become invalid once middleware checks it.

    const result = await Admin.updateOne(
      {
        _id: req.admin._id,
        tokenVersion: req.admin.tokenVersion,
      },
      {
        $inc: {
          tokenVersion: 1,
        },
      }
    );

    if (result.modifiedCount !== 1) {
      return res.status(409).json({
        success: false,
        message: "Session has changed. Please authenticate again.",
      });
    }

    // Clear authentication cookie
    res.clearCookie("adminToken", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    res.set("Cache-Control", "no-store");

    return res.status(200).json({
      success: true,
      message: "Admin logged out successfully.",
    });
  } catch (error) {
    return next(error);
  }
};

const sendAccountError = (res, status, message) =>
  res.status(status).json({ success: false, message });

const setAdminCookie = (res, admin) => {
  const token = jwt.sign(
    {
      adminId: admin._id.toString(),
      tokenVersion: admin.tokenVersion,
    },
    process.env.JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: process.env.JWT_EXPIRES_IN || "1d",
    }
  );

  res.cookie("adminToken", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 24 * 60 * 60 * 1000,
  });
};

// ==========================================
// UPDATE LOGGED-IN ADMIN ACCOUNT
// ==========================================

export const updateAdminAccount = async (req, res, next) => {
  try {
    const fullName =
      typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
    const currentPassword = req.body?.currentPassword;
    const newPassword = req.body?.newPassword;
    const changingPassword = typeof newPassword === "string" && newPassword.length > 0;

    if (!fullName || fullName.length > 100) {
      return sendAccountError(res, 400, "Name is required (up to 100 characters).");
    }

    const admin = await Admin.findById(req.admin._id).select("+password");

    if (!admin) {
      return sendAccountError(res, 401, "Admin account not found.");
    }

    admin.fullName = fullName;

    if (changingPassword) {
      if (typeof currentPassword !== "string" || !currentPassword) {
        return sendAccountError(res, 400, "Enter your current password to set a new one.");
      }

      if (newPassword.length < 8 || newPassword.length > 128) {
        return sendAccountError(res, 400, "New password must be 8–128 characters.");
      }

      if (!(await admin.comparePassword(currentPassword))) {
        return sendAccountError(res, 400, "Current password is incorrect.");
      }

      admin.password = newPassword;
      admin.tokenVersion += 1;
    }

    await admin.save();

    if (changingPassword) {
      setAdminCookie(res, admin);
    }

    await writeAdminAuditLog({
      adminId: admin._id,
      action: "update_account",
      module: "admins",
      targetId: admin._id,
      targetType: "Admin",
      details: { fullName, passwordChanged: changingPassword },
      req,
    });

    return res.status(200).json({
      success: true,
      message: changingPassword
        ? "Account updated. Other sessions for this account have been signed out."
        : "Account updated.",
      data: {
        id: admin._id,
        fullName: admin.fullName,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (error) {
    return next(error);
  }
};
