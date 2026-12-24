export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
export const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
export const MONTH_RE = /^\d{4}-\d{2}$/;
export const PIN_RE = /^\d{4,8}$/;

/** 日本時間の現在時刻を "YYYY-MM-DDTHH:MM" で返す */
export function nowJst(): string {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function check(cond: unknown, message: string): asserts cond {
  if (!cond) throw new HttpError(400, message);
}

export function staffId(value: unknown): number {
  const n = Number(value);
  check(Number.isInteger(n) && n > 0, "staff_id が不正です");
  return n;
}

export function date(value: unknown): string {
  check(typeof value === "string" && DATE_RE.test(value), "日付が不正です");
  return value;
}

export function optionalDatetime(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  check(typeof value === "string" && DATETIME_RE.test(value), "日時が不正です");
  return value;
}

export function text(value: unknown, max = 200): string {
  if (value === undefined || value === null) return "";
  check(typeof value === "string" && value.length <= max, "文字列が長すぎます");
  return value.trim();
}

export function pin(value: unknown): string {
  check(typeof value === "string" && PIN_RE.test(value), "暗証番号は 4〜8 桁の数字です");
  return value;
}

export async function body(request: Request): Promise<Record<string, unknown>> {
  // クッキー認証のため、JSON 以外（フォーム送信など）は受け付けない（CSRF 対策）
  check(request.headers.get("Content-Type")?.startsWith("application/json"), "JSON で送信してください");
  try {
    const data = await request.json();
    check(data && typeof data === "object", "JSON が不正です");
    return data as Record<string, unknown>;
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "JSON が不正です");
  }
}
