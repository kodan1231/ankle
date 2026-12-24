# ankle

勤怠（出退勤の記録）とミニゲームを 1 つにまとめた Web アプリ。

ミニゲーム: 3 桁の当選番号を引き、参加者の点数（ダーツのカウントアップ、おおむね 200〜600）と照らし合わせる。
下 1 桁一致で 3 等、下 2 桁一致で 2 等、3 桁すべて一致で 1 等。百の位に使う数字はオン・オフを切り替えられる（初期値は 2〜6）。

勤怠: 名前と暗証番号でログインし、ワンタップで出勤・退勤を打刻する。月ごとのカレンダーでシフトと実績を確認する。

- スタッフ: 自分の打刻と、自分のカレンダーの閲覧
- 管理者: 全員のシフト登録・実績の手修正、スタッフの追加・暗証番号の再設定・権限の変更、「集計」タブでスタッフ別の月の出勤日数・作業時間・退勤漏れの確認と CSV ダウンロード（作業時間は退勤まで打刻された日だけを合計する）
- 管理者が 1 人もいないときだけ、ログイン画面に「初期設定」（最初の管理者の登録）が出る
- ログイン画面の「新規登録」から本人が名前と暗証番号を登録できる（仮登録）。登録後すぐに打刻できる。管理者が「スタッフ」タブで承認すると正式なスタッフになり、却下すると登録と打刻記録が消える（仮登録は最大 20 人）
- 暗証番号は PBKDF2 でハッシュ化して保存。5 回続けて間違えると 15 分ロック。ログインは 30 日保持

- 画面: React + Vite（`src/`）
- API: Cloudflare Workers（`worker/index.ts`、`/api/*`）
- DB: Cloudflare D1 `ankle-db`（テーブル定義は `migrations/`）
- 設定: `cloudflare.config.ts`（Cloudflare の `cf` CLI 形式）

## DB（D1）

テーブルを変えるときは `migrations/` に SQL を足し、ローカルと本番の両方に適用する。

```sh
npx cf d1 migrations apply af2d5074-e9fa-45a9-a9e3-4a07a3d44dcd --local   # ローカル
npx cf d1 migrations apply af2d5074-e9fa-45a9-a9e3-4a07a3d44dcd           # 本番
```

本番への適用は自動デプロイでは行われないので、push の前に手で実行する。

## 開発

```sh
npm install
npx cf d1 migrations apply af2d5074-e9fa-45a9-a9e3-4a07a3d44dcd --local   # 初回だけ
npm run dev        # http://localhost:5173
```

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー（Worker の API も一緒に動く） |
| `npm run build` | 型チェックと本番ビルド（出力は `.cloudflare/output/`） |
| `npm run preview` | 本番ビルドをローカルで確認 |

## 公開

`main` に push すると Cloudflare Workers Builds が自動でビルド・デプロイする。

Cloudflare ダッシュボード → Workers & Pages → ankle → Settings → Build の設定:

| 項目 | 値 |
| --- | --- |
| Build command | `npm run build` |
| Deploy command | `npx cf deploy --prebuilt` |
| Root directory | `/` |
| Preview の Deploy command | `npx cf previews deploy --prebuilt` |

`npx wrangler deploy` は `cloudflare.config.ts` のビルド結果を読めないため、デプロイには `cf` を使う。
