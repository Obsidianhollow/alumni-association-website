import express from "express";

import authenticateAdmin from "../../middleware/authenticateAdmin.js";
import requirePermission from "../../middleware/requirePermission.js";
import { getReports, exportReport } from "./report.controller.js";

const router = express.Router();

router.get(
  "/",
  authenticateAdmin,
  requirePermission("reports.view"),
  getReports
);

router.get(
  "/export",
  authenticateAdmin,
  requirePermission("reports.export"),
  exportReport
);

export default router;
