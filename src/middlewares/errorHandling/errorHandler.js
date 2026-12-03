import mongoose from 'mongoose';

export function notFoundHandler(req, res, next) {
  res.status(404).json({
    success: false,
    error: {
      code: 'Route_Not_Found',
      message: `Route Not Found - ${req.originalUrl}`,
      path: req.originalUrl,
    },
  });
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }
  let status = err.statusCode || 500;
  let code = err.code || 'Internal_Server_Error';
  let message = err.message || 'Internal Server Error';

  if (err instanceof mongoose.Error.ValidationError) {
    status = 402;
    code = 'VALIDATION_ERROR';
    message = err.message || 'Validation Failed';
  } else if (err?.code === 11000) {
    status = 409;
    code = 'DUPLICATED_RESOURCE';
    message = 'A resource with the same value already exists';
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    code = 'INVALID_ID';
    message = `Invalid ${err.path}: ${err.value}` || 'Invalid ID';
  } else if (err instanceof mongoose.Error.StrictModeError) {
    status = 400;
    code = 'UNKNOWN_FIELD';
    message = err.message || 'Request contains an unsupported field';
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body contains invalid JSON';
  } else if (err?.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large';
  } else if (err instanceof mongoose.Error.DocumentNotFoundError) {
    status = 404;
    code = 'RESOURCE_NOT_FOUND';
    message = err.message || 'Resource Not Found';
  } else if (err instanceof mongoose.Error.OverwriteModelError) {
    status = 409;
    code = 'MODEL_OVERWRITE_ERROR';
    message = err.message || 'Model Overwrite Error';
  }
  if (status === 500) {
    console.error({
      method: req.method,
      path: req.originalUrl,
      error,
    });
    res.status(status).json({
      success: false,
      error: {
        code,
        message,
        ...(error.details ? { details: error.details } : {}),
      },
    });
  }
}
