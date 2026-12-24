const fs = require('fs/promises');
const path = require('path');
const { randomName } = require('../../utils/crypto');
const { badRequest } = require('../../exceptions/AppError');

const startsWith = (buffer, bytes, offset = 0) => bytes.every((b, i) => buffer[offset + i] === b);
const ascii = (text) => [...Buffer.from(text)];

/** The type comes from the file's content; the client's filename and MIME type are not trusted. */
function detectType(buffer, originalName = '') {
  const ext = path.extname(originalName).toLowerCase();
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return { ext: '.jpg', mime: 'image/jpeg', image: true };
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47])) return { ext: '.png', mime: 'image/png', image: true };
  if (startsWith(buffer, ascii('GIF8'))) return { ext: '.gif', mime: 'image/gif', image: true };
  if (startsWith(buffer, ascii('RIFF')) && startsWith(buffer, ascii('WEBP'), 8)) return { ext: '.webp', mime: 'image/webp', image: true };
  if (startsWith(buffer, ascii('%PDF-'))) return { ext: '.pdf', mime: 'application/pdf' };
  if (startsWith(buffer, ascii('ftyp'), 4)) return { ext: '.mp4', mime: 'video/mp4' };
  if (startsWith(buffer, ascii('ID3'))) return { ext: '.mp3', mime: 'audio/mpeg' };
  if (startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]) && ['.zip', '.docx', '.xlsx', '.pptx'].includes(ext)) {
    return { ext, mime: 'application/octet-stream' };
  }
  if (['.txt', '.csv', '.md'].includes(ext) && !buffer.includes(0)) return { ext, mime: 'text/plain' };
  return null;
}

function createFileStorage({ uploadsDir, storageDir }) {
  const attachmentsDir = path.join(storageDir, 'attachments');

  async function write(dir, file, type) {
    const key = randomName() + type.ext;
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, key), file.buffer, { flag: 'wx' });
    return key;
  }

  return {
    /** Profile photos live in the public uploads folder, as before. */
    async saveAvatar(file) {
      const type = detectType(file.buffer, file.originalname);
      if (!type?.image) throw badRequest('Profile photo must be a JPEG, PNG, GIF or WebP image');
      return write(uploadsDir, file, type);
    },
    /** Attachments are private and only served through an authorised route. */
    async saveAttachment(file) {
      const type = detectType(file.buffer, file.originalname);
      if (!type) throw badRequest('This file type is not supported');
      const key = await write(attachmentsDir, file, type);
      const name = Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\x00-\x1f/\\]/g, '_').slice(-120);
      return { key, name, mime: type.mime, size: file.size };
    },
    attachmentPath: (key) => path.join(attachmentsDir, path.basename(key)),
    removeAttachment: (key) => fs.rm(path.join(attachmentsDir, path.basename(key)), { force: true }),
  };
}

module.exports = { createFileStorage, detectType };
