import { Link, NavLink, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import Attendance from "./pages/Attendance";
import Minigame from "./pages/Minigame";

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 7v5l3 2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SlotIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M9 5v14M15 5v14" stroke="currentColor" strokeWidth="2" />
      <circle cx="6" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" />
    </svg>
  );
}

export default function App() {
  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="logo">
          ankle
        </Link>
        <nav className="nav">
          <NavLink to="/attendance">勤怠</NavLink>
          <NavLink to="/minigame">ミニゲーム</NavLink>
        </nav>
      </header>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/minigame" element={<Minigame />} />
          <Route path="*" element={<p>ページが見つかりません。</p>} />
        </Routes>
      </main>
      <nav className="tabbar" aria-label="メニュー">
        <NavLink to="/attendance">
          <ClockIcon />
          <span>勤怠</span>
        </NavLink>
        <NavLink to="/minigame">
          <SlotIcon />
          <span>ミニゲーム</span>
        </NavLink>
      </nav>
    </div>
  );
}
