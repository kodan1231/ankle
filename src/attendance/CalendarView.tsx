import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type Attendance, type Shift } from "./api";
import {
  WEEKDAYS,
  formatMinutes,
  minutesBetween,
  monthOf,
  shiftMinutes,
  shiftMonth,
  timeOf,
  toDatetime,
  todayJst,
} from "./time";

type Props = {
  /** 表示できるスタッフ。スタッフ本人なら自分 1 人だけ */
  staff: { id: number; name: string }[];
  /** 管理者なら true。シフト登録と実績の修正ができる */
  canEdit: boolean;
  initialStaffId: number;
  initialMonth?: string;
};

export default function CalendarView({ staff, canEdit, initialStaffId, initialMonth }: Props) {
  const today = todayJst();
  const [staffId, setStaffId] = useState<number | null>(initialStaffId);
  const [month, setMonth] = useState(initialMonth ?? monthOf(today));
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    if (staffId === null || !staff.some((s) => s.id === staffId)) setStaffId(staff[0]?.id ?? null);
  }, [staff, staffId]);

  const load = useCallback(async () => {
    if (staffId === null) return;
    try {
      const data = await api.month(staffId, month);
      setShifts(data.shifts);
      setAttendance(data.attendance);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [staffId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  // 月のマス目（前後の空白を含む、日曜始まり）
  const cells = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const list: (string | null)[] = Array(first).fill(null);
    for (let d = 1; d <= days; d++) list.push(`${month}-${String(d).padStart(2, "0")}`);
    while (list.length % 7) list.push(null);
    return list;
  }, [month]);

  const shiftBy = (date: string) => shifts.find((s) => s.date === date);
  const recordBy = (date: string) => attendance.find((a) => a.date === date);

  const summary = useMemo(() => {
    let worked = 0;
    let days = 0;
    for (const a of attendance) {
      if (a.clock_in) days++;
      if (a.clock_in && a.clock_out) worked += minutesBetween(a.clock_in, a.clock_out);
    }
    const planned = shifts.reduce((sum, s) => sum + shiftMinutes(s.start_time, s.end_time), 0);
    return { days, worked, planned, shiftDays: shifts.length };
  }, [attendance, shifts]);

  if (staff.length === 0) {
    return <p className="muted">先に「スタッフ」タブでスタッフを登録してください。</p>;
  }

  return (
    <div className="calendar-view">
      <div className="calendar-toolbar">
        {canEdit ? (
          <select value={staffId ?? ""} onChange={(e) => setStaffId(Number(e.target.value))}>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="calendar-owner">{staff.find((s) => s.id === staffId)?.name}</span>
        )}
        <div className="month-nav">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="前の月">
            ‹
          </button>
          <span className="month-label">
            {Number(month.slice(0, 4))}年{Number(month.slice(5, 7))}月
          </span>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="次の月">
            ›
          </button>
          {month !== monthOf(today) && (
            <button type="button" onClick={() => setMonth(monthOf(today))}>
              今月
            </button>
          )}
        </div>
      </div>

      {error && <p className="warn">{error}</p>}

      <div className="calendar">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={`calendar-head wd${i}`}>
            {w}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={`empty-${i}`} className="calendar-cell empty" />;
          const s = shiftBy(date);
          const r = recordBy(date);
          return (
            <button
              key={date}
              type="button"
              className={`calendar-cell wd${i % 7}${date === today ? " today" : ""}${canEdit ? "" : " readonly"}`}
              onClick={canEdit ? () => setEditing(date) : undefined}
              tabIndex={canEdit ? 0 : -1}
            >
              <span className="cell-day">{Number(date.slice(8))}</span>
              {s && (
                <span className="cell-shift">
                  {s.start_time}
                  <span className="pc-inline">〜{s.end_time}</span>
                </span>
              )}
              {r?.clock_in && (
                <span className={r.clock_out ? "cell-actual" : "cell-actual open"}>
                  {timeOf(r.clock_in, r.date)}
                  <span className="pc-inline">〜{r.clock_out ? timeOf(r.clock_out, r.date) : ""}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="legend">
        <span className="cell-shift">シフト</span>
        <span className="cell-actual">実績</span>
        <span className="cell-actual open">出勤中</span>
      </div>

      <dl className="summary">
        <div>
          <dt>シフト</dt>
          <dd>
            {summary.shiftDays} 日 ／ {formatMinutes(summary.planned)}
          </dd>
        </div>
        <div>
          <dt>実績</dt>
          <dd>
            {summary.days} 日 ／ {formatMinutes(summary.worked)}
          </dd>
        </div>
      </dl>

      {canEdit && editing && staffId !== null && (
        <DayDialog
          key={editing}
          staffId={staffId}
          staffName={staff.find((s) => s.id === staffId)?.name ?? ""}
          date={editing}
          shift={shiftBy(editing)}
          record={recordBy(editing)}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}

type DialogProps = {
  staffId: number;
  staffName: string;
  date: string;
  shift: Shift | undefined;
  record: Attendance | undefined;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

function DayDialog({ staffId, staffName, date, shift, record, onClose, onSaved }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState(shift?.start_time ?? "09:00");
  const [end, setEnd] = useState(shift?.end_time ?? "18:00");
  const [shiftNote, setShiftNote] = useState(shift?.note ?? "");
  const [clockIn, setClockIn] = useState(record?.clock_in?.slice(11, 16) ?? "");
  const [clockOut, setClockOut] = useState(record?.clock_out?.slice(11, 16) ?? "");
  const [note, setNote] = useState(record?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await onSaved();
      ref.current?.close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveShift = () =>
    run(() => api.saveShift({ staff_id: staffId, date, start_time: start, end_time: end, note: shiftNote }));

  const deleteShift = () => run(() => api.deleteShift(staffId, date));

  const saveAttendance = () =>
    run(() => {
      const inDt = toDatetime(date, clockIn);
      const outDt = toDatetime(date, clockOut, inDt);
      return api.saveAttendance({ staff_id: staffId, date, clock_in: inDt, clock_out: outDt, note });
    });

  const deleteAttendance = () => {
    if (!window.confirm("この日の出退勤の記録を消しますか？")) return;
    void run(() => api.deleteAttendance(staffId, date));
  };

  const d = new Date(`${date}T00:00:00Z`);
  const overnight = clockIn && clockOut && clockOut <= clockIn;

  return (
    <dialog ref={ref} className="dialog day-dialog" onClose={onClose}>
      <h2>
        {staffName}　{d.getUTCMonth() + 1}月{d.getUTCDate()}日（{WEEKDAYS[d.getUTCDay()]}）
      </h2>

      <section className="day-section">
        <h3>シフト</h3>
        <div className="time-row">
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <span>〜</span>
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <input value={shiftNote} placeholder="メモ" onChange={(e) => setShiftNote(e.target.value)} />
        <div className="row-actions">
          {shift && (
            <button type="button" className="danger" onClick={deleteShift} disabled={busy}>
              シフトを消す
            </button>
          )}
          <button type="button" className="primary small" onClick={saveShift} disabled={busy || !start || !end}>
            シフトを保存
          </button>
        </div>
      </section>

      <section className="day-section">
        <h3>出退勤（実績）</h3>
        <div className="time-row">
          <label>
            出勤
            <input type="time" value={clockIn} onChange={(e) => setClockIn(e.target.value)} />
          </label>
          <label>
            退勤
            <input type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)} />
          </label>
        </div>
        {overnight && <p className="muted small">退勤は翌日として記録します。</p>}
        <input value={note} placeholder="メモ" onChange={(e) => setNote(e.target.value)} />
        <div className="row-actions">
          {record && (
            <button type="button" className="danger" onClick={deleteAttendance} disabled={busy}>
              記録を消す
            </button>
          )}
          <button
            type="button"
            className="primary small"
            onClick={saveAttendance}
            disabled={busy || (!clockIn && Boolean(clockOut))}
          >
            実績を保存
          </button>
        </div>
      </section>

      {error && <p className="warn">{error}</p>}

      <div className="dialog-actions">
        <button type="button" onClick={() => ref.current?.close()}>
          閉じる
        </button>
      </div>
    </dialog>
  );
}
