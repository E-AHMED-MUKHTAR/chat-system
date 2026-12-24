class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    Object.assign(this, { status, code });
  }
}

const badRequest = (message, code = 'bad_request') => new AppError(400, code, message);
const unauthorized = (message = 'Please sign in') => new AppError(401, 'unauthorized', message);
const forbidden = (message = 'Not allowed', code = 'forbidden') => new AppError(403, code, message);
const notFound = (message = 'Not found') => new AppError(404, 'not_found', message);
const conflict = (message) => new AppError(409, 'conflict', message);
const tooMany = (message) => new AppError(429, 'rate_limited', message);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict, tooMany };
