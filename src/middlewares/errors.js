const multer = require('multer');

function normalise(error) {
  if (error instanceof multer.MulterError) {
    return { status: 413, code: 'upload_error', message: error.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : 'Invalid upload' };
  }
  if (error.status && error.status < 500) return { status: error.status, code: error.code || 'bad_request', message: error.message };
  if (error.name === 'CastError') return { status: 400, code: 'bad_request', message: 'Invalid identifier' };
  console.error(error);
  return { status: 500, code: 'internal_error', message: 'Something went wrong' };
}

/** Form posts redirect with a message; everything else gets JSON. */
function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const { status, code, message } = normalise(error);
  const formPage = { '/sign_in': '/login', '/signup': '/registration' }[req.path];
  if (formPage && req.session) {
    req.session.success = message;
    return res.redirect(formPage);
  }
  if (req.path === '/save-chat') return res.status(status).json({ success: false, msg: message });
  res.status(status).json({ error: { code, message } });
}

module.exports = { errorHandler };
