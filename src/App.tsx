import { Link, NavLink, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import Attendance from "./pages/Attendance";
import Bingo from "./pages/Bingo";

export default function App() {
  return (
    <div className="app">
      <header className="header">
        <Link to="/" className="logo">
          ankle
        </Link>
        <nav className="nav">
          <NavLink to="/attendance">勤怠</NavLink>
          <NavLink to="/bingo">ビンゴ</NavLink>
        </nav>
      </header>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/bingo" element={<Bingo />} />
          <Route path="*" element={<p>ページが見つかりません。</p>} />
        </Routes>
      </main>
    </div>
  );
}
