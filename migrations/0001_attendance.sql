-- スタッフ
CREATE TABLE staff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- シフト（予定）。1 人 1 日 1 件。時刻は "HH:MM"（日本時間）。end が start より前なら翌日扱い
CREATE TABLE shifts (
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (staff_id, date)
);

-- 出退勤の実績。1 人 1 日 1 件（date は出勤した日）。
-- clock_in / clock_out は日本時間の "YYYY-MM-DDTHH:MM"。日をまたぐ退勤は翌日の日付になる
CREATE TABLE attendance (
  staff_id INTEGER NOT NULL REFERENCES staff(id),
  date TEXT NOT NULL,
  clock_in TEXT,
  clock_out TEXT,
  note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (staff_id, date)
);

CREATE INDEX idx_attendance_date ON attendance(date);
CREATE INDEX idx_shifts_date ON shifts(date);
