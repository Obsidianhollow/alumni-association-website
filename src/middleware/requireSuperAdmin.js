
const requireSuperAdmin = (req, res, next) => {
  try {
    // Check authentication
    if (!req.admin) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    // Only Super Admin can continue
    if (req.admin.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Only the Super Admin can perform this action.",
      });
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

export default requireSuperAdmin;
