import { useCallback, useEffect, useState } from "react";
import { api, type SummaryRow } from "./api";
import { formatMinutes, monthOf, shiftMonth, todayJst } from "./time";

type Props = { onOpenCalendar: (staffId: number, month: string) => void };

/** 作業時間を「時間」の小数でも出す（給与計算向け。例: 7時間30分 → 7.50） */
function hours(min: number): string {
  return (min / 60).toFixed(2);
}

function downloadCsv(month: string, rows: SummaryRow[]) {
  const header = ["名前", "出勤日数", "作業時間(時:分)", "作業時間(時間)", "退勤漏れ", "シフト日数", "シフト時間(時間)"];
  const lines = rows.map((r) => [
    r.approved ? r.name : `${r.name}（仮登録）`,
    r.work_days,
    `${Math.floor(r.work_minutes / 60)}:${String(r.work_minutes % 60).padStart(2, "0")}`,
    hours(r.work_minutes),
    r.missing_out,
    r.shift_days,
    hours(r.shift_minutes),
  ]);
  const csv = [header, ...lines]
    .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
  // Excel で文字化けしないよう BOM を付ける
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `勤怠集計_${month}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function SummaryView({ onOpenCalendar }: Props) {
  const today = todayJst();
  const [month, setMonth] = useState(monthOf(today));
  const [rows, setRows] = useState<SummaryRow[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setRows((await api.summary(month)).rows);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load]);

  const total = (rows ?? []).reduce(
    (t, r) => ({
      work_days: t.work_days + r.work_days,
      work_minutes: t.work_minutes + r.work_minutes,
      missing_out: t.missing_out + r.missing_out,
      shift_minutes: t.shift_minutes + r.shift_minutes,
    }),
    { work_days: 0, work_minutes: 0, missing_out: 0, shift_minutes: 0 },
  );

  return (
    <div className="summary-view">
      <div className="calendar-toolbar">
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
        <button type="button" onClick={() => rows && downloadCsv(month, rows)} disabled={!rows?.length}>
          CSV ダウンロード
        </button>
      </div>

      {error && <p className="warn">{error}</p>}

      {rows && (
        <div className="table-wrap">
          <table className="summary-table">
            <thead>
              <tr>
                <th>名前</th>
                <th>出勤日数</th>
                <th>作業時間</th>
                <th className="pc-cell">シフト時間</th>
                <th>退勤漏れ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => onOpenCalendar(r.id, month)} title="カレンダーを開く">
                  <td>
                    {r.name}
                    {!r.approved && <span className="tentative">仮登録</span>}
                    {!r.active && <span className="badge">無効</span>}
                  </td>
                  <td className="num">{r.work_days} 日</td>
                  <td className="num strong">{formatMinutes(r.work_minutes)}</td>
                  <td className="num pc-cell">{r.shift_days ? formatMinutes(r.shift_minutes) : "—"}</td>
                  <td className={r.missing_out ? "num warn-cell" : "num"}>{r.missing_out ? `${r.missing_out} 件` : "—"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>合計</th>
                <td className="num">{total.work_days} 日</td>
                <td className="num strong">{formatMinutes(total.work_minutes)}</td>
                <td className="num pc-cell">{formatMinutes(total.shift_minutes)}</td>
                <td className="num">{total.missing_out ? `${total.missing_out} 件` : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="muted small">
        作業時間は出勤から退勤までの時間です（休憩は差し引いていません）。退勤の打刻がない日は作業時間に含めず「退勤漏れ」に数えます。行を押すとその人のカレンダーを開きます。
      </p>
    </div>
  );
}
