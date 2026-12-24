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

  const approve = (s: Staff) => void run(() => api.updateStaff(s.id, { approved: true }));

  const reject = (s: Staff) => {
    if (!window.confirm(`${s.name} さんの登録を却下しますか？（登録と、その人の打刻記録がすべて消えます）`)) return;
    void run(() => api.rejectStaff(s.id));
  };

  const pending = staff.filter((s) => !s.approved && s.active);
  const members = staff.filter((s) => s.approved);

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

      {pending.length > 0 && (
        <section className="pending panel">
          <h3>仮登録（{pending.length} 人）</h3>
          <p className="muted small">
            スマホから新規登録した人です。打刻はすでにできます。承認すると正式なスタッフになります。心当たりのない登録は却下してください（打刻記録も消えます）。
          </p>
          <ul className="staff-list">
            {pending.map((s) => (
              <li key={s.id}>
                <span className="staff-name">{s.name}</span>
                <span className="spacer" />
                <button type="button" className="danger" onClick={() => reject(s)} disabled={busy}>
                  却下
                </button>
                <button type="button" className="primary small" onClick={() => approve(s)} disabled={busy}>
                  承認
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ul className="staff-list">
        {members.map((s) => (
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
