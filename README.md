# ankle

勤怠（出退勤の記録）とミニゲームを 1 つにまとめた Web アプリ。

ミニゲーム: 3 桁の当選番号を引き、参加者の点数（ダーツのカウントアップ、おおむね 200〜600）と照らし合わせる。
下 1 桁一致で 3 等、下 2 桁一致で 2 等、3 桁すべて一致で 1 等。百の位に使う数字はオン・オフを切り替えられる（初期値は 2〜6）。

- 画面: React + Vite（`src/`）
- API: Cloudflare Workers（`worker/index.ts`、`/api/*`）
- 設定: `cloudflare.config.ts`（Cloudflare の `cf` CLI 形式）

## 開発

```sh
npm install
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
