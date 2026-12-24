import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, setUnauthorizedHandler, type Staff, type User } from "../attendance/api";
import PunchView from "../attendance/PunchView";
import CalendarView from "../attendance/CalendarView";
import StaffView from "../attendance/StaffView";
import SummaryView from "../attendance/SummaryView";
import LoginView from "../attendance/LoginView";

type Tab = "punch" | "calendar" | "summary" | "staff";

type Auth = { status: "loading" } | { status: "out"; needsSetup: boolean } | { status: "in"; user: User };

export default function Attendance() {
  const [auth, setAuth] = useState<Auth>({ status: "loading" });
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    try {
      const { user, needsSetup } = await api.me();
      setAuth(user ? { status: "in", user } : { status: "out", needsSetup });
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void check();
    // API がログイン切れ（401）を返したらログイン画面に戻す
    setUnauthorizedHandler(() => setAuth({ status: "out", needsSetup: false }));
    return () => setUnauthorizedHandler(() => undefined);
  }, [check]);

  return (
    <section className="attendance">
      <h1 className="pc-only">勤怠</h1>
      {error && <p className="warn">{error}</p>}
      {auth.status === "loading" && !error && <p className="muted">読み込み中…</p>}
      {auth.status === "out" && (
        <LoginView needsSetup={auth.needsSetup} onLogin={(user) => setAuth({ status: "in", user })} />
      )}
      {auth.status === "in" && (
        <Signed user={auth.user} onLogout={() => setAuth({ status: "out", needsSetup: false })} />
      )}
    </section>
  );
}

function Signed({ user, onLogout }: { user: User; onLogout: () => void }) {
  const isAdmin = user.role === "admin";
  const [allStaff, setAllStaff] = useState<Staff[]>([]);
  const pendingCount = allStaff.filter((s) => !s.approved && s.active).length;
  const tabs: { id: Tab; label: string }[] = [
    { id: "punch", label: "打刻" },
    { id: "calendar", label: "カレンダー" },
    ...(isAdmin
      ? [
          { id: "summary" as Tab, label: "集計" },
          { id: "staff" as Tab, label: pendingCount ? `スタッフ（仮 ${pendingCount}）` : "スタッフ" },
        ]
      : []),
  ];
  // 集計から開いたときのカレンダーの対象（スタッフと月）
  const [calTarget, setCalTarget] = useState<{ staffId: number; month?: string }>({ staffId: user.id });

  const [params, setParams] = useSearchParams();
  const tab: Tab = tabs.some((t) => t.id === params.get("tab")) ? (params.get("tab") as Tab) : "punch";
  const setTab = (next: Tab) => setParams(next === "punch" ? {} : { tab: next }, { replace: true });

  const [error, setError] = useState("");
  const pinDialog = useRef<HTMLDialogElement>(null);

  const loadStaff = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setAllStaff(await api.staff(true));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const logout = async () => {
    await api.logout().catch(() => undefined);
    onLogout();
  };

  const calendarStaff = isAdmin
    ? allStaff
        .filter((s) => s.active || s.id === calTarget.staffId)
        .map((s) => ({
          id: s.id,
          name: `${s.name}${s.approved ? "" : "（仮登録）"}${s.active ? "" : "（無効）"}`,
        }))
    : [{ id: user.id, name: user.name }];

  return (
    <>
      <div className="userbar">
        <span>
          <strong>{user.name}</strong> さん{isAdmin && <span className="badge admin">管理者</span>}
          {!user.approved && <span className="badge warn-badge">仮登録</span>}
        </span>
        <span className="spacer" />
        <button type="button" className="link" onClick={() => pinDialog.current?.showModal()}>
          暗証番号の変更
        </button>
        <button type="button" className="link" onClick={logout}>
          ログアウト
        </button>
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? "tab active" : "tab"}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="warn">{error}</p>}

      {tab === "punch" && <PunchView user={user} />}
      {tab === "calendar" && (isAdmin ? allStaff.length > 0 : true) && (
        <CalendarView
          key={`${calTarget.staffId}-${calTarget.month ?? ""}`}
          staff={calendarStaff}
          canEdit={isAdmin}
          initialStaffId={calTarget.staffId}
          initialMonth={calTarget.month}
        />
      )}
      {tab === "summary" && isAdmin && (
        <SummaryView
          onOpenCalendar={(staffId, month) => {
            setCalTarget({ staffId, month });
            setTab("calendar");
          }}
        />
      )}
      {tab === "staff" && isAdmin && <StaffView user={user} staff={allStaff} onChanged={loadStaff} />}

      <PinChangeDialog dialogRef={pinDialog} />
    </>
  );
}

function PinChangeDialog({ dialogRef }: { dialogRef: React.RefObject<HTMLDialogElement | null> }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const reset = () => {
    setCurrent("");
    setNext("");
    setConfirm("");
    setMessage("");
  };

  const submit = async () => {
    if (next !== confirm) {
      setMessage("新しい暗証番号が一致しません");
      return;
    }
    setBusy(true);
    try {
      await api.changePin(current, next);
      reset();
      dialogRef.current?.close();
      window.alert("暗証番号を変更しました");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

  return (
    <dialog ref={dialogRef} className="dialog" onClose={reset}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2>暗証番号の変更</h2>
        <label className="field">
          今の暗証番号
          <input type="password" inputMode="numeric" value={current} onChange={(e) => setCurrent(digits(e.target.value))} />
        </label>
        <label className="field">
          新しい暗証番号（4〜8 桁の数字）
          <input type="password" inputMode="numeric" value={next} onChange={(e) => setNext(digits(e.target.value))} />
        </label>
        <label className="field">
          新しい暗証番号（確認）
          <input type="password" inputMode="numeric" value={confirm} onChange={(e) => setConfirm(digits(e.target.value))} />
        </label>
        {message && <p className="warn">{message}</p>}
        <div className="dialog-actions">
          <button type="button" onClick={() => dialogRef.current?.close()}>
            やめる
          </button>
          <button type="submit" className="primary small" disabled={busy || current.length < 4 || next.length < 4}>
            変更する
          </button>
        </div>
      </form>
    </dialog>
  );
}
