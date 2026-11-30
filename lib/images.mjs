// Stores uploaded recipe images in UPLOAD_DIR under random names.
// No image processing on the server (that would need native code); the browser shrinks
// photos before upload. Here we only check the bytes really are a JPEG, PNG or WebP.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_NAME_RE = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
export const CONTENT_TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export function uploadDir() {
  if (!process.env.UPLOAD_DIR && process.env.NODE_ENV === 'production') {
    throw new Error('UPLOAD_DIR is not set. Check /home/fam/fam/.env (see .env.example).');
  }
  return path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || './data/uploads');
}

export function sniffImageType(buf) {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// Returns the stored filename. Throws with a Norwegian message on bad input.
export function saveImage(buf, dir = uploadDir()) {
  if (!buf?.length) throw new Error('Bildet er tomt.');
  if (buf.length > MAX_IMAGE_BYTES) throw new Error('Bildet er for stort (maks 10 MB).');
  const ext = sniffImageType(buf);
  if (!ext) throw new Error('Bildet må være JPEG, PNG eller WebP.');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${crypto.randomBytes(16).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, name), buf, { flag: 'wx', mode: 0o640 });
  return name;
}

// Resolves a stored filename to a path, or null if the name is not one we could have made.
export function imagePath(name, dir = uploadDir()) {
  if (!IMAGE_NAME_RE.test(String(name))) return null;
  return path.join(dir, name);
}

export function deleteImage(name, dir = uploadDir()) {
  const p = imagePath(name, dir);
  if (p) fs.rmSync(p, { force: true });
}
