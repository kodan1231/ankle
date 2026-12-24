export type Role = "staff" | "admin";
/** approved = 0 は仮登録（打刻はできる。管理者の承認で正式なスタッフになる） */
export type User = { id: number; name: string; role: Role; approved: number };
export type Staff = {
  id: number;
  name: string;
  active: number;
  approved: number;
  sort_order: number;
  role: Role;
  has_pin: number;
};
export type Shift = { staff_id: number; date: string; start_time: string; end_time: string; note: string };
export type Attendance = {
  staff_id: number;
  date: string;
  clock_in: string | null;
  clock_out: string | null;
  note: string;
};
export type Today = {
  now: string;
  today: string;
  staff: { id: number; name: string; approved: number }[];
  attendance: Attendance[];
  shifts: Shift[];
};

export type SummaryRow = {
  id: number;
  name: string;
  approved: number;
  active: number;
  work_days: number;
  work_minutes: number;
  missing_out: number;
  shift_days: number;
  shift_minutes: number;
};

/** 401（ログイン切れ）を画面側で拾ってログイン画面に戻すためのフック */
let onUnauthorized: () => void = () => undefined;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401 && !path.startsWith("/api/auth/")) onUnauthorized();
  if (!res.ok) throw new Error(data.error ?? `通信に失敗しました（${res.status}）`);
  return data as T;
}

export const api = {
  me: () => request<{ user: User | null; needsSetup: boolean }>("GET", "/api/auth/me"),
  loginStaff: () => request<{ id: number; name: string; approved: number }[]>("GET", "/api/auth/staff"),
  login: (staff_id: number, pin: string) =>
    request<{ user: User }>("POST", "/api/auth/login", { staff_id, pin }),
  logout: () => request<{ ok: true }>("POST", "/api/auth/logout"),
  setup: (name: string, pin: string) => request<{ user: User }>("POST", "/api/auth/setup", { name, pin }),
  register: (name: string, pin: string) => request<{ user: User }>("POST", "/api/auth/register", { name, pin }),
  changePin: (current: string, next: string) =>
    request<{ ok: true }>("PUT", "/api/auth/pin", { current, next }),

  staff: (all = false) => request<Staff[]>("GET", `/api/staff${all ? "?all=1" : ""}`),
  addStaff: (name: string, pin: string, role: Role) =>
    request<Staff>("POST", "/api/staff", { name, pin, role }),
  updateStaff: (
    id: number,
    patch: { name?: string; active?: boolean; role?: Role; pin?: string; approved?: true },
  ) => request<Staff>("PATCH", `/api/staff/${id}`, patch),
  rejectStaff: (id: number) => request<{ ok: true }>("DELETE", `/api/staff/${id}`),

  today: () => request<Today>("GET", "/api/today"),
  punch: (type: "in" | "out") => request<Attendance>("POST", "/api/punch", { type }),
  month: (staff_id: number, month: string) =>
    request<{ shifts: Shift[]; attendance: Attendance[] }>(
      "GET",
      `/api/month?staff_id=${staff_id}&month=${month}`,
    ),
  summary: (month: string) => request<{ month: string; rows: SummaryRow[] }>("GET", `/api/summary?month=${month}`),
  saveShift: (s: Shift) => request<Shift>("PUT", "/api/shifts", s),
  deleteShift: (staff_id: number, date: string) =>
    request<{ ok: true }>("DELETE", `/api/shifts?staff_id=${staff_id}&date=${date}`),
  saveAttendance: (a: Attendance) => request<Attendance>("PUT", "/api/attendance", a),
  deleteAttendance: (staff_id: number, date: string) =>
    request<{ ok: true }>("DELETE", `/api/attendance?staff_id=${staff_id}&date=${date}`),
};
