
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";

// ==========================================
// ROUTE IMPORTS
// ==========================================

import authRoutes from "./modules/auth/auth.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import membershipRoutes from "./modules/membership/membership.routes.js";
import noticeRoutes from "./modules/notices/notice.routes.js";
import eventRoutes from "./modules/events/event.routes.js";
import donationRoutes from "./modules/donations/donation.routes.js";
import reportRoutes from "./modules/reports/report.routes.js";

// ==========================================
// MIDDLEWARE IMPORTS
// ==========================================

import errorHandler from "./middleware/errorHandler.js";

// ==========================================
// INITIALIZE EXPRESS
// ==========================================

const app = express();

app.disable("x-powered-by");

// Render terminates HTTPS. One hop lets req.secure see that connection
// so auth cookies can be marked Secure.
app.set("trust proxy", 1);

// ==========================================
// SECURITY MIDDLEWARE
// ==========================================

app.use(helmet());

// ==========================================
// CORS CONFIGURATION
// ==========================================

const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        return callback(null, true);
      }

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },

    credentials: true,

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS",
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-CSRF-Token",
    ],
  })
);

// ==========================================
// REQUEST LOGGING
// ==========================================

app.use(
  morgan(
    process.env.NODE_ENV === "production"
      ? "combined"
      : "dev"
  )
);

// ==========================================
// BODY PARSING
// ==========================================

app.use(express.json({ limit: "10mb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "1mb",
  })
);

app.use(cookieParser());

// ==========================================
// RATE LIMITING
// ==========================================

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV !== "production",

  message: {
    success: false,
    message: "Too many requests. Please try again later.",
  },
});

app.use("/api", limiter);

// ==========================================
// API ROUTES
// ==========================================

// AUTHENTICATION ROUTES
app.use("/api/auth", authRoutes);

// ADMIN ROUTES
app.use("/api/admin", adminRoutes);

// MEMBERSHIP ROUTES
app.use("/api/membership", membershipRoutes);

// NOTICE ROUTES
app.use("/api/notices", noticeRoutes);

// EVENT ROUTES
app.use("/api/events", eventRoutes);

// DONATION ROUTES
app.use("/api/donations", donationRoutes);

// REPORT ROUTES
app.use("/api/reports", reportRoutes);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/api/health", (req, res) => {
  res.set("Cache-Control", "no-store");

  return res.status(200).json({
    success: true,
    message: "Alumni Association API is running!",
    environment: process.env.NODE_ENV || "development",
  });
});

// ==========================================
// 404 NOT FOUND HANDLER
// ==========================================

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: "API endpoint not found.",
  });
});

// ==========================================
// GLOBAL ERROR HANDLER
// ==========================================

app.use(errorHandler);

// ==========================================
// EXPORT APP
// ==========================================

export default app;
