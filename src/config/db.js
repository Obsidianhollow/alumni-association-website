
import mongoose from "mongoose";

// ==========================================
// MONGODB DATABASE CONNECTION
// ==========================================

const connectDB = async () => {
  const mongoURI = process.env.MONGODB_URI;

  // Check MongoDB configuration
  if (!mongoURI) {
    throw new Error("MONGODB_URI is missing in .env");
  }

  try {
    // Connect to MongoDB Atlas
    await mongoose.connect(mongoURI, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 10,
      minPoolSize: 2,
    });

    console.log("-----------------------------------");
    console.log("MongoDB Connected Successfully!");
    console.log(`Database: ${mongoose.connection.name}`);
    console.log(`Host: ${mongoose.connection.host}`);
    console.log("-----------------------------------");

    return mongoose.connection;
  } catch (error) {
    console.error("MongoDB Connection Failed:", error.message);

    // Let server.js handle startup failure
    throw error;
  }
};

export default connectDB;
