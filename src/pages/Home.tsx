import { Link } from "react-router-dom";

export default function Home() {
  return (
    <div className="menu">
      <Link to="/attendance" className="card">
        <h2>勤怠</h2>
        <p>出勤・退勤を記録する</p>
      </Link>
      <Link to="/minigame" className="card">
        <h2>ミニゲーム</h2>
        <p>3 桁の当選番号を引いて、ダーツの点数と照らし合わせる</p>
      </Link>
    </div>
  );
}
