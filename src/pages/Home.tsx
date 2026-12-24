import { Link } from "react-router-dom";

export default function Home() {
  return (
    <div className="menu">
      <Link to="/attendance" className="card">
        <h2>勤怠</h2>
        <p>出勤・退勤を記録する</p>
      </Link>
      <Link to="/bingo" className="card">
        <h2>ビンゴ</h2>
        <p>ビンゴ大会の数字を引く</p>
      </Link>
    </div>
  );
}
