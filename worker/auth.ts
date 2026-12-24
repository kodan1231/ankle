import { HttpError } from "./http";

export type Role = "staff" | "admin";
/** approved = 0 は仮登録（打刻はできる。管理者の承認で正式なスタッフになる） */
export type User = { id: number; name: string; role: Role; approved: number };

const COOKIE = "ankle_session";
const SESSION_DAYS = 30;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const PBKDF2_ITERATIONS = 100_000;

function toHex(buf: ArrayBuffer | Uint8Array): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

async function sha256(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function pbkdf2(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return toHex(bits);
}

/** 暗証番号をハッシュ化する。返り値をそのまま staff.pin_hash / pin_salt に保存する */
export async function hashPin(pin: string): Promise<{ pin_hash: string; pin_salt: string }> {
  const pin_salt = randomHex(16);
  return { pin_hash: await pbkdf2(pin, pin_salt), pin_salt };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function readCookie(request: Request): string | null {
  const header = request.headers.get("Cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return null;
}

function cookieHeader(value: string, maxAge: number): string {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

/** クッキーからログイン中のスタッフを取り出す。いなければ null */
export async function currentUser(db: D1Database, request: Request): Promise<User | null> {
  const token = readCookie(request);
  if (!token) return null;
  const row = await db
    .prepare(
      `SELECT s.id, s.name, s.role, s.approved FROM sessions x JOIN staff s ON s.id = x.staff_id
       WHERE x.token_hash = ? AND x.expires_at > ? AND s.active = 1`,
    )
    .bind(await sha256(token), new Date().toISOString())
    .first<User>();
  return row ?? null;
}

export async function requireUser(db: D1Database, request: Request): Promise<User> {
  const user = await currentUser(db, request);
  if (!user) throw new HttpError(401, "ログインしてください");
  return user;
}

export function requireAdmin(user: User): void {
  if (user.role !== "admin") throw new HttpError(403, "管理者だけが操作できます");
}

/** セッションを作り、Set-Cookie ヘッダーの値を返す */
export async function startSession(db: D1Database, staffId: number): Promise<string> {
  const token = randomHex(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(new Date().toISOString()),
    db
      .prepare("INSERT INTO sessions (token_hash, staff_id, expires_at) VALUES (?, ?, ?)")
      .bind(await sha256(token), staffId, expires),
  ]);
  return cookieHeader(token, SESSION_DAYS * 24 * 60 * 60);
}

export async function endSession(db: D1Database, request: Request): Promise<string> {
  const token = readCookie(request);
  if (token) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return cookieHeader("", 0);
}

export async function endAllSessions(db: D1Database, staffId: number): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE staff_id = ?").bind(staffId).run();
}

type PinRow = {
  id: number;
  name: string;
  role: Role;
  active: number;
  approved: number;
  pin_hash: string | null;
  pin_salt: string | null;
  failed_count: number;
  locked_until: string | null;
};

/** 暗証番号を確かめる。連続で間違えるとしばらくロックする */
export async function verifyPin(db: D1Database, staffId: number, pin: string): Promise<User> {
  const row = await db
    .prepare(
      "SELECT id, name, role, active, approved, pin_hash, pin_salt, failed_count, locked_until FROM staff WHERE id = ?",
    )
    .bind(staffId)
    .first<PinRow>();
  if (!row || !row.active || !row.pin_hash || !row.pin_salt) {
    throw new HttpError(401, "名前か暗証番号が違います");
  }
  const now = new Date();
  if (row.locked_until && row.locked_until > now.toISOString()) {
    const min = Math.ceil((Date.parse(row.locked_until) - now.getTime()) / 60000);
    throw new HttpError(429, `暗証番号を続けて間違えたため、あと ${min} 分ログインできません`);
  }

  const ok = timingSafeEqual(await pbkdf2(pin, row.pin_salt), row.pin_hash);
  if (!ok) {
    const failed = row.failed_count + 1;
    if (failed >= MAX_FAILED) {
      const until = new Date(now.getTime() + LOCK_MINUTES * 60 * 1000).toISOString();
      await db
        .prepare("UPDATE staff SET failed_count = 0, locked_until = ? WHERE id = ?")
        .bind(until, row.id)
        .run();
      throw new HttpError(429, `暗証番号を ${MAX_FAILED} 回間違えたため、${LOCK_MINUTES} 分ログインできません`);
    }
    await db.prepare("UPDATE staff SET failed_count = ? WHERE id = ?").bind(failed, row.id).run();
    throw new HttpError(401, `名前か暗証番号が違います（あと ${MAX_FAILED - failed} 回）`);
  }

  if (row.failed_count || row.locked_until) {
    await db.prepare("UPDATE staff SET failed_count = 0, locked_until = NULL WHERE id = ?").bind(row.id).run();
  }
  return { id: row.id, name: row.name, role: row.role, approved: row.approved };
}

/** 有効な管理者（暗証番号あり）がいなければ、初期設定が必要 */
export async function needsSetup(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM staff WHERE role = 'admin' AND active = 1 AND approved = 1 AND pin_hash IS NOT NULL",
    )
    .first<{ n: number }>();
  return !row?.n;
}
