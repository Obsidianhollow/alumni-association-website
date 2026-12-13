
import "dotenv/config";
import mongoose from "mongoose";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

import Admin from "../src/models/Admin.js";

const rl = readline.createInterface({ input, output });

const createSuperAdmin = async () => {
  let databaseConnected = false;

  try {
    // ======================================
    // ENVIRONMENT VALIDATION
    // ======================================

    const mongoURI = process.env.MONGODB_URI;
    const password = process.env.SUPER_ADMIN_PASSWORD;

    if (!mongoURI) {
      throw new Error("MONGODB_URI is missing from the environment.");
    }

    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    ) {
      throw new Error(
        "Super Admin password must contain 12–128 characters."
      );
    }

    // ======================================
    // COLLECT ADMIN DETAILS
    // ======================================

    const fullName = (await rl.question("Enter Super Admin name: ")).trim();

    const email = (
      await rl.question("Enter Super Admin email: ")
    ).trim().toLowerCase();

    if (!fullName || fullName.length > 100) {
      throw new Error("Name must contain 1–100 characters.");
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      throw new Error("Please enter a valid email address.");
    }

    // ======================================
    // CONNECT TO DATABASE
    // ======================================

    await mongoose.connect(mongoURI);
    databaseConnected = true;

    console.log("\nDatabase connected successfully.");

    // ======================================
    // CHECK EXISTING SUPER ADMIN
    // ======================================

    const existingSuperAdmin = await Admin.findOne({
      role: "super_admin",
    }).select("_id");

    if (existingSuperAdmin) {
      throw new Error(
        "A Super Admin already exists. Bootstrap operation cancelled."
      );
    }

    // ======================================
    // CHECK EXISTING EMAIL
    // ======================================

    const existingAdmin = await Admin.findOne({
      email,
    }).select("_id");

    if (existingAdmin) {
      throw new Error(
        "This email is already registered to an admin account."
      );
    }

    // ======================================
    // CREATE SUPER ADMIN
    // ======================================

    const superAdmin = await Admin.create({
      fullName,
      email,
      password,
      role: "super_admin",
      accountStatus: "active",
      accessSource: "system",
      permissions: {},
      approvedBy: null,
      approvedAt: new Date(),
    });

    // ======================================
    // SUCCESS MESSAGE
    // ======================================

    console.log("\n-----------------------------------");
    console.log("SUPER ADMIN CREATED SUCCESSFULLY");
    console.log("-----------------------------------");
    console.log("Name:", superAdmin.fullName);
    console.log("Email:", superAdmin.email);
    console.log("Role:", superAdmin.role);
    console.log("Status:", superAdmin.accountStatus);
    console.log("-----------------------------------");

  } catch (error) {
    console.error("\nSuper Admin setup failed:", error.message);
    process.exitCode = 1;

  } finally {
    rl.close();

    if (databaseConnected) {
      try {
        await mongoose.disconnect();
        console.log("\nDatabase connection closed.");
      } catch (error) {
        console.error("Database disconnect failed:", error.message);
        process.exitCode = 1;
      }
    }
  }
};

createSuperAdmin();
