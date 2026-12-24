import { useEffect, useState } from "react";
import { api, type User } from "./api";
import PinPad from "./PinPad";

type Props = { needsSetup: boolean; onLogin: (u: User) => void };

export default function LoginView({ needsSetup, onLogin }: Props) {
  return needsSetup ? <SetupForm onLogin={onLogin} /> : <LoginForm onLogin={onLogin} />;
}

function LoginForm({ onLogin }: { onLogin: (u: User) => void }) {
  const [staff, setStaff] = useState<{ id: number; name: string }[] | null>(null);
  const [selected, setSelected] = useState<{ id: number; name: string } | null>(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .loginStaff()
      .then(setStaff)
      .catch((e: Error) => setError(e.message));
  }, []);

  const submit = async () => {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      const { user } = await api.login(selected.id, pin);
      onLogin(user);
    } catch (e) {
      setError((e as Error).message);
      setPin("");
    } finally {
      setBusy(false);
    }
  };

  if (!selected) {
    return (
      <div className="login">
        <h2>名前を選んでください</h2>
        {error && <p className="warn">{error}</p>}
        <ul className="login-names">
          {staff?.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setSelected(s)}>
                {s.name}
              </button>
            </li>
          ))}
        </ul>
        {staff?.length === 0 && <p className="muted">ログインできるスタッフがいません。管理者に連絡してください。</p>}
      </div>
    );
  }

  return (
    <div className="login">
      <button
        type="button"
        className="link"
        onClick={() => {
          setSelected(null);
          setPin("");
          setError("");
        }}
      >
        ‹ 名前を選び直す
      </button>
      <h2>{selected.name} さん</h2>
      {error && <p className="warn">{error}</p>}
      <PinPad value={pin} onChange={setPin} onSubmit={submit} disabled={busy} />
    </div>
  );
}

function SetupForm({ onLogin }: { onLogin: (u: User) => void }) {
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    if (pin !== confirm) {
      setError("暗証番号が一致しません");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { user } = await api.setup(name.trim(), pin);
      onLogin(user);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="login panel"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h2>初期設定</h2>
      <p className="muted">最初の管理者を登録します。この人がスタッフの追加やシフトの登録を行います。</p>
      <label className="field">
        名前
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <label className="field">
        暗証番号（4〜8 桁の数字）
        <input
          type="password"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          autoComplete="new-password"
        />
      </label>
      <label className="field">
        暗証番号（確認）
        <input
          type="password"
          inputMode="numeric"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value.replace(/\D/g, "").slice(0, 8))}
          autoComplete="new-password"
        />
      </label>
      {error && <p className="warn">{error}</p>}
      <button type="submit" className="primary" disabled={busy || !name.trim() || pin.length < 4}>
        管理者を登録してログイン
      </button>
    </form>
  );
}
