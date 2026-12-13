
import AdminAuditLog from "../models/AdminAuditLog.js";

// ==========================================
// WRITE ADMIN AUDIT LOG
// ==========================================

const writeAdminAuditLog = async ({
  adminId,
  action,
  module,
  targetId = null,
  targetType = "",
  details = {},
  req = null,
}) => {
  // Validate required fields
  if (!adminId || !action || !module) {
    throw new Error(
      "Admin audit log requires adminId, action and module."
    );
  }

  // Validate action and module
  if (
    typeof action !== "string" ||
    typeof module !== "string" ||
    !action.trim() ||
    !module.trim()
  ) {
    throw new Error(
      "Audit log action and module must be valid strings."
    );
  }

  // Validate details
  if (
    !details ||
    typeof details !== "object" ||
    Array.isArray(details)
  ) {
    throw new Error(
      "Audit log details must be an object."
    );
  }

  // Create audit record
  const auditLog = await AdminAuditLog.create({
    admin: adminId,
    action: action.trim(),
    module: module.trim(),
    targetId,
    targetType,
    details,

    ipAddress: req?.ip || "",

    userAgent:
      typeof req?.get === "function"
        ? req.get("user-agent") || ""
        : "",
  });

  return auditLog;
};

export default writeAdminAuditLog;
