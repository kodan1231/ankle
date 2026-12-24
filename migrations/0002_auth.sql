-- ログイン用: 暗証番号（PBKDF2 ハッシュ）、権限、連続失敗によるロック
ALTER TABLE staff ADD COLUMN role TEXT NOT NULL DEFAULT 'staff';
ALTER TABLE staff ADD COLUMN pin_hash TEXT;
ALTER TABLE staff ADD COLUMN pin_salt TEXT;
ALTER TABLE staff ADD COLUMN failed_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE staff ADD COLUMN locked_until TEXT;

-- ログインセッション。token_hash はクッキーのトークンの SHA-256
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_sessions_staff ON sessions(staff_id);
