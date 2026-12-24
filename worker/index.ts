import {
  type User,
  currentUser,
  endAllSessions,
  endSession,
  hashPin,
  needsSetup,
  requireAdmin,
  requireUser,
  startSession,
  verifyPin,
} from "./auth";
import {
  HttpError,
  MONTH_RE,
  TIME_RE,
  addDays,
  body,
  check,
  date,
  nowJst,
  optionalDatetime,
  pin,
  staffId,
  text,
} from "./http";

interface Env {
  DB: D1Database;
}

type Staff = {
  id: number;
  name: string;
  active: number;
  approved: number;
  sort_order: number;
  role: string;
  has_pin: number;
};

const MAX_PENDING = 20;
type Shift = { staff_id: number; date: string; start_time: string; end_time: string; note: string };
type Attendance = {
  staff_id: number;
  date: string;
  clock_in: string | null;
  clock_out: string | null;
  note: string;
};

const STAFF_COLUMNS = "id, name, active, approved, sort_order, role, (pin_hash IS NOT NULL) AS has_pin";

/** 出勤中（退勤していない）の記録。日をまたぐ勤務のため前日分まで探す */
async function openRecord(db: D1Database, id: number, today: string) {
  return db
    .prepare(
      `SELECT * FROM attendance
       WHERE staff_id = ? AND date >= ? AND clock_in IS NOT NULL AND clock_out IS NULL
       ORDER BY date DESC LIMIT 1`,
    )
    .bind(id, addDays(today, -1))
    .first<Attendance>();
}

/** スタッフは自分の分だけ、管理者は全員の分を見られる */
function canView(user: User, targetId: number): void {
  if (user.role !== "admin" && user.id !== targetId) {
    throw new HttpError(403, "自分以外の記録は見られません");
  }
}

async function adminCount(db: D1Database, excludeId: number): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM staff WHERE role = 'admin' AND active = 1 AND approved = 1 AND id != ?")
    .bind(excludeId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

function json(data: unknown, init?: ResponseInit & { cookie?: string }): Response {
  const res = Response.json(data, init);
  if (init?.cookie) res.headers.append("Set-Cookie", init.cookie);
  return res;
}

async function handle(request: Request, env: Env, url: URL): Promise<Response> {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;
  const q = url.searchParams;

  if (path === "/api/health") {
    return json({ ok: true, now: nowJst() });
  }

  // ======== ログイン ========
  if (path === "/api/auth/me" && method === "GET") {
    const user = await currentUser(db, request);
    return json({ user, needsSetup: user ? false : await needsSetup(db) });
  }

  // ログイン画面の名前一覧（暗証番号が設定済みの人だけ）
  if (path === "/api/auth/staff" && method === "GET") {
    // 仮登録の人も含める（打刻できるため）。並びは正式なスタッフが先
    const { results } = await db
      .prepare(
        `SELECT id, name, approved FROM staff WHERE active = 1 AND pin_hash IS NOT NULL
         ORDER BY approved DESC, sort_order, id`,
      )
      .all<{ id: number; name: string; approved: number }>();
    return json(results);
  }

  if (path === "/api/auth/login" && method === "POST") {
    const b = await body(request);
    const user = await verifyPin(db, staffId(b.staff_id), pin(b.pin));
    return json({ user }, { cookie: await startSession(db, user.id) });
  }

  if (path === "/api/auth/logout" && method === "POST") {
    return json({ ok: true }, { cookie: await endSession(db, request) });
  }

  // 最初の管理者を作る。管理者が 1 人もいないときだけ使える
  if (path === "/api/auth/setup" && method === "POST") {
    if (!(await needsSetup(db))) throw new HttpError(409, "初期設定はすでに終わっています");
    const b = await body(request);
    const name = text(b.name, 50);
    check(name, "名前を入力してください");
    const hashed = await hashPin(pin(b.pin));
    const row = await db
      .prepare(
        `INSERT INTO staff (name, role, pin_hash, pin_salt, sort_order)
         VALUES (?, 'admin', ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM staff))
         RETURNING id, name, role, approved`,
      )
      .bind(name, hashed.pin_hash, hashed.pin_salt)
      .first<User>();
    return json({ user: row }, { status: 201, cookie: await startSession(db, row!.id) });
  }

  // スマホからの新規登録（仮登録）。そのままログインして打刻できる。管理者の承認で正式なスタッフになる
  if (path === "/api/auth/register" && method === "POST") {
    if (await needsSetup(db)) throw new HttpError(409, "先に管理者の初期設定が必要です");
    const b = await body(request);
    const name = text(b.name, 50);
    check(name, "名前を入力してください");
    const hashed = await hashPin(pin(b.pin));
    const dup = await db
      .prepare("SELECT id FROM staff WHERE name = ? AND active = 1")
      .bind(name)
      .first();
    if (dup) throw new HttpError(409, "同じ名前がすでに登録されています。管理者に確認してください");
    const pending = await db
      .prepare("SELECT COUNT(*) AS n FROM staff WHERE approved = 0 AND active = 1")
      .first<{ n: number }>();
    if ((pending?.n ?? 0) >= MAX_PENDING) {
      throw new HttpError(429, "仮登録の人数が上限に達しています。管理者に連絡してください");
    }
    const row = await db
      .prepare(
        `INSERT INTO staff (name, role, approved, pin_hash, pin_salt, sort_order)
         VALUES (?, 'staff', 0, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM staff))
         RETURNING id, name, role, approved`,
      )
      .bind(name, hashed.pin_hash, hashed.pin_salt)
      .first<User>();
    return json({ user: row }, { status: 201, cookie: await startSession(db, row!.id) });
  }

  // 自分の暗証番号を変える
  if (path === "/api/auth/pin" && method === "PUT") {
    const user = await requireUser(db, request);
    const b = await body(request);
    await verifyPin(db, user.id, pin(b.current));
    const hashed = await hashPin(pin(b.next));
    await db
      .prepare("UPDATE staff SET pin_hash = ?, pin_salt = ? WHERE id = ?")
      .bind(hashed.pin_hash, hashed.pin_salt, user.id)
      .run();
    return json({ ok: true });
  }

  // ここから先の勤怠 API はログインが必要
  const user = await requireUser(db, request);

  // ======== スタッフ管理（管理者） ========
  if (path === "/api/staff" && method === "GET") {
    requireAdmin(user);
    const all = q.get("all") === "1";
    const { results } = await db
      .prepare(`SELECT ${STAFF_COLUMNS} FROM staff ${all ? "" : "WHERE active = 1"} ORDER BY sort_order, id`)
      .all<Staff>();
    return json(results);
  }

  if (path === "/api/staff" && method === "POST") {
    requireAdmin(user);
    const b = await body(request);
    const name = text(b.name, 50);
    check(name, "名前を入力してください");
    const role = b.role === "admin" ? "admin" : "staff";
    const hashed = await hashPin(pin(b.pin));
    const row = await db
      .prepare(
        `INSERT INTO staff (name, role, pin_hash, pin_salt, sort_order)
         VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM staff))
         RETURNING ${STAFF_COLUMNS}`,
      )
      .bind(name, role, hashed.pin_hash, hashed.pin_salt)
      .first<Staff>();
    return json(row, { status: 201 });
  }

  const staffMatch = path.match(/^\/api\/staff\/(\d+)$/);
  if (staffMatch && method === "PATCH") {
    requireAdmin(user);
    const id = staffId(staffMatch[1]);
    const b = await body(request);
    const current = await db.prepare(`SELECT ${STAFF_COLUMNS} FROM staff WHERE id = ?`).bind(id).first<Staff>();
    if (!current) throw new HttpError(404, "スタッフが見つかりません");

    const name = b.name === undefined ? current.name : text(b.name, 50);
    check(name, "名前を入力してください");
    const active = b.active === undefined ? current.active : b.active ? 1 : 0;
    const role = b.role === undefined ? current.role : b.role === "admin" ? "admin" : "staff";
    // 承認は取り消せない（承認待ちに戻す操作はない）
    const approved = b.approved === true ? 1 : current.approved;

    // 管理者がいなくなる変更は受け付けない
    const losesAdmin = current.role === "admin" && current.active && (role !== "admin" || !active);
    if (losesAdmin && (await adminCount(db, id)) === 0) {
      throw new HttpError(409, "管理者が 1 人もいなくなるため変更できません");
    }

    const statements = [
      db
        .prepare("UPDATE staff SET name = ?, active = ?, role = ?, approved = ? WHERE id = ?")
        .bind(name, active, role, approved, id),
    ];
    if (b.pin !== undefined) {
      const hashed = await hashPin(pin(b.pin));
      statements.push(
        db
          .prepare("UPDATE staff SET pin_hash = ?, pin_salt = ?, failed_count = 0, locked_until = NULL WHERE id = ?")
          .bind(hashed.pin_hash, hashed.pin_salt, id),
      );
    }
    await db.batch(statements);
    // 無効化・暗証番号の再設定をしたら、その人のログインを切る
    if (!active || b.pin !== undefined) await endAllSessions(db, id);
    const row = await db.prepare(`SELECT ${STAFF_COLUMNS} FROM staff WHERE id = ?`).bind(id).first<Staff>();
    return json(row);
  }

  // 仮登録を却下する。その人の打刻記録・シフトもまとめて消す
  if (staffMatch && method === "DELETE") {
    requireAdmin(user);
    const id = staffId(staffMatch[1]);
    const current = await db.prepare("SELECT approved FROM staff WHERE id = ?").bind(id).first<{ approved: number }>();
    if (!current) throw new HttpError(404, "スタッフが見つかりません");
    if (current.approved) throw new HttpError(409, "承認済みのスタッフは削除できません。無効にしてください");
    await db.batch([
      db.prepare("DELETE FROM sessions WHERE staff_id = ?").bind(id),
      db.prepare("DELETE FROM attendance WHERE staff_id = ?").bind(id),
      db.prepare("DELETE FROM shifts WHERE staff_id = ?").bind(id),
      db.prepare("DELETE FROM staff WHERE id = ? AND approved = 0").bind(id),
    ]);
    return json({ ok: true });
  }

  // ======== 今日の状況（打刻画面用） ========
  if (path === "/api/today" && method === "GET") {
    const now = nowJst();
    const today = now.slice(0, 10);
    const isAdmin = user.role === "admin";
    // スタッフは自分だけ、管理者は全員
    const filter = isAdmin ? "" : "AND staff_id = ?";
    const bindSelf = <T extends D1PreparedStatement>(s: T, ...args: unknown[]) =>
      isAdmin ? s.bind(...args) : s.bind(...args, user.id);
    const [staff, attendance, shifts] = await db.batch([
      isAdmin
        ? db.prepare("SELECT id, name, approved FROM staff WHERE active = 1 ORDER BY approved DESC, sort_order, id")
        : db.prepare("SELECT id, name, approved FROM staff WHERE id = ?").bind(user.id),
      bindSelf(
        db.prepare(
          `SELECT * FROM attendance
           WHERE (date = ? OR (date = ? AND clock_out IS NULL AND clock_in IS NOT NULL)) ${filter}`,
        ),
        today,
        addDays(today, -1),
      ),
      bindSelf(db.prepare(`SELECT * FROM shifts WHERE date = ? ${filter}`), today),
    ]);
    return json({
      now,
      today,
      staff: staff.results,
      attendance: attendance.results,
      shifts: shifts.results,
    });
  }

  // ======== 打刻（本人の分だけ） ========
  if (path === "/api/punch" && method === "POST") {
    const b = await body(request);
    const type = b.type;
    check(type === "in" || type === "out", "type は in か out です");
    const id = user.id;
    const now = nowJst();
    const today = now.slice(0, 10);

    if (type === "in") {
      const open = await openRecord(db, id, today);
      if (open) throw new HttpError(409, "すでに出勤中です。先に退勤してください");
      const todays = await db
        .prepare("SELECT * FROM attendance WHERE staff_id = ? AND date = ?")
        .bind(id, today)
        .first<Attendance>();
      if (todays?.clock_in) {
        throw new HttpError(409, "今日はすでに出勤・退勤済みです。修正は管理者に依頼してください");
      }
      const row = await db
        .prepare(
          `INSERT INTO attendance (staff_id, date, clock_in) VALUES (?, ?, ?)
           ON CONFLICT (staff_id, date) DO UPDATE SET clock_in = excluded.clock_in, updated_at = datetime('now')
           RETURNING *`,
        )
        .bind(id, today, now)
        .first<Attendance>();
      return json(row);
    }

    const open = await openRecord(db, id, today);
    if (!open) throw new HttpError(409, "出勤の記録がありません");
    const row = await db
      .prepare(
        `UPDATE attendance SET clock_out = ?, updated_at = datetime('now')
         WHERE staff_id = ? AND date = ? RETURNING *`,
      )
      .bind(now, id, open.date)
      .first<Attendance>();
    return json(row);
  }

  // ======== 月ごとのシフトと実績 ========
  if (path === "/api/month" && method === "GET") {
    const id = staffId(q.get("staff_id"));
    canView(user, id);
    const month = q.get("month") ?? "";
    check(MONTH_RE.test(month), "month は YYYY-MM です");
    const from = `${month}-01`;
    const to = `${month}-31`;
    const [shifts, attendance] = await db.batch([
      db.prepare("SELECT * FROM shifts WHERE staff_id = ? AND date BETWEEN ? AND ? ORDER BY date").bind(id, from, to),
      db.prepare("SELECT * FROM attendance WHERE staff_id = ? AND date BETWEEN ? AND ? ORDER BY date").bind(id, from, to),
    ]);
    return json({ shifts: shifts.results as Shift[], attendance: attendance.results as Attendance[] });
  }

  // ======== 月の集計（管理者）: スタッフごとの出勤日数・作業時間・シフト時間 ========
  if (path === "/api/summary" && method === "GET") {
    requireAdmin(user);
    const month = q.get("month") ?? "";
    check(MONTH_RE.test(month), "month は YYYY-MM です");
    const from = `${month}-01`;
    const to = `${month}-31`;
    const [staff, attendance, shifts] = await db.batch([
      db.prepare(
        `SELECT id, name, approved, active FROM staff
         WHERE active = 1 OR id IN (SELECT staff_id FROM attendance WHERE date BETWEEN ?1 AND ?2)
         ORDER BY approved DESC, sort_order, id`,
      ).bind(from, to),
      db.prepare("SELECT staff_id, clock_in, clock_out FROM attendance WHERE date BETWEEN ? AND ?").bind(from, to),
      db.prepare("SELECT staff_id, start_time, end_time FROM shifts WHERE date BETWEEN ? AND ?").bind(from, to),
    ]);

    const minutes = (a: string, b: string) => Math.round((Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 60000);
    const shiftMin = (s: string, e: string) => {
      const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
      const d = toMin(e) - toMin(s);
      return d <= 0 ? d + 24 * 60 : d;
    };

    type Row = { id: number; name: string; approved: number; active: number };
    const rows = (staff.results as Row[]).map((s) => {
      const recs = (attendance.results as { staff_id: number; clock_in: string | null; clock_out: string | null }[]).filter(
        (a) => a.staff_id === s.id && a.clock_in,
      );
      const done = recs.filter((a) => a.clock_out);
      const sh = (shifts.results as { staff_id: number; start_time: string; end_time: string }[]).filter(
        (x) => x.staff_id === s.id,
      );
      return {
        ...s,
        work_days: recs.length,
        work_minutes: done.reduce((sum, a) => sum + minutes(a.clock_in!, a.clock_out!), 0),
        // 退勤の打刻がない日（出勤中を含む）。作業時間には入れない
        missing_out: recs.length - done.length,
        shift_days: sh.length,
        shift_minutes: sh.reduce((sum, x) => sum + shiftMin(x.start_time, x.end_time), 0),
      };
    });
    return json({ month, rows });
  }

  // ======== シフトの登録・削除（管理者） ========
  if (path === "/api/shifts" && method === "PUT") {
    requireAdmin(user);
    const b = await body(request);
    const id = staffId(b.staff_id);
    const d = date(b.date);
    check(typeof b.start_time === "string" && TIME_RE.test(b.start_time), "開始時刻が不正です");
    check(typeof b.end_time === "string" && TIME_RE.test(b.end_time), "終了時刻が不正です");
    const row = await db
      .prepare(
        `INSERT INTO shifts (staff_id, date, start_time, end_time, note) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (staff_id, date) DO UPDATE SET
           start_time = excluded.start_time, end_time = excluded.end_time,
           note = excluded.note, updated_at = datetime('now')
         RETURNING *`,
      )
      .bind(id, d, b.start_time, b.end_time, text(b.note))
      .first<Shift>();
    return json(row);
  }

  if (path === "/api/shifts" && method === "DELETE") {
    requireAdmin(user);
    const id = staffId(q.get("staff_id"));
    const d = date(q.get("date"));
    await db.prepare("DELETE FROM shifts WHERE staff_id = ? AND date = ?").bind(id, d).run();
    return json({ ok: true });
  }

  // ======== 実績の手修正・削除（管理者） ========
  if (path === "/api/attendance" && method === "PUT") {
    requireAdmin(user);
    const b = await body(request);
    const id = staffId(b.staff_id);
    const d = date(b.date);
    const clockIn = optionalDatetime(b.clock_in);
    const clockOut = optionalDatetime(b.clock_out);
    check(!clockOut || clockIn, "退勤だけを入れることはできません");
    check(!clockIn || !clockOut || clockIn < clockOut, "退勤は出勤より後にしてください");
    const row = await db
      .prepare(
        `INSERT INTO attendance (staff_id, date, clock_in, clock_out, note) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (staff_id, date) DO UPDATE SET
           clock_in = excluded.clock_in, clock_out = excluded.clock_out,
           note = excluded.note, updated_at = datetime('now')
         RETURNING *`,
      )
      .bind(id, d, clockIn, clockOut, text(b.note))
      .first<Attendance>();
    return json(row);
  }

  if (path === "/api/attendance" && method === "DELETE") {
    requireAdmin(user);
    const id = staffId(q.get("staff_id"));
    const d = date(q.get("date"));
    await db.prepare("DELETE FROM attendance WHERE staff_id = ? AND date = ?").bind(id, d).run();
    return json({ ok: true });
  }

  throw new HttpError(404, "Not Found");
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    try {
      return await handle(request, env, url);
    } catch (e) {
      if (e instanceof HttpError) {
        return Response.json({ error: e.message }, { status: e.status });
      }
      console.error(e);
      return Response.json({ error: "サーバーでエラーが発生しました" }, { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
