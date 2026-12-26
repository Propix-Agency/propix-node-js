export class AppError extends Error {
  constructor(status, message, code = 'REQUEST_ERROR', details) {
    super(message);
    this.statusCode = status;
    this.code = code;
    this.details = details;
  }
}
export const NotFound = (message = 'Resource Not Found') => {
  return new AppError(404, message, 'NOT_FOUND');
};
