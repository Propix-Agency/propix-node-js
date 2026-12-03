import { Router } from 'express';
import { asyncHandler } from "../../../middlewares/errorHandling/asyncHandler.js";
import {
  healthCheck,
  searchEntities,
  getEntity,
  getEntityChildren,
  createEntity,
  patchEntity,
  createAddressRecord,
  getAddress,
  patchAddress,
  getNearbyAddresses,
} from '../controllers/geographic.controller.js';

const router = Router();

router.get('/health', asyncHandler(healthCheck));

// Geographic entities: keep the fixed /search route before /:id.
router.get('/entities/search', asyncHandler(searchEntities));
router.get('/entities/:id/children', asyncHandler(getEntityChildren));
router.get('/entities/:id', asyncHandler(getEntity));
router.post('/entities', asyncHandler(createEntity));
router.patch('/entities/:id', asyncHandler(patchEntity));

// Addresses.
router.get('/addresses/nearby', asyncHandler(getNearbyAddresses));
router.post('/addresses', asyncHandler(createAddressRecord));
router.get('/addresses/:id', asyncHandler(getAddress));
router.patch('/addresses/:id', asyncHandler(patchAddress));

export default router;
