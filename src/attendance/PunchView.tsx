import { useCallback, useEffect, useState } from "react";
import { api, type Attendance, type Today, type User } from "./api";
import { timeOf } from "./time";

type Status = {
  id: number;
  name: string;
  approved?: number;
  record: Attendance | undefined;
  shift: Today["shifts"][number] | undefined;
  working: boolean;
  done: boolean;
};

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function statusOf(data: Today, s: { id: number; name: string; approved?: number }): Status {
  // 出勤中の記録（前日からの日またぎを含む）を優先し、なければ今日の記録
  const open = data.attendance.find((a) => a.staff_id === s.id && a.clock_in && !a.clock_out);
  const todays = data.attendance.find((a) => a.staff_id === s.id && a.date === data.today);
  const record = open ?? todays;
  return {
    ...s,
    record,
    shift: data.shifts.find((x) => x.staff_id === s.id),
    working: Boolean(open),
    done: Boolean(!open && record?.clock_in && record?.clock_out),
  };
}

function detail(s: Status): string {
  const parts = [s.shift ? `シフト ${s.shift.start_time}〜${s.shift.end_time}` : "シフトなし"];
  const r = s.record;
  if (r?.clock_in) {
    parts.push(`出勤 ${timeOf(r.clock_in, r.date)}${r.clock_out ? ` ／ 退勤 ${timeOf(r.clock_out, r.date)}` : ""}`);
  }
  return parts.join(" ・ ");
}

export default function PunchView({ user }: { user: User }) {
  const [data, setData] = useState<Today | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState("");
  const now = useClock();

  const load = useCallback(async () => {
    try {
      setData(await api.today());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    // 日付の切り替わりや他端末での打刻を拾うため、定期的に読み直す
    const id = window.setInterval(load, 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  const punch = async (type: "in" | "out") => {
    setBusy(true);
    try {
      const rec = await api.punch(type);
      const t = type === "in" ? rec.clock_in : rec.clock_out;
      setFlash(`${type === "in" ? "出勤" : "退勤"}しました ${t?.slice(11, 16) ?? ""}`);
      window.setTimeout(() => setFlash(""), 4000);
      await load();
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const me = data ? statusOf(data, { id: user.id, name: user.name }) : null;
  const others = data && user.role === "admin" ? data.staff.filter((s) => s.id !== user.id).map((s) => statusOf(data, s)) : [];

  return (
    <div className="punch">
      <div className="clock">
        <div className="clock-date">
          {now.toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" })}
        </div>
        <div className="clock-time">
          {now.toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
        </div>
      </div>

      {flash && <div className="flash">{flash}</div>}
      {error && <p className="warn">{error}</p>}

      {me && (
        <div className={me.working ? "punch-me working" : "punch-me"}>
          <div className="punch-state">{me.working ? "出勤中" : me.done ? "退勤済み" : "未出勤"}</div>
          <div className="punch-detail">{detail(me)}</div>
          {me.working ? (
            <button type="button" className="punch-big out" disabled={busy} onClick={() => punch("out")}>
              退勤
            </button>
          ) : me.done ? (
            <p className="muted small">今日の打刻は終わりました。修正は管理者に依頼してください。</p>
          ) : (
            <button type="button" className="punch-big in" disabled={busy} onClick={() => punch("in")}>
              出勤
            </button>
          )}
        </div>
      )}

      {others.length > 0 && (
        <section className="others">
          <h3>みんなの今日の状況</h3>
          <ul className="punch-list">
            {others.map((s) => (
              <li key={s.id} className={s.working ? "punch-row working" : "punch-row"}>
                <div className="punch-info">
                  <div className="punch-name">
                    {s.name}
                    {s.approved === 0 && <span className="tentative">仮登録</span>}
                  </div>
                  <div className="punch-detail">{detail(s)}</div>
                </div>
                <span className={`state-badge${s.working ? " working" : s.done ? " done" : ""}`}>
                  {s.working ? "出勤中" : s.done ? "退勤済み" : "未出勤"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
