
import { isValidPermission } from "../config/adminPermissions.js";

// ==========================================
// ADMIN PERMISSION MIDDLEWARE
// ==========================================

const requirePermission = (permission) => {

  // Validate permission when defining the route
  if (!isValidPermission(permission)) {
    throw new Error(
      `Invalid admin permission configured: ${permission}`
    );
  }

  return (req, res, next) => {
    try {

      // Check authentication
      if (!req.admin) {
        return res.status(401).json({
          success: false,
          message: "Authentication required.",
        });
      }

      // Super Admin has complete access
      if (req.admin.role === "super_admin") {
        return next();
      }

      // Get assigned permissions
      const permissions = req.admin.permissions;

      if (
        !permissions ||
        typeof permissions !== "object" ||
        Array.isArray(permissions)
      ) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to perform this action.",
        });
      }

      // Check nested permission safely
      const permissionParts = permission.split(".");

      let current = permissions;

      for (const key of permissionParts) {

        if (
          !current ||
          typeof current !== "object" ||
          !Object.hasOwn(current, key)
        ) {
          current = undefined;
          break;
        }

        current = current[key];
      }

      // Grant access only when explicitly true
      if (current === true) {
        return next();
      }

      return res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });

    } catch (error) {
      return next(error);
    }
  };
};

export default requirePermission;
