const multer = require('multer');
const { MAX_ATTACHMENT_BYTES, MAX_AVATAR_BYTES } = require('../constants');

const single = (field, fileSize) =>
  multer({ storage: multer.memoryStorage(), limits: { fileSize, files: 1, fields: 10, fieldSize: 32 * 1024 } }).single(field);

module.exports = {
  avatarUpload: single('image', MAX_AVATAR_BYTES),
  attachmentUpload: single('file', MAX_ATTACHMENT_BYTES),
};
