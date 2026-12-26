
import "dotenv/config";
import mongoose from "mongoose";
import dns from "node:dns";

dns.setServers(["1.1.1.1", "8.8.8.8"]);

try {
  await mongoose.connect(process.env.MONGODB_TEST_URI, {
    serverSelectionTimeoutMS: 15000,
  });

  console.log("MongoDB connection successful.");
  console.log("Database:", mongoose.connection.name);
} catch (error) {
  console.error("MongoDB connection failed.");
  console.error("Error name:", error.name);
  console.error("Error message:", error.message);
  console.error("Error code:", error.code);
} finally {
  await mongoose.disconnect();
}
