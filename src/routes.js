import { Router } from 'express';
import geographicRoutes from './modules/geographic/routes/geographic.routes.js';

const router = Router();

router.use("/api/geographic", geographicRoutes);

// ==========================================
// Health Check
// ==========================================

router.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'Propix API is running and responding successfully',
  });
});

// ==========================================
// 404 - Not Found
// ==========================================

router.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'page not found',
    path: req.originalUrl,
  });
});

export default router
