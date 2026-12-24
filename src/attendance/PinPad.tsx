type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  max?: number;
  disabled?: boolean;
};

/** スマホで押しやすい数字キーパッド。入力は ● で隠す */
export default function PinPad({ value, onChange, onSubmit, max = 8, disabled }: Props) {
  const press = (d: string) => {
    if (disabled || value.length >= max) return;
    onChange(value + d);
  };
  return (
    <div className="pinpad">
      <div className="pin-dots" aria-label={`${value.length} 桁入力済み`}>
        {value.length === 0 ? <span className="muted">暗証番号</span> : "●".repeat(value.length)}
      </div>
      <div className="pin-keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
          <button key={d} type="button" onClick={() => press(d)} disabled={disabled}>
            {d}
          </button>
        ))}
        <button type="button" className="pin-sub" onClick={() => onChange("")} disabled={disabled}>
          クリア
        </button>
        <button type="button" onClick={() => press("0")} disabled={disabled}>
          0
        </button>
        <button
          type="button"
          className="pin-sub"
          onClick={() => onChange(value.slice(0, -1))}
          disabled={disabled}
          aria-label="1 文字消す"
        >
          ←
        </button>
      </div>
      {onSubmit && (
        <button
          type="button"
          className="primary pin-submit"
          onClick={onSubmit}
          disabled={disabled || value.length < 4}
        >
          ログイン
        </button>
      )}
    </div>
  );
}
