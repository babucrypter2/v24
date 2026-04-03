# 📒 クリプト損益台帳

暗号資産取引の確定申告をサポートするWebアプリです。

## 機能

- **損益記録** — USD / JPY 建て取引の利益・損失を入力
- **経費記録** — ガス代・手数料などの経費管理
- **USDC円転** — 円転履歴と為替損益の自動計算
- **税金計算** — 課税所得・推定税額の試算（固定税率 / 累進税率テーブル）
- **為替レート自動取得** — ExchangeRate-API（市場中間値）を利用
- **CSV エクスポート / インポート** — データのバックアップと復元（カテゴリ設定含む）
- **ダークモード対応**

---

## データ保存とプライバシー

- すべてのデータはブラウザの `localStorage` に**端末内のみ**保存されます
- 外部サーバーへのデータ送信は**一切ありません**
- 氏名・ウォレットアドレスなど個人を特定できる情報を入力しないでください

---

## 外部通信

このアプリが行う外部通信は**1件のみ**です。

| 通信先 | 用途 | 送信する情報 |
|---|---|---|
| `https://open.er-api.com/v6/latest/USD` | USD/JPY為替レートの取得 | なし（リクエストのみ） |

- 通信はすべて HTTPS（暗号化）
- 取得したレートは異常値（50円未満・300円超）を自動排除して使用

---

## セキュリティ設計

### Content Security Policy (CSP)
`index.html` に CSP を設定しています。

| ディレクティブ | 設定値 | 効果 |
|---|---|---|
| `script-src` | `'self'` | 外部スクリプト・eval・インラインスクリプトを完全禁止 |
| `style-src` | `'self' 'unsafe-inline'` | ReactのJSXインラインスタイルに必要なため `unsafe-inline` を許可 |
| `connect-src` | `https://open.er-api.com` | 為替APIのみ通信許可。それ以外の外部通信は不可 |
| `default-src` | `'none'` | 上記以外をすべてブロック |
| `frame-ancestors` | `'none'` | iframeへの埋め込み禁止（クリックジャッキング対策） |
| `form-action` | `'none'` | フォームの外部送信禁止 |

**注意**: `style-src 'unsafe-inline'` が必要な理由は、ReactのJSXが `style={{...}}` を `style=""` 属性に変換するためです。これはReactアプリ一般の制約であり、`dangerouslySetInnerHTML` は一切使用していません。

### XSSについて
- ReactはJSX内の変数（`{変数}`）を**自動的にエスケープ**するため、通常のXSS攻撃は成立しません
- `dangerouslySetInnerHTML` は使用していません
- `eval` / `new Function` は使用していません

### CSVインジェクション対策
- エクスポート時、`=`, `+`, `-`, `@` で始まる値にはプレフィックス処理を適用
- エクスポートはRFC 4180準拠の引用符処理済み

### レート異常値除去
- 取得した為替レートが 50〜300 の範囲外の場合は使用しない

---

## 為替レートの法的根拠

所得税基本通達 法第57条の3《外貨建取引の換算》関係 3-2 に基づき、ExchangeRate-API の市場中間値を継続使用しています。

> 「合理的なものを継続して使用している場合には、これを認める。」

---

## 技術スタック

- React 18 + Vite
- Tailwind CSS
- Recharts
- lucide-react

---

## ローカル開発

```bash
npm install
npm run dev
```

## ビルド

```bash
npm run build
```

---

## 開発者

𝕏 [@babucrypter](https://x.com/babucrypter)
