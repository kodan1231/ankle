/** "YYYY-MM-DDTHH:MM" から "HH:MM" を取り出す。出勤日と違う日なら「翌」を付ける */
export function timeOf(datetime: string | null, baseDate: string): string {
  if (!datetime) return "";
  const t = datetime.slice(11, 16);
  return datetime.slice(0, 10) === baseDate ? t : `翌${t}`;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 時刻入力（"HH:MM"）を出勤日基準の日時にする。退勤が出勤より前なら翌日扱い */
export function toDatetime(date: string, time: string, after?: string | null): string | null {
  if (!time) return null;
  const dt = `${date}T${time}`;
  if (after && dt <= after) return `${addDays(date, 1)}T${time}`;
  return dt;
}

/** 2 つの日時の差を分で返す */
export function minutesBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}:00Z`) - Date.parse(`${from}:00Z`)) / 60000);
}

export function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}時間${m}分` : `${h}時間`;
}

/** シフトの時間（分）。終了が開始より前なら日またぎ */
export function shiftMinutes(start: string, end: string): number {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff <= 0) diff += 24 * 60;
  return diff;
}

export const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function shiftMonth(month: string, diff: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + diff, 1));
  return d.toISOString().slice(0, 7);
}

/** 日本時間の今日 "YYYY-MM-DD" */
export function todayJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
