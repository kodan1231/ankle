-- スマホからの新規登録。approved = 0 は管理者の承認待ち（ログインできない）
ALTER TABLE staff ADD COLUMN approved INTEGER NOT NULL DEFAULT 1;
