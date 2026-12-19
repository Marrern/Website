const db = require('../config/database');
const { uploadImage } = require('./mediaStorage');

function parseJson(value, fallback) {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || 'null');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

async function migrateLegacyMedia() {
  if (!db.isPostgres || !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.log('[media-migration] skipped: Supabase Storage is not configured for PostgreSQL');
    return { listings: 0, attachments: 0, failures: 0 };
  }

  const totals = { listings: 0, attachments: 0, failures: 0 };
  const listings = await db.prepare("SELECT id, seller_id, images FROM listings WHERE images LIKE '%data:image/%'").all();

  for (const listing of listings) {
    try {
      const images = parseJson(listing.images, []);
      let changed = false;
      const migrated = [];
      for (let index = 0; index < images.length; index += 1) {
        const image = images[index];
        if (typeof image === 'string' && image.startsWith('data:image/')) {
          migrated.push(await uploadImage('listing-media', 'listings', image, listing.seller_id, true));
          changed = true;
        } else {
          migrated.push(image);
        }
      }
      if (changed) {
        await db.prepare('UPDATE listings SET images = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .run(JSON.stringify(migrated), listing.id);
        totals.listings += 1;
      }
    } catch (error) {
      totals.failures += 1;
      console.error('[media-migration] listing migration failed', { listingId: listing.id, message: error.message });
    }
  }

  const messages = await db.prepare("SELECT id, sender_id, attachment_url FROM messages WHERE attachment_url LIKE 'data:image/%'").all();
  for (const message of messages) {
    try {
      const url = await uploadImage('message-media', 'attachments', message.attachment_url, message.sender_id, false);
      await db.prepare('UPDATE messages SET attachment_url = ? WHERE id = ? AND attachment_url = ?')
        .run(url, message.id, message.attachment_url);
      totals.attachments += 1;
    } catch (error) {
      totals.failures += 1;
      console.error('[media-migration] message attachment migration failed', { messageId: message.id, message: error.message });
    }
  }

  console.log('[media-migration] completed', totals);
  return totals;
}

module.exports = migrateLegacyMedia;
