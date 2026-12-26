/*
index.js: مسؤول عن تشغيل التطبيق بعد الاتصال بقاعدة البيانات وتهيئة الصلاحيات.
*/

import "dotenv/config";

import mongoose from "mongoose";

import app from "./app.js";
import connectDatabase from "./config/connectDatabase.js";

import { performance } from "node:perf_hooks";
import initializeSystemPermissions from "./config/initializeSystemPermissions.js";

// ==========================================
// Server Configuration
// ==========================================

const PORT = Number(process.env.PORT ?? 5000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65_535) {
  throw new Error("Invalid PORT environment variable.");
}

const measureStartupStep = async (name, operation) => {
  const startTime = performance.now();

  try {
    await operation();
  } finally {
    const duration = ((performance.now() - startTime) / 1000).toFixed(2);

    console.info(`[Startup] ${name}: ${duration}s`);
  }
};

// ==========================================
// Application Bootstrap
// ==========================================

const bootstrap = async () => {
  // 1. Connect to Database.
  await measureStartupStep("Database connection", connectDatabase);

  // 2. Initialize system permissions.
  await measureStartupStep(
    "System permissions",
    initializeSystemPermissions,
  );

  // 3. Start HTTP Server only after successful initialization.
  const server = app.listen(PORT, () => {
    console.info(`Propix API running on port ${PORT}.`);
  });
}


// ==========================================
// Start Application
// ==========================================

bootstrap().catch((error) => {
  console.error("Application startup failed:", error);
  process.exitCode = 1;
});
