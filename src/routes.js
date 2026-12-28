
import { Router } from "express";

const router = Router();

// ==========================================
// Health Check
// ==========================================

router.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "Propix API is running and responding successfully",
  });
});

export default router;
