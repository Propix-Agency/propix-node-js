
import { validationResult } from "express-validator";

export function validateRequest(req, res, next) {
  const result = validationResult(req);

  if (!result.isEmpty()) {
    return res.status(422).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: result.array().map((error) => ({
          field: error.path,
          message: error.msg,
          location: error.location,
        })),
      },
    });
  }

  return next();
}
