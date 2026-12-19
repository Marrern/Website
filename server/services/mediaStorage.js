const crypto = require('crypto');

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function parseImageDataUrl(value) {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(String(value || ''));
  if (!match) throw Object.assign(new Error('Choose a valid JPG, PNG, WEBP or GIF image.'), { status: 400 });
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
    throw Object.assign(new Error('Images must be 5 MB or smaller.'), { status: 400 });
  }
  return { buffer, contentType: match[1].toLowerCase(), extension: match[1].split('/')[1].toLowerCase() };
}

async function uploadImage(bucket, folder, dataUrl, ownerId, makePublic = false) {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error('Image storage is not configured. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  const { buffer, contentType, extension } = parseImageDataUrl(dataUrl);
  const objectPath = `${String(ownerId).replace(/[^a-zA-Z0-9_-]/g, '')}/${folder}/${crypto.randomUUID()}.${extension}`;
  const upload = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      apikey: SERVICE_ROLE_KEY,
      'Content-Type': contentType,
      'x-upsert': 'false',
    },
    body: buffer,
  });
  if (!upload.ok) {
    const detail = await upload.text();
    console.error('Supabase Storage upload failed:', upload.status, detail);
    throw new Error('Could not save image to storage.');
  }
  if (makePublic) return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;

  const signed = await fetch(`${SUPABASE_URL}/storage/v1/object/sign/${bucket}/${objectPath}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${SERVICE_ROLE_KEY}`, apikey: SERVICE_ROLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: 315360000 }),
  });
  if (!signed.ok) {
    const detail = await signed.text();
    console.error('Supabase Storage signed URL failed:', signed.status, detail);
    throw new Error('Image uploaded but could not create its private viewing link.');
  }
  const result = await signed.json();
  return `${SUPABASE_URL}/storage/v1${result.signedURL}`;
}

async function migrateImageList(images, ownerId) {
  if (!Array.isArray(images)) throw Object.assign(new Error('Images must be a list.'), { status: 400 });
  if (images.length > 5) throw Object.assign(new Error('A listing can have up to 5 photos.'), { status: 400 });
  return Promise.all(images.map((image) => {
    if (typeof image !== 'string') throw Object.assign(new Error('Invalid listing image.'), { status: 400 });
    if (!image.startsWith('data:image/')) return image;
    return uploadImage('listing-media', 'listings', image, ownerId, true);
  }));
}

module.exports = { uploadImage, migrateImageList, parseImageDataUrl };
