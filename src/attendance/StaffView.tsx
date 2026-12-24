import { useState } from "react";
import { api, type Role, type Staff, type User } from "./api";

type Props = { user: User; staff: Staff[]; onChanged: () => Promise<void> };

function askPin(message: string): string | null {
  const v = window.prompt(message);
  if (v === null) return null;
  if (!/^\d{4,8}$/.test(v)) {
    window.alert("暗証番号は 4〜8 桁の数字です");
    return null;
  }
  return v;
}

export default function StaffView({ user, staff, onChanged }: Props) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const add = () =>
    run(async () => {
      await api.addStaff(name.trim(), pin, role);
      setName("");
      setPin("");
      setRole("staff");
    });

  const rename = (s: Staff) => {
    const next = window.prompt("新しい名前", s.name);
    if (next === null || next.trim() === "" || next === s.name) return;
    void run(() => api.updateStaff(s.id, { name: next }));
  };

  const resetPin = (s: Staff) => {
    const next = askPin(`${s.name} さんの新しい暗証番号（4〜8 桁の数字）`);
    if (next) void run(() => api.updateStaff(s.id, { pin: next }));
  };

  const toggleRole = (s: Staff) => {
    const next: Role = s.role === "admin" ? "staff" : "admin";
    const label = next === "admin" ? "管理者にしますか" : "管理者から外しますか";
    if (!window.confirm(`${s.name} さんを${label}？`)) return;
    void run(() => api.updateStaff(s.id, { role: next }));
  };

  const toggleActive = (s: Staff) => {
    if (s.active && !window.confirm(`${s.name} さんを無効にしますか？（記録は残ります）`)) return;
    void run(() => api.updateStaff(s.id, { active: !s.active }));
  };

  return (
    <div className="staff-view">
      <form
        className="staff-add panel"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <h3>スタッフを追加</h3>
        <div className="staff-add-row">
          <input value={name} placeholder="名前" onChange={(e) => setName(e.target.value)} />
          <input
            value={pin}
            placeholder="暗証番号（4〜8 桁）"
            inputMode="numeric"
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          />
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="staff">スタッフ</option>
            <option value="admin">管理者</option>
          </select>
          <button type="submit" className="primary small" disabled={busy || !name.trim() || pin.length < 4}>
            追加
          </button>
        </div>
        <p className="muted small">暗証番号は本人に伝えてください。本人がログイン後に変更できます。</p>
      </form>

      {error && <p className="warn">{error}</p>}

      <ul className="staff-list">
        {staff.map((s) => (
          <li key={s.id} className={s.active ? "" : "inactive"}>
            <span className="staff-name">{s.name}</span>
            {s.role === "admin" && <span className="badge admin">管理者</span>}
            {!s.active && <span className="badge">無効</span>}
            {!s.has_pin && <span className="badge warn-badge">暗証番号なし</span>}
            <span className="spacer" />
            <div className="staff-actions">
              <button type="button" className="link" onClick={() => rename(s)} disabled={busy}>
                名前
              </button>
              <button type="button" className="link" onClick={() => resetPin(s)} disabled={busy}>
                暗証番号
              </button>
              <button
                type="button"
                className="link"
                onClick={() => toggleRole(s)}
                disabled={busy || s.id === user.id}
              >
                {s.role === "admin" ? "管理者を外す" : "管理者にする"}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => toggleActive(s)}
                disabled={busy || s.id === user.id}
              >
                {s.active ? "無効にする" : "有効に戻す"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
