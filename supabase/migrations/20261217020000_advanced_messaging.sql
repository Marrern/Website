-- Advanced marketplace messaging: persistent image attachments, online presence and typing state.
ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS attachment_url TEXT;

CREATE TABLE IF NOT EXISTS message_presence (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS message_typing (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_message_typing_expiry
  ON message_typing(expires_at);

-- These ephemeral states are only accessed through the authenticated Express API.
ALTER TABLE message_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_typing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON message_presence FROM anon, authenticated;
REVOKE ALL ON message_typing FROM anon, authenticated;
GRANT ALL ON message_presence TO service_role;
GRANT ALL ON message_typing TO service_role;
