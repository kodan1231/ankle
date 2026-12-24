import { useEffect, useMemo, useRef, useState } from "react";

type Participant = { id: string; name: string; score: string };
type Prize = 1 | 2 | 3 | null;

const STORAGE_KEY = "ankle.minigame.v1";
const DEFAULT_HUNDREDS = [2, 3, 4, 5, 6];
const ROLL_MS = 1200;

type Saved = {
  hundreds: number[];
  participants: Participant[];
  result: number | null;
};

function load(): Saved {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Saved;
  } catch {
    // 壊れたデータは無視して初期値に戻す
  }
  return { hundreds: DEFAULT_HUNDREDS, participants: [], result: null };
}

function randomInt(max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

/** 当選番号と点数を比べて等級を返す。下1桁一致=3等、下2桁=2等、3桁すべて=1等。 */
export function judge(winning: number, score: number): Prize {
  if (score === winning) return 1;
  if (score % 100 === winning % 100) return 2;
  if (score % 10 === winning % 10) return 3;
  return null;
}

function newId(): string {
  return crypto.randomUUID();
}

export default function Minigame() {
  const initial = useMemo(load, []);
  const [hundreds, setHundreds] = useState<number[]>(initial.hundreds);
  const [participants, setParticipants] = useState<Participant[]>(initial.participants);
  const [result, setResult] = useState<number | null>(initial.result);
  // 表示中の 3 桁（[百, 十, 一]）。回転中は null の桁がランダムに回る
  const [display, setDisplay] = useState<(number | null)[]>(() =>
    initial.result === null
      ? [null, null, null]
      : [Math.floor(initial.result / 100), Math.floor(initial.result / 10) % 10, initial.result % 10],
  );
  const [rolling, setRolling] = useState(false);
  const [tick, setTick] = useState(0);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ hundreds, participants, result }));
  }, [hundreds, participants, result]);

  useEffect(() => {
    if (!rolling) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 60);
    return () => window.clearInterval(id);
  }, [rolling]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const toggleHundred = (d: number) => {
    setHundreds((prev) =>
      prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b),
    );
  };

  const draw = () => {
    if (hundreds.length === 0 || rolling) return;
    const h = hundreds[randomInt(hundreds.length)];
    const t = randomInt(10);
    const o = randomInt(10);
    const winning = h * 100 + t * 10 + o;

    setResult(null);
    setDisplay([null, null, null]);
    setRolling(true);
    // 3等 → 2等 → 1等 の順に、一の位から止める
    timers.current = [
      window.setTimeout(() => setDisplay([null, null, o]), ROLL_MS),
      window.setTimeout(() => setDisplay([null, t, o]), ROLL_MS * 2),
      window.setTimeout(() => {
        setDisplay([h, t, o]);
        setRolling(false);
        setResult(winning);
      }, ROLL_MS * 3),
    ];
  };

  const addParticipant = () => {
    setParticipants((prev) => [...prev, { id: newId(), name: "", score: "" }]);
  };

  const updateParticipant = (id: string, patch: Partial<Participant>) => {
    setParticipants((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removeParticipant = (id: string) => {
    setParticipants((prev) => prev.filter((p) => p.id !== id));
  };

  const clearAll = () => {
    if (!window.confirm("参加者と結果をすべて消しますか？")) return;
    setParticipants([]);
    setResult(null);
    setDisplay([null, null, null]);
  };

  const prizeOf = (p: Participant): Prize => {
    if (result === null || p.score.trim() === "") return null;
    const n = Number(p.score);
    if (!Number.isInteger(n) || n < 0) return null;
    return judge(result, n);
  };

  const winners = ([1, 2, 3] as const).map((rank) => ({
    rank,
    list: participants.filter((p) => prizeOf(p) === rank),
  }));

  // 回転中の桁に出すランダムな数字（tick で再描画される）
  const shown = display.map((d, i) => {
    if (d !== null) return d;
    if (!rolling) return null;
    void tick;
    return i === 0 ? hundreds[randomInt(hundreds.length)] : randomInt(10);
  });

  return (
    <section className="minigame">
      <h1>ミニゲーム</h1>
      <p className="lead">
        3 桁の当選番号を引きます。下 1 桁が一致で 3 等、下 2 桁で 2 等、3 桁すべて一致で 1 等。
      </p>

      <div className="panel">
        <h2>百の位に使う数字</h2>
        <div className="toggles">
          {Array.from({ length: 10 }, (_, d) => (
            <button
              key={d}
              type="button"
              className={hundreds.includes(d) ? "toggle on" : "toggle"}
              aria-pressed={hundreds.includes(d)}
              onClick={() => toggleHundred(d)}
              disabled={rolling}
            >
              {d}
            </button>
          ))}
        </div>
        {hundreds.length === 0 && <p className="warn">1 つ以上選んでください。</p>}
      </div>

      <div className="panel draw">
        <div className="digits" aria-live="polite">
          {shown.map((d, i) => (
            <span key={i} className={display[i] !== null ? "digit fixed" : "digit"}>
              {d ?? "-"}
            </span>
          ))}
        </div>
        <button
          type="button"
          className="primary"
          onClick={draw}
          disabled={rolling || hundreds.length === 0}
        >
          {rolling ? "抽選中…" : result === null ? "抽選する" : "もう一度抽選する"}
        </button>
        {result !== null && (
          <dl className="prizes">
            <div>
              <dt>1 等</dt>
              <dd>{String(result).padStart(3, "0")}</dd>
            </div>
            <div>
              <dt>2 等</dt>
              <dd>下 2 桁 {String(result % 100).padStart(2, "0")}</dd>
            </div>
            <div>
              <dt>3 等</dt>
              <dd>下 1 桁 {result % 10}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>参加者</h2>
          <div className="actions">
            <button type="button" onClick={addParticipant}>
              追加
            </button>
            {participants.length > 0 && (
              <button type="button" className="danger" onClick={clearAll}>
                すべて消す
              </button>
            )}
          </div>
        </div>
        {participants.length === 0 ? (
          <p className="muted">参加者を追加して、カウントアップの点数を入力してください。</p>
        ) : (
          <table className="participants">
            <thead>
              <tr>
                <th>名前</th>
                <th>点数</th>
                <th>結果</th>
                <th aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {participants.map((p) => {
                const prize = prizeOf(p);
                return (
                  <tr key={p.id} className={prize ? `won rank${prize}` : undefined}>
                    <td>
                      <input
                        value={p.name}
                        placeholder="名前"
                        onChange={(e) => updateParticipant(p.id, { name: e.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        value={p.score}
                        inputMode="numeric"
                        placeholder="例: 452"
                        className="score"
                        onChange={(e) =>
                          updateParticipant(p.id, { score: e.target.value.replace(/[^0-9]/g, "") })
                        }
                      />
                    </td>
                    <td>{prize ? `${prize} 等` : result === null ? "" : "—"}</td>
                    <td>
                      <button
                        type="button"
                        className="link"
                        onClick={() => removeParticipant(p.id)}
                      >
                        削除
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {result !== null && participants.length > 0 && (
        <div className="panel">
          <h2>当選者</h2>
          {winners.map(({ rank, list }) => (
            <p key={rank}>
              <strong>{rank} 等</strong>：
              {list.length === 0
                ? "なし"
                : list.map((p) => `${p.name || "（名前なし）"}（${p.score}）`).join("、")}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
