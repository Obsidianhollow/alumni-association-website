
import "dotenv/config";

import http from "node:http";
import mongoose from "mongoose";

import app from "./app.js";
import connectDB from "./config/db.js";
import { seedOriginalEvents } from "./modules/events/event.controller.js";

// ==========================================
// SERVER CONFIGURATION
// ==========================================

const PORT = Number(process.env.PORT || 5000);

const HOST = process.env.HOST || "0.0.0.0";

// Validate PORT
if (
  !Number.isInteger(PORT) ||
  PORT < 1 ||
  PORT > 65535
) {
  console.error("Invalid PORT configuration.");
  process.exit(1);
}

// ==========================================
// CREATE HTTP SERVER
// ==========================================

const server = http.createServer(app);

// ==========================================
// START SERVER
// ==========================================

const startServer = async () => {
  try {
    // Connect to MongoDB first
    await connectDB();
    await seedOriginalEvents();

    // Start Express server
    await new Promise((resolve, reject) => {
      server.once("error", reject);

      server.listen(PORT, HOST, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });

    console.log("-----------------------------------");
    console.log("Alumni Association Backend Started");
    console.log("-----------------------------------");
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`Database: ${mongoose.connection.name}`);
    console.log("Status: Running");
    console.log("-----------------------------------");

  } catch (error) {
    console.error("Server startup failed:", error.message);

    await mongoose.disconnect().catch(() => {});

    process.exit(1);
  }
};

// ==========================================
// GRACEFUL SERVER SHUTDOWN
// ==========================================

let isShuttingDown = false;

const shutdownServer = async (signal) => {
  if (isShuttingDown) return;

  isShuttingDown = true;

  console.log(`\n${signal} received. Shutting down server...`);

  server.close(async (error) => {
    if (error) {
      console.error("Server shutdown error:", error.message);
      process.exitCode = 1;
    }

    try {
      await mongoose.disconnect();
      console.log("MongoDB disconnected successfully.");
    } catch (dbError) {
      console.error("MongoDB shutdown error:", dbError.message);
      process.exitCode = 1;
    }

    console.log("Server shutdown completed.");
    process.exit();
  });
};

// Handle shutdown signals
process.on("SIGINT", () => {
  shutdownServer("SIGINT");
});

process.on("SIGTERM", () => {
  shutdownServer("SIGTERM");
});

// ==========================================
// HANDLE UNEXPECTED ERRORS
// ==========================================

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Promise Rejection:", reason);

  shutdownServer("UNHANDLED_REJECTION");
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);

  process.exit(1);
});

// ==========================================
// INITIALIZE APPLICATION
// ==========================================

startServer();
