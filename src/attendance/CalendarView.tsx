import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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

/** メンバーごとの色（カレンダーの線とボタンに使う） */
const COLORS = ["#1f6feb", "#d1242f", "#1a7f37", "#8250df", "#bf8700", "#0e8a96", "#c2185b", "#6e7781"];
const STORE_KEY = "ankle.calendar.members";

type MonthData = { shifts: Shift[]; attendance: Attendance[] };

function initialSelection(staff: Props["staff"], canEdit: boolean, initialStaffId: number, fromSummary: boolean) {
  if (!canEdit || fromSummary) return [initialStaffId];
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (Array.isArray(saved)) {
      const ids = saved.filter((id): id is number => staff.some((s) => s.id === id));
      if (ids.length) return ids;
    }
  } catch {
    // 保存値が壊れていたら初期値に戻す
  }
  return [initialStaffId];
}

export default function CalendarView({ staff, canEdit, initialStaffId, initialMonth }: Props) {
  const today = todayJst();
  const [selected, setSelected] = useState<number[]>(() =>
    initialSelection(staff, canEdit, initialStaffId, initialMonth !== undefined),
  );
  const [month, setMonth] = useState(initialMonth ?? monthOf(today));
  const [data, setData] = useState<Record<number, MonthData>>({});
  const [error, setError] = useState("");
  // 編集中の日。staffId が null ならメンバーを選ぶダイアログを出す
  const [editing, setEditing] = useState<{ date: string; staffId: number | null } | null>(null);

  // 一覧の順に並べた、選択中のメンバー
  const members = useMemo(() => staff.filter((s) => selected.includes(s.id)), [staff, selected]);
  const multi = members.length > 1;
  const colorOf = (id: number) => COLORS[Math.max(0, staff.findIndex((s) => s.id === id)) % COLORS.length];

  const changeSelection = (ids: number[]) => {
    setSelected(ids);
    if (canEdit) localStorage.setItem(STORE_KEY, JSON.stringify(ids));
  };
  const toggle = (id: number) =>
    changeSelection(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const memberKey = members.map((m) => m.id).join(",");
  const load = useCallback(async () => {
    const ids = memberKey ? memberKey.split(",").map(Number) : [];
    try {
      const list = await Promise.all(ids.map((id) => api.month(id, month)));
      setData(Object.fromEntries(ids.map((id, i) => [id, { shifts: list[i].shifts, attendance: list[i].attendance }])));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [memberKey, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const shiftOf = (id: number, date: string) => data[id]?.shifts.find((s) => s.date === date);
  const recordOf = (id: number, date: string) => data[id]?.attendance.find((a) => a.date === date);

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

  // メンバーごとの月の集計
  const summaries = useMemo(
    () =>
      members.map((m) => {
        const { shifts = [], attendance = [] } = data[m.id] ?? {};
        let worked = 0;
        let days = 0;
        for (const a of attendance) {
          if (a.clock_in) days++;
          if (a.clock_in && a.clock_out) worked += minutesBetween(a.clock_in, a.clock_out);
        }
        const planned = shifts.reduce((sum, s) => sum + shiftMinutes(s.start_time, s.end_time), 0);
        return { id: m.id, name: m.name, days, worked, planned, shiftDays: shifts.length };
      }),
    [members, data],
  );

  if (staff.length === 0) {
    return <p className="muted">先に「スタッフ」タブでスタッフを登録してください。</p>;
  }

  const openDay = (date: string) => {
    if (members.length === 0) return;
    setEditing({ date, staffId: multi ? null : members[0].id });
  };

  return (
    <div className="calendar-view">
      {canEdit && (
        <div className="member-chips">
          {staff.map((s) => (
            <button
              key={s.id}
              type="button"
              className="chip"
              aria-pressed={selected.includes(s.id)}
              style={{ "--c": colorOf(s.id) } as CSSProperties}
              onClick={() => toggle(s.id)}
            >
              <i className="dot" />
              {s.name}
            </button>
          ))}
          <span className="chip-actions">
            <button type="button" onClick={() => changeSelection(staff.map((s) => s.id))}>
              全員
            </button>
            <button type="button" onClick={() => changeSelection([])}>
              解除
            </button>
          </span>
        </div>
      )}
      <div className="calendar-toolbar">
        {!canEdit && <span className="calendar-owner">{staff[0]?.name}</span>}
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
      {members.length === 0 && <p className="muted">上のボタンで表示するメンバーを選んでください。</p>}

      <div className={`calendar${multi ? " multi" : ""}`}>
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={`calendar-head wd${i}`}>
            {w}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={`empty-${i}`} className="calendar-cell empty" />;
          return (
            <button
              key={date}
              type="button"
              className={`calendar-cell wd${i % 7}${date === today ? " today" : ""}${canEdit ? "" : " readonly"}`}
              onClick={canEdit ? () => openDay(date) : undefined}
              tabIndex={canEdit ? 0 : -1}
            >
              <span className="cell-day">{Number(date.slice(8))}</span>
              {multi
                ? members.map((m) => (
                    <MemberEntry
                      key={m.id}
                      name={m.name}
                      color={colorOf(m.id)}
                      shift={shiftOf(m.id, date)}
                      record={recordOf(m.id, date)}
                    />
                  ))
                : members[0] && <SingleEntry shift={shiftOf(members[0].id, date)} record={recordOf(members[0].id, date)} />}
            </button>
          );
        })}
      </div>

      <div className="legend">
        <span className="cell-shift">シフト</span>
        <span className="cell-actual">実績</span>
        <span className="cell-actual open">出勤中</span>
        {multi && <span className="muted small">左の色の線がメンバー。実績がある日は実績を表示</span>}
      </div>

      {multi ? (
        <div className="table-wrap">
          <table className="summary-table static">
            <thead>
              <tr>
                <th>名前</th>
                <th>シフト</th>
                <th>実績</th>
              </tr>
            </thead>
            <tbody>
              {summaries.map((s) => (
                <tr key={s.id}>
                  <td>
                    <i className="dot" style={{ "--c": colorOf(s.id) } as CSSProperties} />
                    {s.name}
                  </td>
                  <td className="num">
                    <DaysAndTime days={s.shiftDays} minutes={s.planned} />
                  </td>
                  <td className="num strong">
                    <DaysAndTime days={s.days} minutes={s.worked} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>合計</th>
                <td className="num">
                  <DaysAndTime
                    days={summaries.reduce((n, s) => n + s.shiftDays, 0)}
                    minutes={summaries.reduce((n, s) => n + s.planned, 0)}
                  />
                </td>
                <td className="num">
                  <DaysAndTime
                    days={summaries.reduce((n, s) => n + s.days, 0)}
                    minutes={summaries.reduce((n, s) => n + s.worked, 0)}
                  />
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        summaries[0] && (
          <dl className="summary">
            <div>
              <dt>シフト</dt>
              <dd>
                {summaries[0].shiftDays} 日 ／ {formatMinutes(summaries[0].planned)}
              </dd>
            </div>
            <div>
              <dt>実績</dt>
              <dd>
                {summaries[0].days} 日 ／ {formatMinutes(summaries[0].worked)}
              </dd>
            </div>
          </dl>
        )
      )}

      {canEdit && editing && editing.staffId === null && (
        <MemberPicker
          date={editing.date}
          members={members.map((m) => ({
            ...m,
            color: colorOf(m.id),
            shift: shiftOf(m.id, editing.date),
            record: recordOf(m.id, editing.date),
          }))}
          onPick={(id) => setEditing({ date: editing.date, staffId: id })}
          onClose={() => setEditing((e) => (e && e.staffId === null ? null : e))}
        />
      )}

      {canEdit && editing && editing.staffId !== null && (
        <DayDialog
          key={`${editing.date}-${editing.staffId}`}
          staffId={editing.staffId}
          staffName={staff.find((s) => s.id === editing.staffId)?.name ?? ""}
          date={editing.date}
          shift={shiftOf(editing.staffId, editing.date)}
          record={recordOf(editing.staffId, editing.date)}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}

/** 「6 日 ／ 45時間」。スマホでは日数と時間を 2 行に分ける */
function DaysAndTime({ days, minutes }: { days: number; minutes: number }) {
  return (
    <>
      <span className="nowrap">{days} 日</span>
      <span className="pc-inline"> ／ </span>
      <span className="nowrap block-sp">{formatMinutes(minutes)}</span>
    </>
  );
}

/** 1 人表示のときのマスの中身（これまでどおり） */
function SingleEntry({ shift, record }: { shift?: Shift; record?: Attendance }) {
  return (
    <>
      {shift && (
        <span className="cell-shift">
          {shift.start_time}
          <span className="pc-inline">〜{shift.end_time}</span>
        </span>
      )}
      {record?.clock_in && (
        <span className={record.clock_out ? "cell-actual" : "cell-actual open"}>
          {timeOf(record.clock_in, record.date)}
          <span className="pc-inline">〜{record.clock_out ? timeOf(record.clock_out, record.date) : ""}</span>
        </span>
      )}
    </>
  );
}

/** 複数人表示のときの 1 人分。実績があれば実績、なければシフトを出す */
function MemberEntry({ name, color, shift, record }: { name: string; color: string; shift?: Shift; record?: Attendance }) {
  const style = { "--c": color } as CSSProperties;
  if (record?.clock_in) {
    return (
      <span className={`cell-member ${record.clock_out ? "cell-actual" : "cell-actual open"}`} style={style}>
        <MemberName name={name} />
        {timeOf(record.clock_in, record.date)}
        <span className="pc-inline">〜{record.clock_out ? timeOf(record.clock_out, record.date) : ""}</span>
      </span>
    );
  }
  if (shift) {
    return (
      <span className="cell-member cell-shift" style={style}>
        <MemberName name={name} />
        {shift.start_time}
        <span className="pc-inline">〜{shift.end_time}</span>
      </span>
    );
  }
  return null;
}

/** PC は名前を全部、スマホは先頭 2 文字だけ */
function MemberName({ name }: { name: string }) {
  return (
    <b className="member-name">
      <span className="pc-inline">{name}</span>
      <span className="mobile-inline">{name.slice(0, 2)}</span>
    </b>
  );
}

type PickerProps = {
  date: string;
  members: { id: number; name: string; color: string; shift?: Shift; record?: Attendance }[];
  onPick: (id: number) => void;
  onClose: () => void;
};

/** 複数人表示でマスを押したとき、誰の予定を直すかを選ぶ */
function MemberPicker({ date, members, onPick, onClose }: PickerProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const d = new Date(`${date}T00:00:00Z`);

  return (
    <dialog ref={ref} className="dialog" onClose={onClose}>
      <h2>
        {d.getUTCMonth() + 1}月{d.getUTCDate()}日（{WEEKDAYS[d.getUTCDay()]}）
      </h2>
      <p className="muted small">直すメンバーを選んでください。</p>
      <ul className="picker-list">
        {members.map((m) => (
          <li key={m.id}>
            <button type="button" onClick={() => onPick(m.id)}>
              <i className="dot" style={{ "--c": m.color } as CSSProperties} />
              <span className="picker-name">{m.name}</span>
              <span className="picker-info">
                {m.shift ? `シフト ${m.shift.start_time}〜${m.shift.end_time}` : "シフトなし"}
                {m.record?.clock_in &&
                  ` ／ 実績 ${timeOf(m.record.clock_in, m.record.date)}〜${
                    m.record.clock_out ? timeOf(m.record.clock_out, m.record.date) : ""
                  }`}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button type="button" onClick={() => ref.current?.close()}>
          閉じる
        </button>
      </div>
    </dialog>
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
