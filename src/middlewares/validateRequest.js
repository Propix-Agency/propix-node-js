import { validationResult } from 'express-validator';

export function validateRequest(req, res, next) {
  const result = validationResult(req);

  if (!result.isEmpty()) {
    return res.status(422).json({
      success: false,
      errors: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: result.array().map((path, msg, location) => ({
          field: path,
          message: msg,
          location,
        })),
      },
    });
  }
  next();
}
