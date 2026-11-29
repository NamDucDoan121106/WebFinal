import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import multer from 'multer';
import { AppError } from '../middleware/error.middleware.js';

// A separate uploader: do not change Member A's avatar middleware.
const types = {
  'image/jpeg': ['image', 'jpg'], 'image/png': ['image', 'png'],
  'image/webp': ['image', 'webp'], 'video/mp4': ['video', 'mp4'],
  'video/webm': ['video', 'webm'], 'application/pdf': ['raw', 'pdf'],
  'text/plain': ['raw', 'txt'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['raw', 'docx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['raw', 'xlsx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['raw', 'pptx'],
};
const maxBytes = 10 * 1024 * 1024;
export const uploadAttachments = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 5, fields: 0, parts: 6 },
  fileFilter(req, file, cb) {
    if (!Object.hasOwn(types, file.mimetype)) return cb(new AppError('Unsupported attachment type.', 400));
    cb(null, true);
  },
}).array('files', 5);

function configure() {
  try {
    const url = new URL(process.env.CLOUDINARY_URL || '');
    if (url.protocol !== 'cloudinary:' || !url.username || !url.password || !url.hostname) throw new Error();
    cloudinary.config({ cloud_name: url.hostname, api_key: decodeURIComponent(url.username), api_secret: decodeURIComponent(url.password), secure: true });
    return url.hostname;
  } catch { throw new AppError('Cloudinary is not configured on this server.', 503); }
}

// MIME from browser is not sufficient: check basic file signatures too.
function validate(file) {
  const b = file.buffer;
  const starts = hex => b.subarray(0, hex.length / 2).toString('hex') === hex;
  const ascii = (start, end) => b.subarray(start, end).toString('ascii');
  const [kind, ext] = types[file.mimetype];
  const valid = {
    jpg: () => starts('ffd8ff'), png: () => starts('89504e470d0a1a0a'),
    webp: () => ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP',
    mp4: () => ascii(4, 8) === 'ftyp', webm: () => starts('1a45dfa3'),
    pdf: () => ascii(0, 5) === '%PDF-',
    txt: () => { try { new TextDecoder('utf-8', { fatal: true }).decode(b); return !b.includes(0); } catch { return false; } },
    docx: () => starts('504b0304'), xlsx: () => starts('504b0304'), pptx: () => starts('504b0304'),
  }[ext]();
  const suffix = file.originalname.split('.').pop()?.toLowerCase();
  if (!b.length || !valid || !(suffix === ext || (ext === 'jpg' && suffix === 'jpeg'))) {
    throw new AppError('File content or extension does not match an allowed type.', 400);
  }
  return { kind, ext };
}

export async function uploadNoteFile(file) {
  const { kind, ext } = validate(file);
  const cloud = configure();
  const publicId = `note_attachment_${randomUUID()}${kind === 'raw' ? '.' + ext : ''}`;
  const result = await new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream({ public_id: publicId, resource_type: kind,
      type: 'authenticated', overwrite: false, timeout: 60000 }, (error, result) => {
      if (error || !result) {
        const cfg = cloudinary.config();
        let message = String(error?.message || 'No upload result');
        for (const value of [cfg.api_key, cfg.api_secret]) {
          if (value) message = message.replaceAll(String(value), '[REDACTED]');
        }
        console.error('[CLOUDINARY ERROR]', { status: error?.http_code, message });
        reject(new AppError('Attachment upload failed.', 502));
      } else resolve(result);
    }).end(file.buffer);
  });
  // Use the returned identity, not a possibly signed delivery URL.
  let storageUrl;
  try {
    if (result.resource_type !== kind || result.type !== 'authenticated' ||
        typeof result.public_id !== 'string' || result.public_id.split('/').at(-1) !== publicId) {
      throw new Error('Unexpected upload identity');
    }
    const format = kind === 'raw' ? '' : '.' + String(result.format || ext);
    if (kind !== 'raw' && !/^\.[a-zA-Z0-9]+$/.test(format)) throw new Error('Invalid format');
    const path = result.public_id.split('/').map(encodeURIComponent).join('/');
    storageUrl = `https://res.cloudinary.com/${encodeURIComponent(cloud)}/${kind}/authenticated/${path}${format}`;
    // Verify the reference before returning it to the database layer.
    locator(storageUrl);
  } catch {
    // The upload succeeded, but its metadata could not be safely stored.
    if (result.type === 'authenticated' && result.resource_type === kind &&
        typeof result.public_id === 'string' && result.public_id.split('/').at(-1) === publicId) {
      try { await cloudinary.uploader.destroy(result.public_id, { resource_type: kind, type: 'authenticated' }); }
      catch { console.error('Note attachment metadata cleanup failed.'); }
    }
    throw new AppError('Unexpected Cloudinary attachment metadata.', 502);
  }
  return { file_url: storageUrl,
    file_name: file.originalname.replace(/[\\/\x00-\x1f\x7f]/g, '_').slice(0, 255),
    mime_type: file.mimetype, size: file.size };
}

// Store canonical authenticated URL in the existing column, never a signed link.
function locator(url) {
  const cloud = configure();
  let u;
  try { u = new URL(url); } catch { throw new AppError('Invalid attachment storage reference.', 500); }
  const unsupported = () => new AppError('Unsupported attachment storage reference.', 500);
  if (u.protocol !== 'https:' || u.host !== 'res.cloudinary.com' || u.username || u.password) throw unsupported();
  let parts;
  try { parts = u.pathname.slice(1).split('/').map(decodeURIComponent); }
  catch { throw unsupported(); }
  const [cloudName, resource_type, delivery, ...rest] = parts;
  if (cloudName !== cloud || !['image', 'video', 'raw'].includes(resource_type) || delivery !== 'authenticated') throw unsupported();
  // Cloudinary may return a signature segment and/or a version segment.
  if (/^s--[A-Za-z0-9_-]+--$/.test(rest[0] || '')) rest.shift();
  if (/^v\d+$/.test(rest[0] || '')) rest.shift();
  const filename = rest.pop() || '';
  const m = filename.match(/^(note_attachment_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([a-zA-Z0-9]+)$/i);
  if (!m || rest.some(p => !p || p === '.' || p === '..' || /[\\/\x00-\x1f\x7f]/.test(p))) throw unsupported();
  const publicId = [...rest, resource_type === 'raw' ? filename : m[1]].join('/');
  return { resource_type, publicId, format: resource_type === 'raw' ? undefined : m[2] };
}
export function attachmentForClient(row) {
  const { publicId, format, resource_type } = locator(row.file_url);
  const options = { resource_type, type: 'authenticated', expires_at: Math.floor(Date.now() / 1000) + 600 };
  return { ...row, file_url: cloudinary.utils.private_download_url(publicId, format, { ...options, attachment: false }),
    download_url: cloudinary.utils.private_download_url(publicId, format, { ...options, attachment: true }) };
}
export async function deleteNoteFile(row) {
  const { publicId, resource_type } = locator(row.file_url);
  let result;
  try { result = await cloudinary.uploader.destroy(publicId, { resource_type, type: 'authenticated', invalidate: true }); }
  catch { throw new AppError('Attachment removal failed; please retry.', 502); }
  if (!['ok', 'not found'].includes(result?.result)) throw new AppError('Attachment removal failed; please retry.', 502);
}
