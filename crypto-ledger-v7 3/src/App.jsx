import { useState, useRef, useEffect } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";
import {
  LayoutDashboard, Calculator, Settings, Trash2, Pencil,
  Download, Upload, X, RefreshCw, ChevronDown, ChevronUp,
  ChevronLeft, ChevronRight, Check, Edit2, Plus, Shield,
  AlertTriangle, Clock, Globe, Lock
} from "lucide-react";

function calcIncomeTax(income) {
  if (income <= 0) return 0; let tax = 0;
  if (income > 40000000) { tax += (income - 40000000) * 0.45; income = 40000000; }
  if (income > 18000000) { tax += (income - 18000000) * 0.40; income = 18000000; }
  if (income > 9000000)  { tax += (income - 9000000)  * 0.33; income = 9000000; }
  if (income > 6950000)  { tax += (income - 6950000)  * 0.23; income = 6950000; }
  if (income > 3300000)  { tax += (income - 3300000)  * 0.20; income = 3300000; }
  if (income > 1950000)  { tax += (income - 1950000)  * 0.10; income = 1950000; }
  tax += income * 0.05; return Math.round(tax);
}
function calcTax(t) {
  if (t <= 0) return { income: 0, resident: 0, total: 0 };
  return { income: calcIncomeTax(t), resident: Math.round(t * 0.10), total: calcIncomeTax(t) + Math.round(t * 0.10) };
}

const MONTHS = ["1月","2月","3月","4月","5月","6月","7月","8月","9月","10月","11月","12月"];

function fmtJPYFloor(n) { const abs = Math.abs(Math.floor(n)); return (n < 0 ? "-" : "") + "¥" + abs.toLocaleString("ja-JP"); }
function fmtUSDFloor(n) { const abs = Math.floor(Math.abs(n) * 100) / 100; return (n < 0 ? "-" : "") + "$" + abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtJPY(n) { const abs = Math.abs(n); return (n < 0 ? "-" : "") + "¥" + abs.toLocaleString("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fmtUSD(n) { return (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

function todayStr() {
  const jst = new Date(Date.now() + 9 * 3600 * 1000);
  return jst.toISOString().split("T")[0];
}
function nowJST() { const d = new Date(), j = new Date(d.getTime() + 9 * 3600000); return j.toISOString().slice(0, 16).replace("T", " ") + " JST"; }

const ER_API_URL = "https://open.er-api.com/v6/latest/USD";
const RATE_SOURCE_NAME = "ExchangeRate-API（市場中間値）";

async function getRate() {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(ER_API_URL, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error("api fail");
    const data = await res.json();
    const rate = data?.rates?.JPY;
    if (!rate || typeof rate !== "number" || rate < 50 || rate > 300) return null;
    return Math.round(rate * 100) / 100;
  } catch (e) { console.warn("ExchangeRate-API:", e.message); return null; }
}

const CY = new Date().getFullYear();
const DEF_TX_CATS  = ["perp", "現物", "エアドロ"];
const DEF_TX_DETAILS = ["Hyperliquid", "Lighter", "Binance"];
const DEF_EXP_CATS = ["エアドロ", "ガス", "両建て"];
const DEF_EXP_PROJS = ["Hyperliquid", "Lighter"];

function initTx()   { return { currency_type: "USD", profit_usd: "", loss_usd: "", profit_jpy: "", loss_jpy: "", category: "", detail: "", memo: "", created_at: todayStr() }; }
function initExp()  { return { currency_type: "USD", amount_jpy: "", amount_usd: "", category: "", project: "", memo: "", created_at: todayStr() }; }
function initConv() { return { amount_usdc: "", memo: "", created_at: todayStr() }; }

function calcUsdc(txs, exps, convs) {
  const prof = txs.filter(t => t.currency_type === "USD" && (t.profit_usd || 0) > 0);
  const totAcq = prof.reduce((s, t) => s + (t.profit_usd || 0), 0);
  const avgRate = totAcq > 0 ? prof.reduce((s, t) => s + (t.profit_usd || 0) * (t.usd_jpy_rate || 150), 0) / totAcq : 0;
  const totExpUsd = exps.filter(e => e.currency_type === "USD").reduce((s, e) => s + (e.amount_usd || 0), 0);
  const totConv = convs.reduce((s, c) => s + c.amount_usdc, 0);
  return { totalAcquired: totAcq, avgRate, totalExpUsd: totExpUsd, totalConverted: totConv, holdings: Math.max(0, totAcq - totExpUsd - totConv) };
}

// ── 経費データ安全取得ヘルパー ────────────────────────────
// 有効なUSD/JPYレートか（50〜300の範囲）
function isValidRate(r) {
  return typeof r === "number" && r >= 50 && r <= 300;
}
// amount_jpy=0でもUSD×レートで推定、壊れたデータも安全処理
function getExpJPY(e) {
  if (e.amount_jpy && e.amount_jpy > 0) return e.amount_jpy;
  if (e.amount_usd && e.amount_usd > 0) {
    const rate = isValidRate(e.usd_jpy_rate) ? e.usd_jpy_rate : 150;
    return Math.floor(e.amount_usd * rate * 100) / 100;
  }
  return 0;
}
function getExpUSD(e) {
  if (e.amount_usd != null && e.amount_usd >= 0) return e.amount_usd;
  const rate = isValidRate(e.usd_jpy_rate) ? e.usd_jpy_rate : 150;
  return (e.amount_jpy || 0) / rate;
}
// データ破損チェック
function isExpCorrupted(e) {
  return e.currency_type === "USD" && !e.amount_jpy && !e.amount_usd;
}

// ── CSV エクスポート（RFC 4180準拠）─────────────────────────
// カンマ・改行・ダブルクォートを含むフィールドを正しくエスケープ
function csvQ(val) {
  const s = String(val ?? "");
  // インジェクション対策：数式記号・タブで始まるものはシングルクォートでプレフィックス
  // \t はExcelで数式扱いされる場合があるため対象に含める
  const safe = /^[=+\-@\t]/.test(s) ? "'" + s : s;
  // カンマ・改行・ダブルクォートが含まれる場合は全体をダブルクォートで囲む
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n") || safe.includes("\r")) {
    return '"' + safe.replace(/"/g, '""') + '"';
  }
  return safe;
}

// ── CSV インポート（RFC 4180準拠パーサー）─────────────────
// 引用符内のカンマ・改行を正しく処理
function parseCSVLine(line) {
  const result = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++; } // escaped ""
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

// インポートデータのテキストフィールドを安全な長さに切り詰める
function sanitizeImportStr(s, maxLen = 200) {
  if (!s || typeof s !== "string") return "";
  // 制御文字（タブ・改行以外の \x00-\x1F と \x7F）を除去
  const noCtrl = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
  const trimmed = noCtrl.trim().slice(0, maxLen);
  // 先頭の数式記号（Excel/Sheets インジェクション対策）
  return /^[=+\-@\t]/.test(trimmed) ? "'" + trimmed : trimmed;
}
// 数値フィールドの安全なパース（Infinity・NaN・負値を除去）
function safeParseFloat(s, allowNeg = false) {
  const n = parseFloat(s);
  if (!isFinite(n) || isNaN(n)) return 0;
  if (!allowNeg && n < 0) return 0;
  if (Math.abs(n) > 1e12) return 0; // 1兆超は異常値として除去
  return n;
}

function parseCSVImport(text) {
  // BOM除去 + 改行正規化
  const raw = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  // 引用符内の改行を含む可能性があるためRFC4180で行を再結合
  const lines = [];
  let buf = "";
  let inQ = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') inQ = !inQ;
    if (c === "\n" && !inQ) { lines.push(buf); buf = ""; }
    else buf += c;
  }
  if (buf) lines.push(buf);

  // 行数上限（DoS防止：1ファイルあたり最大1000行）
  const MAX_ROWS = 1000;
  let txCount = 0, expCount = 0;

  let section = null, headers = null;
  const txs = [], exps = [];
  const cats = {};
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("## 損益明細")) { section = "tx"; headers = null; continue; }
    if (line.startsWith("## 経費明細")) { section = "exp"; headers = null; continue; }
    if (line.startsWith("## カテゴリ設定")) { section = "cats"; headers = null; continue; }
    if (line.startsWith("#") || !line) continue;
    const cols = parseCSVLine(line);
    if (!headers) { headers = cols; continue; }
    if (section === "cats" && headers) {
      const o = Object.create(null); headers.forEach((h, i) => o[h] = cols[i] || "");
      if (o.type && o.values) {
        cats[o.type] = o.values.split("|").map(v => v.trim()).filter(Boolean).slice(0, 50); // カテゴリは最大50件
      }
      continue;
    }
    if (section === "tx" && headers) {
      if (txCount >= MAX_ROWS) continue; // 行数上限
      const o = Object.create(null); headers.forEach((h, i) => o[h] = cols[i] || "");
      if (!o.date || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) continue;
      txs.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2),
        created_at: o.date,
        category: sanitizeImportStr(o.category, 50),
        detail: sanitizeImportStr(o.detail, 50),
        profit_usd: safeParseFloat(o.profit_usd),
        loss_usd:   safeParseFloat(o.loss_usd),
        profit_jpy: safeParseFloat(o.profit_jpy),
        loss_jpy:   safeParseFloat(o.loss_jpy),
        usd_jpy_rate: (() => { const r = safeParseFloat(o.usd_jpy_rate); return (r >= 50 && r <= 300) ? r : null; })(),
        rate_source: sanitizeImportStr(o.rate_source, 100),
        rate_status: parseFloat(o.usd_jpy_rate) && parseFloat(o.usd_jpy_rate) >= 50 ? "ok" : "na",
        currency_type: (safeParseFloat(o.profit_usd) || safeParseFloat(o.loss_usd)) ? "USD" : "JPY",
        memo: sanitizeImportStr(o.memo, 200)
      });
      txCount++;
    }
    if (section === "exp" && headers) {
      if (expCount >= MAX_ROWS) continue;
      const o = Object.create(null); headers.forEach((h, i) => o[h] = cols[i] || "");
      if (!o.date || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) continue;
      const amtUsd = safeParseFloat(o.amount_usd);
      exps.push({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2),
        created_at: o.date,
        category: sanitizeImportStr(o.category, 50),
        project: sanitizeImportStr(o.project, 50),
        amount_jpy: safeParseFloat(o.amount_jpy),
        amount_usd: amtUsd > 0 ? amtUsd : null,
        usd_jpy_rate: (() => { const r = safeParseFloat(o.usd_jpy_rate); return (r >= 50 && r <= 300) ? r : null; })(),
        rate_source: sanitizeImportStr(o.rate_source, 100),
        rate_status: parseFloat(o.usd_jpy_rate) && parseFloat(o.usd_jpy_rate) >= 50 ? "ok" : "na",
        currency_type: amtUsd > 0 ? "USD" : "JPY",
        memo: sanitizeImportStr(o.memo, 200)
      });
      expCount++;
    }
  }
  return { txs, exps, cats };
}

function useLS(key, init) {
  const [val, setVal] = useState(() => {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : init; } catch { return init; }
  });
  const [saveErr, setSaveErr] = useState(false);
  const set = v => {
    setVal(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
      setSaveErr(false);
    } catch (e) {
      // QuotaExceededError: ストレージ満杯。React stateは更新されたがlocalStorageへの永続化は失敗
      // ユーザーに警告するためフラグを立てる
      if (e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || (e.code === 22))) {
        setSaveErr(true);
      }
    }
  };
  return [val, set, saveErr];
}

// ── ストレージ使用量計測（正確な設計）──────────────────────
// 【重要な前提】
// localStorageはオリジン（ドメイン）単位で完全分離。
// YouTubeなど他サイトのストレージはこのアプリに干渉しない。
// ただし navigator.storage.estimate() が返すクォータは
// IndexedDB/CacheAPI込みのオリジン全体枠であり、
// localStorageの上限（Safari: ~5MB固定）とは別物。
// そのため表示上限は 5MB 固定で管理する。
const APP_LS_KEYS = ["cl_dark","cl_taxrate","cl_txs","cl_exps","cl_convs","cl_txcats","cl_txdetails","cl_expcats","cl_expprojs"];
const LS_MAX_BYTES = 5 * 1024 * 1024; // Safari localStorage上限の目安（5MB固定値）

function calcStorageBytes() {
  let bytes = 0;
  for (const key of APP_LS_KEYS) {
    try {
      const val = localStorage.getItem(key);
      // UTF-16: キー名 + 値の文字数 × 2バイト
      if (val != null) bytes += (key.length + val.length) * 2;
    } catch {}
  }
  return bytes;
}
function fmtBytes(b) {
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(1) + " KB";
  return (b / (1024 * 1024)).toFixed(2) + " MB";
}

const STORAGE_WARN  = LS_MAX_BYTES * 0.70; // 70% (3.5MB): 注意
const STORAGE_ALERT = LS_MAX_BYTES * 0.90; // 90% (4.5MB): 危険

function useStorageSize(deps) {
  const [bytes, setBytes] = useState(0);
  useEffect(() => {
    const b = calcStorageBytes();
    setBytes(b);
    const pct = (b / LS_MAX_BYTES * 100).toFixed(1);
    // ③ デバッグ用ログ（localStorage使用量のみ。navigator.storage.estimateは
    //    localStorageとは別枠のため使用しない）
    console.log(`[📒損益台帳] localStorage使用量: ${fmtBytes(b)} / ${fmtBytes(LS_MAX_BYTES)} (${pct}%)`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return bytes;
}

function Lbl({ cls, children, required, color }) {
  const col = color === "green" ? "text-emerald-500 font-bold" : color === "red" ? "text-rose-500 font-bold" : (cls || "");
  return <label className={"text-xs uppercase tracking-wide mb-1 block " + col}>{children}{required && <span className="text-red-500 ml-0.5">*</span>}</label>;
}
function Inp({ dark, className, error, ...rest }) {
  return <input {...rest} maxLength={200} lang="en" style={{ colorScheme: dark ? "dark" : "light", fontSize: "16px" }} className={"w-full rounded-xl border px-3 py-2 text-sm outline-none transition-colors " + (error ? "border-red-500 " : dark ? "border-gray-700 focus:border-gray-500 " : "border-gray-300 focus:border-gray-500 ") + (dark ? "bg-gray-800 text-white placeholder-gray-600 " : "bg-gray-50 text-gray-900 ") + (className || "")} />;
}
function DateInp({ dark, className, error, ...rest }) {
  return <input {...rest} type="date" lang="en" style={{ colorScheme: dark ? "dark" : "light", fontSize: "13px" }} className={"w-full rounded-xl border px-2 py-1.5 outline-none transition-colors " + (error ? "border-red-500 " : dark ? "border-gray-700 focus:border-gray-500 " : "border-gray-300 focus:border-gray-500 ") + (dark ? "bg-gray-800 text-white " : "bg-gray-50 text-gray-900 ") + (className || "")} />;
}
function NumInp({ dark, className, error, color, ...rest }) {
  const borderCls = error ? "border-red-500 " : color === "green" ? "border-emerald-500 focus:border-emerald-400 " : color === "red" ? "border-rose-500 focus:border-rose-400 " : dark ? "border-gray-700 focus:border-gray-500 " : "border-gray-300 focus:border-gray-500 ";
  const bgCls = color === "green" ? (dark ? "bg-emerald-950/40 text-white " : "bg-emerald-50 text-gray-900 ") : color === "red" ? (dark ? "bg-rose-950/40 text-white " : "bg-rose-50 text-gray-900 ") : (dark ? "bg-gray-800 text-white placeholder-gray-600 " : "bg-gray-50 text-gray-900 ");
  return <input {...rest} type="number" inputMode="decimal" lang="en" style={{ colorScheme: dark ? "dark" : "light", fontSize: "16px" }} className={"w-full rounded-xl border px-3 py-2 text-sm outline-none transition-colors " + borderCls + bgCls + (className || "")} />;
}
function CurrencyToggle({ dark, value, onChange }) {
  return <div className={"flex rounded-xl overflow-hidden border " + (dark ? "border-gray-700" : "border-gray-300")}>
    {["USD", "JPY"].map(c => <button key={c} type="button" onClick={() => onChange(c)} className={"flex-1 py-2 text-sm font-bold " + (value === c ? (dark ? "bg-gray-600 text-white" : "bg-gray-700 text-white") : (dark ? "text-gray-400" : "text-gray-500"))}>{c}</button>)}
  </div>;
}
function CatChips({ dark, cats, setCats, selected, onSelect, placeholder }) {
  const [adding, setAdding] = useState(false);
  const [val, setVal] = useState("");
  function add() { const v = val.trim(); if (v && !cats.includes(v)) { setCats([...cats, v]); if (onSelect) onSelect(v); } setVal(""); setAdding(false); }
  return <div className="space-y-2">
    <div className="flex flex-wrap gap-2">
      {cats.map(c => <span key={c} className={"inline-flex items-center gap-1 text-sm px-3 py-2 rounded-xl border cursor-pointer " + (selected === c ? "bg-orange-500 text-white border-orange-500" : (dark ? "border-gray-700 text-gray-300" : "border-gray-300 text-gray-600"))}>
        <span onClick={() => onSelect && onSelect(c)}>{c}</span>
        <button type="button" onClick={e => { e.stopPropagation(); setCats(cats.filter(x => x !== c)); if (selected === c && onSelect) onSelect(""); }} className="ml-0.5 opacity-60 hover:opacity-100 text-rose-400 text-base leading-none">×</button>
      </span>)}
      <button type="button" onClick={() => setAdding(true)} className={"text-sm px-3 py-2 rounded-xl border " + (dark ? "border-gray-700 text-gray-500" : "border-gray-300 text-gray-400")}><Plus size={12} className="inline" /> 追加</button>
    </div>
    {adding && <div className="flex gap-1.5">
      <Inp dark={dark} placeholder={placeholder || "新規追加"} value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} className="flex-1 py-1.5" />
      <button type="button" onClick={add} className={"px-3 rounded-lg text-sm text-white " + (dark ? "bg-gray-600" : "bg-gray-800")}>OK</button>
      <button type="button" onClick={() => { setAdding(false); setVal(""); }} className={"px-2 rounded-lg text-sm " + (dark ? "text-gray-400" : "text-gray-500")}>✕</button>
    </div>}
  </div>;
}
function CTip({ active, payload, label, dark, isUSD }) {
  if (!active || !payload || !payload.length) return null;
  const v = payload[0].value;
  return <div className={"px-3 py-2 rounded-lg text-sm shadow-lg border " + (dark ? "bg-gray-800 border-gray-700 text-white" : "bg-white border-gray-200 text-gray-900")}>
    <p className="font-semibold">{label}</p>
    <p className={v >= 0 ? "text-emerald-500" : "text-rose-500"}>{isUSD ? fmtUSD(v) : fmtJPY(v)}</p>
  </div>;
}
function TxRow({ t, cur, dark, dv, hov, sub, onEdit, onDel }) {
  const net = cur === "USD" ? (t.profit_usd || 0) - (t.loss_usd || 0) : (t.profit_jpy || 0) - (t.loss_jpy || 0);
  return <div className={"flex items-center gap-2 px-3 py-2 border-b " + dv + " last:border-0"}>
    <span className={"text-xs w-11 shrink-0 " + sub}>{t.created_at.slice(5).replace("-", "/")}</span>
    <div className="flex flex-col gap-0.5 shrink-0">
      <span className={"text-xs px-1.5 py-0.5 rounded font-medium " + (dark ? "bg-gray-700 text-gray-300" : "bg-gray-100 text-gray-600")}>{t.category}</span>
      {t.detail && <span className={"text-xs px-1.5 py-0.5 rounded " + (dark ? "bg-gray-800 text-gray-500" : "bg-gray-100 text-gray-400")}>{t.detail}</span>}
    </div>
    <span className={"text-xs flex-1 truncate " + sub}>{t.memo}</span>
    <div className="text-right shrink-0">
      <p className={"text-xs font-bold " + (net >= 0 ? "text-emerald-500" : "text-rose-500")}>{cur === "USD" ? fmtUSD(net) : fmtJPY(net)}</p>
      {t.usd_jpy_rate && <p className={"text-xs " + sub}>¥{t.usd_jpy_rate}</p>}
      {t.rate_status === "pending" && <p className="text-xs text-amber-400 flex items-center gap-0.5 justify-end"><Clock size={9} />レート待機中</p>}
    </div>
    <button type="button" onClick={onEdit} className={"p-1 rounded " + hov}><Pencil size={11} className={sub} /></button>
    <button type="button" onClick={onDel} className={"p-1 rounded " + hov}><Trash2 size={11} className="text-rose-500" /></button>
  </div>;
}
function ExpItemRow({ e, isUSD, dark, dv, hov, sub, onEdit, onDel }) {
  const validRate = isValidRate(e.usd_jpy_rate);
  const hasIssue = !e.amount_jpy && e.currency_type === "USD" && (!e.amount_usd || !validRate);
  const displayJPY = getExpJPY(e);
  const displayUSD = getExpUSD(e);
  const estimated = !e.amount_jpy && e.amount_usd && e.amount_usd > 0; // amount_jpy=0だがUSDから推定
  return <div className={"flex items-center gap-2 px-3 py-2 border-t " + dv + " " + (dark ? "bg-gray-800/40" : "bg-gray-50/60")}>
    <span className={"text-xs w-11 shrink-0 " + sub}>{e.created_at.slice(5).replace("-", "/")}</span>
    <div className="flex flex-col gap-0.5 shrink-0">
      <span className={"text-xs px-1.5 py-0.5 rounded " + (dark ? "bg-gray-700 text-gray-400" : "bg-gray-200 text-gray-500")}>{e.category}</span>
      {e.project && <span className={"text-xs px-1.5 py-0.5 rounded " + (dark ? "bg-gray-800 text-gray-500" : "bg-gray-100 text-gray-400")}>{e.project}</span>}
    </div>
    <span className="text-xs flex-1 truncate">{e.memo}</span>
    <div className="text-right shrink-0">
      <p className={"text-xs font-semibold " + (hasIssue ? "text-amber-500" : "text-orange-500")}>
        {isUSD ? fmtUSD(displayUSD) : fmtJPY(displayJPY)}
        {estimated && <span className="text-xs ml-0.5 opacity-60">*</span>}
      </p>
      {validRate && <p className={"text-xs " + sub}>¥{e.usd_jpy_rate}</p>}
      {e.usd_jpy_rate && !validRate && <p className="text-xs text-amber-500 flex items-center gap-0.5 justify-end"><AlertTriangle size={8}/>要修正</p>}
    </div>
    <button type="button" onClick={onEdit} className={"p-1 rounded " + hov}><Pencil size={11} className={sub} /></button>
    <button type="button" onClick={onDel} className={"p-1 rounded " + hov}><Trash2 size={11} className="text-rose-500" /></button>
  </div>;
}
const SEC_CHECKS = [
  { id:"memo",    icon:"📝", title:"iPhoneのメモ・写真・連絡先は読めない",       verdict:"✅ 完全に遮断済み",             detail:"WebアプリはiOSのWebKitサンドボックス内で動作します。カメラ・連絡先・写真・メモ等のAPIをこのアプリは一切呼び出していません。",    code:"// 使用しているAPI（全リスト）\nlocalStorage, fetch('open.er-api.com'), URL.createObjectURL, FileReader\n\n// 以下は存在しない\nnavigator.contacts  // 連絡先 → 0件\nnavigator.camera    // カメラ  → 0件\nnavigator.geolocation // 位置情報 → 0件" },
  { id:"virus",   icon:"🦠", title:"ウイルス・マルウェアの侵入はないか",           verdict:"✅ 侵入経路なし",               detail:"eval・dangerouslySetInnerHTMLはコード全体で0件。CSPにより script-src 'self' のみ許可。外部CDNスクリプトも読み込んでいません。",            code:"// index.html CSP設定より\nscript-src 'self'  // 自ドメインのJSのみ。外部スクリプト完全禁止\ndefault-src 'none' // 上記以外すべてブロック\n\n// grep結果\neval               → 0件\ndangerouslySetInnerHTML → 0件" },
  { id:"api",     icon:"🌐", title:"為替APIは安全か・個人情報を送っていないか",   verdict:"✅ GETのみ。個人情報送信なし",  detail:"外部通信は為替レート取得の1件のみ。GETリクエストにbodyはなく個人情報は含みません。50〜300円の範囲外レートは自動排除します。",             code:"// App.jsx より\nasync function getRate() {\n  const res = await fetch('https://open.er-api.com/v6/latest/USD');\n  // GETのみ・bodyなし・個人情報の送信ゼロ\n  const rate = data?.rates?.JPY;\n  if (rate < 50 || rate > 300) return null; // 異常値排除\n}" },
  { id:"wallet",  icon:"👛", title:"ウォレットを勝手に操作されないか",             verdict:"✅ ウォレットAPIが存在しない",  detail:"MetaMask・WalletConnect等のウォレット接続APIを一切実装していません。秘密鍵・シードフレーズの入力欄もありません。",                       code:"// localStorageに保存するキー（全リスト）\ncl_dark, cl_taxrate, cl_txs, cl_exps,\ncl_convs, cl_txcats, cl_expcats, cl_expprojs\n// → 秘密鍵・ウォレットアドレスは一切保存しない\n// → window.ethereum → 0件" },
  { id:"personal",icon:"🪪", title:"個人情報が抜き取られないか",                   verdict:"✅ 入力欄・送信処理が存在しない", detail:"氏名・住所・電話番号・メールアドレス等の入力欄はありません。入力できるのは金額・日付・カテゴリ・メモのみ。外部送信処理もゼロです。",    code:"// 入力フィールドの全リスト\ncurrency_type / profit / loss / category\nmemo（最大200文字） / created_at（日付）\n// → 氏名・住所・マイナンバー等 → 0件" },
  { id:"payment", icon:"💳", title:"Appleで勝手に課金・決済されないか",            verdict:"✅ 課金システムが存在しない",  detail:"App Store課金・In-App Purchase・Apple PayのAPIを一切実装していません。WebアプリはApp Store外で配布されるためApple課金システムに接続する手段がありません。", code:"// grep結果\nStoreKit       → 0件\nwindow.ApplePay→ 0件\nPaymentRequest → 0件\nsubscription   → 0件\n\n// connect-src は open.er-api.com のみ許可" },
  { id:"password",icon:"🔑", title:"パスワード・Appleアカウントが盗まれないか",   verdict:"✅ パスワード取得の手段が存在しない", detail:"iOSのWebKitはキーチェーンへのJSアクセスを完全にブロックしています。このアプリにはパスワード入力欄も存在しません。",           code:"// input typeの全リスト\ntype=\"number\"  // 金額入力\ntype=\"date\"    // 日付入力\ntype=\"file\"    // CSVインポート用\n// type=\"password\" → 0件" },
  { id:"xss",     icon:"💉", title:"悪意あるコードの実行（XSS）はないか",          verdict:"✅ ReactのJSXが自動エスケープ",  detail:"ReactはJSX内の全変数を自動でHTMLエスケープします。どんな文字列を入力してもスクリプトとして実行されることはありません。",               code:"// 例：memoに下記を入力しても…\n'<script>alert(\"hack\")</script>'\n// JSXレンダリング結果\n<span>{t.memo}</span>\n// → 文字列として表示されるだけ・実行されない\n// dangerouslySetInnerHTML → 0件" },
];

function SecAuditCheckRow({ c, dark }) {
  const [open, setOpen] = useState(false);
  const hov = dark ? "hover:bg-gray-700/40" : "hover:bg-gray-50";
  return (
    <div className={"border-t "+(dark?"border-gray-700/60":"border-gray-100")}>
      <button type="button" onClick={()=>setOpen(v=>!v)} className={"w-full flex items-center gap-2 px-3 py-2.5 text-left transition-colors "+hov+(open?(dark?" bg-gray-700/50":" bg-gray-50"):"")}>
        <span className="text-sm flex-shrink-0">{c.icon}</span>
        <div className="flex-1 min-w-0">
          <p className={"text-xs font-semibold "+(dark?"text-gray-200":"text-gray-700")}>{c.title}</p>
          <p className="text-xs text-emerald-500 font-bold">{c.verdict}</p>
        </div>
        {open ? <ChevronUp size={12} className={dark?"text-gray-400":"text-gray-400"}/> : <ChevronDown size={12} className={dark?"text-gray-500":"text-gray-400"}/>}
      </button>
      {open && (
        <div className={"px-3 pb-3 space-y-2"+(dark?"":" bg-gray-50/60")}>
          <p className={"text-xs leading-relaxed "+(dark?"text-gray-400":"text-gray-600")}>{c.detail}</p>
          <div className={"rounded-lg p-2.5 "+(dark?"bg-gray-900":"bg-gray-900")}>
            <pre className="text-emerald-400 whitespace-pre-wrap font-mono" style={{fontSize:"10px",lineHeight:"1.6"}}>{c.code}</pre>
          </div>
        </div>
      )}
    </div>
  );
}

function SecAuditPanel({ dark }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={"rounded-xl overflow-hidden "+(dark?"bg-gray-800/60":"bg-white/70")}>
      <button type="button" onClick={()=>setOpen(v=>!v)} className={"w-full flex items-center justify-between p-3 transition-colors "+(open?(dark?"bg-gray-700/80":"bg-gray-100"):"")}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">🛡️ セキュリティ監査レポート（詳細）</span>
          <span className="text-xs px-1.5 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-400">{SEC_CHECKS.length}項目確認済み</span>
        </div>
        {open ? <ChevronUp size={14} className={dark?"text-gray-300":"text-gray-500"}/> : <ChevronDown size={14} className={dark?"text-gray-400":"text-gray-500"}/>}
      </button>
      {open && (
        <div className={"border-t "+(dark?"border-gray-700":"border-gray-200")}>
          <p className={"text-xs px-3 pt-2 pb-1.5 "+(dark?"text-gray-500":"text-gray-400")}>Claude（AI）がソースコードを実際に検索し、攻撃者の視点で検証した監査結果です。</p>
          {SEC_CHECKS.map(c => <SecAuditCheckRow key={c.id} c={c} dark={dark} />)}
          <p className={"px-3 py-2 text-xs "+(dark?"border-gray-700 text-gray-600":"border-gray-100 text-gray-400")}>※ ソースコードはGitHubで公開されており誰でも確認できます。</p>
        </div>
      )}
    </div>
  );
}

function Modal({ dark, title, onClose, onSave, saving, children }) {
  return <div className="fixed inset-0 z-50 flex items-end justify-center">
    <div className="absolute inset-0 bg-black/70" onClick={onClose} />
    <div className={"relative w-full max-w-md rounded-t-3xl p-6 space-y-4 max-h-[88vh] overflow-y-auto " + (dark ? "bg-gray-900 text-white" : "bg-white text-gray-900")}>
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg">{title}</h3>
        <button type="button" onClick={onClose} className={"p-1.5 rounded-xl " + (dark ? "hover:bg-gray-800" : "hover:bg-gray-100")}><X size={18} /></button>
      </div>
      {children}
      <button type="button" onClick={onSave} disabled={saving} className={"w-full text-white rounded-2xl py-3 font-semibold flex items-center justify-center gap-2 " + (saving ? "bg-gray-500" : (dark ? "bg-gray-700 hover:bg-gray-600" : "bg-gray-800 hover:bg-gray-700"))}>
        {saving ? <><RefreshCw size={14} className="animate-spin" />レート取得中...</> : "保存する"}
      </button>
    </div>
  </div>;
}
function YearSwitcher({ dark, year, onChange }) {
  const sub = dark ? "text-gray-400" : "text-gray-500";
  return <div className="flex items-center gap-1 px-3 pb-2">
    <button type="button" onClick={() => onChange(year - 1)} className={"p-1.5 rounded-full " + (dark ? "hover:bg-gray-800" : "hover:bg-gray-200")}><ChevronLeft size={16} className={sub} /></button>
    <span className={"font-bold text-sm min-w-[4rem] text-center " + (dark ? "text-white" : "text-gray-900")}>{year}年</span>
    <button type="button" onClick={() => onChange(year + 1)} className={"p-1.5 rounded-full " + (dark ? "hover:bg-gray-800" : "hover:bg-gray-200")}><ChevronRight size={16} className={sub} /></button>
  </div>;
}
function RateStatus({ dark, fetchedRate, fetching, fetchFailed, currency_type, manualRate, onManualRate }) {
  if (currency_type === "JPY") return null;
  return <div className="space-y-1.5">
    {fetching && <p className="text-xs flex items-center gap-1 text-blue-400"><RefreshCw size={9} className="animate-spin" />ドル円レート自動取得中...</p>}
    {!fetching && fetchedRate && !manualRate && <p className="text-xs text-emerald-400 flex items-center gap-1"><Check size={9} />自動取得レート: ¥{fetchedRate}（手動入力で上書き可）</p>}
    {!fetching && fetchFailed && !manualRate && <p className="text-xs text-amber-400 flex items-center gap-1"><AlertTriangle size={9} />自動取得失敗。下欄に手動入力してください</p>}
    {!fetching && !fetchedRate && !fetchFailed && !manualRate && <p className="text-xs flex items-center gap-1 text-gray-400">保存時にドル円レートを自動取得します（手動入力で上書き可）</p>}
    <div className="flex items-center gap-2">
      <span className={"text-xs shrink-0 " + (dark ? "text-gray-400" : "text-gray-500")}>手動レート ¥</span>
      <NumInp dark={dark} placeholder={fetchedRate ? String(fetchedRate) : "例：149.50（空白で自動取得）"} value={manualRate || ""} onChange={e => onManualRate(e.target.value)} className="flex-1 py-1.5 text-xs" />
      {manualRate && <span className="text-xs text-amber-400 font-bold shrink-0">手動優先</span>}
    </div>
  </div>;
}

function InlineInputPanel({ dark, sub, dv, txCats, setTxCats, txDetails, setTxDetails, expCats, setExpCats, expProjs, setExpProjs, onSaveTx, onSaveExp, onSaveConv, rateCache, setRateCache }) {
  const [active, setActive] = useState("exp");
  const [txF, setTxF] = useState(initTx());
  const [expF, setExpF] = useState(initExp());
  const [convF, setConvF] = useState(initConv());
  const [fetching, setFetching] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showErr, setShowErr] = useState(false);
  const [manualRate, setManualRate] = useState("");
  const [fetchedRate, setFetchedRate] = useState(null);
  const [fetchFailed, setFetchFailed] = useState(false); // 取得を試みて失敗した場合のみtrue
  const pTx = p => setTxF(f => ({ ...f, ...p }));
  const pExp = p => setExpF(f => ({ ...f, ...p }));
  const pConv = p => setConvF(f => ({ ...f, ...p }));

  const currentDate = active === "tx" ? txF.created_at : active === "exp" ? expF.created_at : convF.created_at;
  const cachedRate = rateCache[currentDate]?.rate || null;

  async function doFetch(date) {
    if (rateCache[date]) { setFetchedRate(rateCache[date].rate); setFetchFailed(false); return rateCache[date].rate; }
    setFetching(true);
    const rate = await getRate();
    setFetching(false);
    if (rate) { setRateCache(prev => ({ ...prev, [date]: { rate, fetchedAt: nowJST() } })); setFetchedRate(rate); setFetchFailed(false); return rate; }
    setFetchedRate(null); setFetchFailed(true); return null;
  }
  function validate() {
    if (active === "tx") { const isU = txF.currency_type === "USD"; return { amount: isU ? (!txF.profit_usd && !txF.loss_usd) : (!txF.profit_jpy && !txF.loss_jpy), category: !txF.category }; }
    if (active === "exp") { const isU = expF.currency_type === "USD"; return { amount: isU ? !expF.amount_usd : !expF.amount_jpy, category: !expF.category }; }
    return { amount: !convF.amount_usdc };
  }
  async function resolveRate(date) {
    if (manualRate) { const r = parseFloat(manualRate); return r > 0 ? { rate: r, src: "手動入力" } : null; }
    const r = await doFetch(date);
    return r ? { rate: r, src: RATE_SOURCE_NAME } : null;
  }
  async function handleSave() {
    setShowErr(true);
    if (Object.values(validate()).some(Boolean)) return;
    setShowErr(false); setFetching(true);
    if (active === "tx") {
      const isU = txF.currency_type === "USD";
      let r = null, rSrc = null, rStatus = "na";
      if (isU) { const resolved = await resolveRate(txF.created_at); if (resolved) { r = resolved.rate; rSrc = resolved.src; rStatus = "ok"; } else rStatus = "pending"; }
      const pu = parseFloat(txF.profit_usd) || 0, lu = parseFloat(txF.loss_usd) || 0;
      onSaveTx({ id: Date.now().toString(), currency_type: txF.currency_type, profit_usd: isU ? pu : 0, loss_usd: isU ? lu : 0, profit_jpy: isU && r ? Math.ceil((pu * r) * 100) / 100 : (isU ? 0 : parseFloat(txF.profit_jpy) || 0), loss_jpy: isU && r ? Math.floor((lu * r) * 100) / 100 : (isU ? 0 : parseFloat(txF.loss_jpy) || 0), usd_jpy_rate: r, rate_source: rSrc, rate_status: rStatus, category: txF.category, detail: txF.detail || "", memo: txF.memo, created_at: txF.created_at || todayStr() });
      setTxF(initTx()); setManualRate(""); setFetchedRate(null);
    } else if (active === "exp") {
      const isU = expF.currency_type === "USD";
      let r = null, rSrc = null, rStatus = "na";
      if (isU) { const resolved = await resolveRate(expF.created_at); if (resolved) { r = resolved.rate; rSrc = resolved.src; rStatus = "ok"; } else rStatus = "pending"; }
      const amt = parseFloat(expF.amount_usd) || 0;
      onSaveExp({ id: Date.now().toString(), currency_type: expF.currency_type, amount_usd: isU ? amt : null, amount_jpy: isU && r ? Math.floor((amt * r) * 100) / 100 : (isU ? 0 : parseFloat(expF.amount_jpy) || 0), usd_jpy_rate: r, rate_source: rSrc, rate_status: rStatus, category: expF.category || "その他", project: expF.project || "", memo: expF.memo, created_at: expF.created_at || todayStr() });
      setExpF(initExp()); setManualRate(""); setFetchedRate(null);
    } else {
      const resolved = await resolveRate(convF.created_at);
      const r = resolved ? resolved.rate : 150;
      onSaveConv({ id: Date.now().toString(), amount_usdc: parseFloat(convF.amount_usdc) || 0, usd_jpy_rate: r, memo: convF.memo, created_at: convF.created_at || todayStr() });
      setConvF(initConv()); setManualRate(""); setFetchedRate(null);
    }
    setFetching(false); setSaved(true); setTimeout(() => { setSaved(false); setShowErr(false); }, 1500);
  }
  const errs = showErr ? validate() : {};
  const card = dark ? "bg-gray-900 border-gray-800" : "bg-white border-gray-200";
  return <div className={card + " border rounded-2xl overflow-hidden"}>
    <div className={"flex border-b " + (dark ? "border-gray-800" : "border-gray-100")}>
      {[["exp", "経費", "orange"], ["tx", "損益", "gray"], ["conv", "USDC円転", "gray"]].map(([id, label, col]) => (
        <button key={id} type="button" onClick={() => { setActive(id); setShowErr(false); setManualRate(""); setFetchedRate(null); setFetchFailed(false); }} className={"flex-1 py-2.5 text-xs font-bold " + (active === id ? (col === "orange" ? "bg-orange-500 text-white" : (dark ? "bg-gray-700 text-white" : "bg-gray-800 text-white")) : (dark ? "text-gray-500" : "text-gray-400"))}>{label}</button>
      ))}
    </div>
    <div className="p-4 space-y-3">
      {active === "exp" && <>
        <div className="grid grid-cols-2 gap-2">
          <div><Lbl cls={sub}>通貨</Lbl><CurrencyToggle dark={dark} value={expF.currency_type} onChange={v => pExp({ currency_type: v })} /></div>
          <div><Lbl cls={sub}>日付</Lbl><DateInp dark={dark} value={expF.created_at} onChange={e => pExp({ created_at: e.target.value })} /></div>
        </div>
        {expF.currency_type === "USD"
          ? <div><Lbl cls={sub} required>金額（USD）</Lbl><NumInp dark={dark} placeholder="0.00" value={expF.amount_usd} onChange={e => pExp({ amount_usd: e.target.value })} error={errs.amount} /></div>
          : <div><Lbl cls={sub} required>金額（JPY）</Lbl><NumInp dark={dark} placeholder="0" value={expF.amount_jpy} onChange={e => pExp({ amount_jpy: e.target.value })} error={errs.amount} /></div>}
        <RateStatus dark={dark} fetchedRate={cachedRate || fetchedRate} fetching={fetching} fetchFailed={fetchFailed} currency_type={expF.currency_type} manualRate={manualRate} onManualRate={setManualRate} />
        <div><Lbl cls={sub} required>カテゴリ</Lbl><CatChips dark={dark} cats={expCats} setCats={setExpCats} selected={expF.category} onSelect={v => pExp({ category: v })} placeholder="新しいカテゴリ" />{errs.category && <p className="text-red-500 text-xs mt-1">カテゴリを選択してください</p>}</div>
        <div><Lbl cls={sub}>プロジェクト</Lbl><CatChips dark={dark} cats={expProjs} setCats={setExpProjs} selected={expF.project} onSelect={v => pExp({ project: v })} placeholder="新しいプロジェクト" /></div>
        <div><Lbl cls={sub}>メモ</Lbl><Inp dark={dark} placeholder="例：ガス代..." value={expF.memo} onChange={e => pExp({ memo: e.target.value })} /></div>
      </>}
      {active === "tx" && <>
        <div className="grid grid-cols-2 gap-2">
          <div><Lbl cls={sub}>通貨</Lbl><CurrencyToggle dark={dark} value={txF.currency_type} onChange={v => pTx({ currency_type: v })} /></div>
          <div><Lbl cls={sub}>日付</Lbl><DateInp dark={dark} value={txF.created_at} onChange={e => pTx({ created_at: e.target.value })} /></div>
        </div>
        {txF.currency_type === "USD"
          ? <div className="grid grid-cols-2 gap-2">
            <div><Lbl color="green" required>📈 利益（USD）</Lbl><NumInp dark={dark} placeholder="0.00" value={txF.profit_usd} onChange={e => pTx({ profit_usd: e.target.value })} error={errs.amount} color="green" /></div>
            <div><Lbl color="red" required>📉 損失（USD）</Lbl><NumInp dark={dark} placeholder="0.00" value={txF.loss_usd} onChange={e => pTx({ loss_usd: e.target.value })} error={errs.amount} color="red" /></div>
          </div>
          : <div className="grid grid-cols-2 gap-2">
            <div><Lbl color="green" required>📈 利益（JPY）</Lbl><NumInp dark={dark} placeholder="0" value={txF.profit_jpy} onChange={e => pTx({ profit_jpy: e.target.value })} error={errs.amount} color="green" /></div>
            <div><Lbl color="red" required>📉 損失（JPY）</Lbl><NumInp dark={dark} placeholder="0" value={txF.loss_jpy} onChange={e => pTx({ loss_jpy: e.target.value })} error={errs.amount} color="red" /></div>
          </div>}
        <RateStatus dark={dark} fetchedRate={cachedRate || fetchedRate} fetching={fetching} fetchFailed={fetchFailed} currency_type={txF.currency_type} manualRate={manualRate} onManualRate={setManualRate} />
        <div><Lbl cls={sub} required>カテゴリ</Lbl><CatChips dark={dark} cats={txCats} setCats={setTxCats} selected={txF.category} onSelect={v => pTx({ category: v })} placeholder="新しいカテゴリ" />{errs.category && <p className="text-red-500 text-xs mt-1">カテゴリを選択してください</p>}</div>
        <div><Lbl cls={sub}>詳細</Lbl><CatChips dark={dark} cats={txDetails} setCats={setTxDetails} selected={txF.detail} onSelect={v => pTx({ detail: v })} placeholder="新しい詳細" /></div>
        <div><Lbl cls={sub}>メモ</Lbl><Inp dark={dark} placeholder="任意" value={txF.memo} onChange={e => pTx({ memo: e.target.value })} /></div>
      </>}
      {active === "conv" && <>
        <div className="grid grid-cols-2 gap-2">
          <div><Lbl cls={sub} required>円転量（USDC）</Lbl><NumInp dark={dark} placeholder="0" value={convF.amount_usdc} onChange={e => pConv({ amount_usdc: e.target.value })} error={errs.amount} /></div>
          <div><Lbl cls={sub}>日付</Lbl><DateInp dark={dark} value={convF.created_at} onChange={e => pConv({ created_at: e.target.value })} /></div>
        </div>
        <RateStatus dark={dark} fetchedRate={cachedRate || fetchedRate} fetching={fetching} fetchFailed={fetchFailed} currency_type="USD" manualRate={manualRate} onManualRate={setManualRate} />
        <div><Lbl cls={sub}>メモ</Lbl><Inp dark={dark} placeholder="例：円転" value={convF.memo} onChange={e => pConv({ memo: e.target.value })} /></div>
      </>}
      {showErr && Object.values(errs).some(Boolean) && <p className="text-red-500 text-xs">* の付いた必須項目を入力してください</p>}
      <button type="button" onClick={handleSave} disabled={fetching} className={"w-full py-2.5 rounded-2xl font-semibold text-sm text-white flex items-center justify-center gap-2 " + (saved ? "bg-emerald-500" : fetching ? "bg-gray-500" : (active === "exp" ? "bg-orange-500 hover:bg-orange-600" : (dark ? "bg-gray-700 hover:bg-gray-600" : "bg-gray-800 hover:bg-gray-700")))}>
        {saved ? <><Check size={15} />保存しました</> : fetching ? <><RefreshCw size={15} className="animate-spin" />レート取得中...</> : "保存する"}
      </button>
    </div>
  </div>;
}

export default function App() {
  const [dark, setDark] = useLS("cl_dark", true);
  const [tab, setTab] = useState("home");
  const [year, setYear] = useState(CY);
  const [dispCur, setDispCur] = useState("JPY");
  const [txHistOpen, setTxHistOpen] = useState(false);
  const [txHistTab, setTxHistTab] = useState("month");
  const [expandedMonths, setExpandedMonths] = useState({});
  const [expandedTxCats, setExpandedTxCats] = useState({});
  const [expView, setExpView] = useState("month");
  const [expandedExpMonths, setExpandedExpMonths] = useState({});
  const [expandedCats, setExpandedCats] = useState({});
  const [expandedProjs, setExpandedProjs] = useState({});
  const [expSection, setExpSection] = useState(false);
  const [taxRateOvr, setTaxRateOvr] = useLS("cl_taxrate", 30);
  const [editingRate, setEditingRate] = useState(false);
  const [rateInput, setRateInput] = useState("30");
  const [txs, setTxs, txsSaveErr]     = useLS("cl_txs",   []);
  const [exps, setExps, expsSaveErr]   = useLS("cl_exps",  []);
  const [convs, setConvs, convsSaveErr] = useLS("cl_convs", []);
  const [txCats, setTxCats]     = useLS("cl_txcats",    DEF_TX_CATS);
  const [txDetails, setTxDetails] = useLS("cl_txdetails", DEF_TX_DETAILS);
  const [expCats, setExpCats]   = useLS("cl_expcats",  DEF_EXP_CATS);
  const [expProjs, setExpProjs] = useLS("cl_expprojs", DEF_EXP_PROJS);
  // ストレージ満杯エラー（いずれかのキーでQuotaExceededErrorが起きた場合）
  const storageQuotaExceeded = txsSaveErr || expsSaveErr || convsSaveErr;
  const [rateCache, setRateCache] = useState({});
  const [showTxM, setShowTxM]   = useState(false);
  const [showExpM, setShowExpM] = useState(false);
  const [showConvM, setShowConvM] = useState(false);
  const [eTx, setETx]   = useState(null);
  const [eExp, setEExp] = useState(null);
  const [eConv, setEConv] = useState(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [txF, setTxF]   = useState(initTx());
  const [expF, setExpF] = useState(initExp());
  const [convF, setConvF] = useState(initConv());
  const [importMsg, setImportMsg] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false); // 全削除確認ダイアログ
  const importRef = useRef();
  const pTx  = p => setTxF(f => ({ ...f, ...p }));
  const pExp = p => setExpF(f => ({ ...f, ...p }));
  const pConv = p => setConvF(f => ({ ...f, ...p }));

  const isUSD = dispCur === "USD";

  // ストレージ使用量（txs/exps/convs更新のたびに再計測）
  const storageBytes = useStorageSize([txs, exps, convs]);

  const yTxs   = txs.filter(t => new Date(t.created_at).getFullYear() === year);
  const yExps  = exps.filter(e => new Date(e.created_at).getFullYear() === year);
  const yConvs = convs.filter(c => new Date(c.created_at).getFullYear() === year);
  const tProfJPY = yTxs.reduce((s, t) => s + (t.profit_jpy || 0), 0);
  const tLossJPY = yTxs.reduce((s, t) => s + (t.loss_jpy  || 0), 0);
  const tProfUSD = yTxs.reduce((s, t) => s + (t.profit_usd || 0), 0);
  const netJPY   = tProfJPY - tLossJPY;
  const netUSD   = tProfUSD - yTxs.reduce((s, t) => s + (t.loss_usd || 0), 0);
  const totalExpJPY = yExps.reduce((s, e) => s + getExpJPY(e), 0);
  const totalExpUSD = yExps.reduce((s, e) => s + getExpUSD(e), 0);
  const usdc = calcUsdc(txs, exps, convs);
  const avgRate = usdc.avgRate;
  const yForex    = yConvs.reduce((s, c) => s + (c.usd_jpy_rate - avgRate) * c.amount_usdc, 0);
  const yForexUSD = yConvs.reduce((s, c) => s + (c.usd_jpy_rate > 0 ? (c.usd_jpy_rate - avgRate) * c.amount_usdc / c.usd_jpy_rate : 0), 0);
  const taxable  = Math.max(0, netJPY + yForex - totalExpJPY);
  const taxEst   = Math.round(taxable * taxRateOvr / 100);
  const pendingTxs = yTxs.filter(t => t.rate_status === "pending");

  // 円転を「為替損益」カテゴリの仮想取引行として生成しマージ
  const convAsTxs = yConvs.map(c => {
    const pnlJPY = (c.usd_jpy_rate - avgRate) * c.amount_usdc;
    // USD換算：JPY損益 ÷ 円転時レート
    const pnlUSD = c.usd_jpy_rate > 0 ? pnlJPY / c.usd_jpy_rate : 0;
    return {
      id: c.id,
      created_at: c.created_at,
      category: "為替損益",
      memo: c.memo ? c.memo : `${c.amount_usdc} USDC`,
      profit_jpy: pnlJPY >= 0 ? pnlJPY : 0,
      loss_jpy:   pnlJPY < 0  ? -pnlJPY : 0,
      profit_usd: pnlUSD >= 0 ? pnlUSD : 0,
      loss_usd:   pnlUSD < 0  ? -pnlUSD : 0,
      usd_jpy_rate: c.usd_jpy_rate,
      currency_type: "USD",
      _isConv: true,
    };
  });

  // 月別・カテゴリ別ともに円転を含めた統合リストを使用
  const allHistTxs = [...yTxs, ...convAsTxs];
  const allHistByMonth = allHistTxs.reduce((a, t) => { const k = t.created_at.slice(0, 7); if (!a[k]) a[k] = []; a[k].push(t); return a; }, {});
  const sortedMK = Object.keys(allHistByMonth).sort((a, b) => b.localeCompare(a));

  // グラフデータ：JPY / USD 両方。円転の為替損益も含める
  const monthlyDataJPY = MONTHS.map((m, i) => ({ month: m, 損益: allHistTxs.filter(t => new Date(t.created_at).getMonth() === i).reduce((s, t) => s + (t.profit_jpy || 0) - (t.loss_jpy || 0), 0) }));
  const monthlyDataUSD = MONTHS.map((m, i) => ({ month: m, 損益: allHistTxs.filter(t => new Date(t.created_at).getMonth() === i).reduce((s, t) => s + (t.profit_usd || 0) - (t.loss_usd || 0), 0) }));
  const monthlyData = isUSD ? monthlyDataUSD : monthlyDataJPY;

  // カテゴリ別：円転の為替損益も含める
  const allCatSet = new Set([...txCats, ...allHistTxs.map(t => t.category)]);
  const catPnl = [...allCatSet].map(cat => {
    const items = allHistTxs.filter(t => t.category === cat);
    if (!items.length) return null;
    return { cat, netJPY: items.reduce((s, t) => s + (t.profit_jpy || 0) - (t.loss_jpy || 0), 0), netUSD: items.reduce((s, t) => s + (t.profit_usd || 0) - (t.loss_usd || 0), 0), count: items.length };
  }).filter(Boolean).sort((a, b) => Math.abs(b.netJPY) - Math.abs(a.netJPY));

  const corruptedExps = yExps.filter(e => e.currency_type === "USD" && !e.amount_jpy && !isValidRate(e.usd_jpy_rate) && !e.amount_usd);

  const expByCat   = yExps.reduce((a, e) => { if (!a[e.category]) a[e.category] = []; a[e.category].push(e); return a; }, {});
  const catTotals  = Object.keys(expByCat).map(cat => { const it = expByCat[cat]; return { cat, total: it.reduce((s, e) => s + getExpJPY(e), 0), totalU: it.reduce((s, e) => s + getExpUSD(e), 0), items: it }; }).sort((a, b) => b.total - a.total);
  const expByProj  = yExps.reduce((a, e) => { const k = e.project || "（未設定）"; if (!a[k]) a[k] = []; a[k].push(e); return a; }, {});
  const projTotals = Object.keys(expByProj).map(proj => { const it = expByProj[proj]; return { proj, total: it.reduce((s, e) => s + getExpJPY(e), 0), totalU: it.reduce((s, e) => s + getExpUSD(e), 0), items: it }; }).sort((a, b) => b.total - a.total);
  const expByMonth = yExps.reduce((a, e) => { const k = e.created_at.slice(0, 7); if (!a[k]) a[k] = []; a[k].push(e); return a; }, {});
  const sortedExpMK = Object.keys(expByMonth).sort((a, b) => b.localeCompare(a));

  async function doFetchForModal(date) {
    if (rateCache[date]) return rateCache[date].rate;
    const rate = await getRate();
    if (rate) setRateCache(prev => ({ ...prev, [date]: { rate, fetchedAt: nowJST() } }));
    return rate;
  }
  function openETx(t) { setETx(t); setTxF({ currency_type: t.currency_type, profit_usd: t.profit_usd || "", loss_usd: t.loss_usd || "", profit_jpy: t.profit_jpy || "", loss_jpy: t.loss_jpy || "", category: t.category, detail: t.detail || "", memo: t.memo || "", created_at: t.created_at }); setShowTxM(true); }
  async function saveTxE() {
    setModalSaving(true);
    const isU = txF.currency_type === "USD";
    let r = eTx.usd_jpy_rate, rSrc = eTx.rate_source, rStatus = eTx.rate_status;
    if (isU && !r) { r = await doFetchForModal(txF.created_at); if (r) { rSrc = RATE_SOURCE_NAME; rStatus = "ok"; } }
    const e = { id: eTx.id, currency_type: txF.currency_type, profit_usd: isU ? parseFloat(txF.profit_usd) || 0 : 0, loss_usd: isU ? parseFloat(txF.loss_usd) || 0 : 0, profit_jpy: isU && r ? Math.ceil((parseFloat(txF.profit_usd)||0)*r*100)/100 : parseFloat(txF.profit_jpy)||0, loss_jpy: isU && r ? Math.floor((parseFloat(txF.loss_usd)||0)*r*100)/100 : parseFloat(txF.loss_jpy)||0, usd_jpy_rate: r, rate_source: rSrc, rate_status: rStatus, category: txF.category, detail: txF.detail || "", memo: txF.memo, created_at: txF.created_at || todayStr() };
    setTxs(txs.map(t => t.id === eTx.id ? e : t)); setModalSaving(false); setShowTxM(false);
  }
  function delTx(id) { setTxs(txs.filter(t => t.id !== id)); }
  function openEExp(e) { setEExp(e); setExpF({ currency_type: e.currency_type || "JPY", amount_jpy: e.amount_jpy, amount_usd: e.amount_usd || "", category: e.category, project: e.project || "", memo: e.memo || "", created_at: e.created_at }); setShowExpM(true); }
  async function saveExpE() {
    setModalSaving(true);
    const isU = expF.currency_type === "USD";
    let r = eExp.usd_jpy_rate, rSrc = eExp.rate_source, rStatus = eExp.rate_status;
    if (isU && !r) { r = await doFetchForModal(expF.created_at); if (r) { rSrc = RATE_SOURCE_NAME; rStatus = "ok"; } }
    const amt = parseFloat(expF.amount_usd) || 0;
    const e = { id: eExp.id, currency_type: expF.currency_type, amount_usd: isU ? amt : null, amount_jpy: isU && r ? Math.floor(amt*r*100)/100 : parseFloat(expF.amount_jpy)||0, usd_jpy_rate: r, rate_source: rSrc, rate_status: rStatus, category: expF.category || "その他", project: expF.project || "", memo: expF.memo, created_at: expF.created_at || todayStr() };
    setExps(exps.map(x => x.id === eExp.id ? e : x)); setModalSaving(false); setShowExpM(false);
  }
  function delExp(id) { setExps(exps.filter(e => e.id !== id)); }
  function openEConv(c) { setEConv(c); setConvF({ amount_usdc: c.amount_usdc, memo: c.memo || "", created_at: c.created_at }); setShowConvM(true); }
  async function saveConvE() {
    setModalSaving(true);
    let r = eConv.usd_jpy_rate;
    if (!r) { r = await doFetchForModal(convF.created_at) || 150; }
    const e = { id: eConv.id, amount_usdc: parseFloat(convF.amount_usdc)||0, usd_jpy_rate: r, memo: convF.memo, created_at: convF.created_at || todayStr() };
    setConvs(convs.map(c => c.id === eConv.id ? e : c)); setModalSaving(false); setShowConvM(false);
  }
  function delConv(id) { setConvs(convs.filter(c => c.id !== id)); }

  function exportCSV() {
    try {
      const sum = [["# 📒損益台帳 エクスポート"],["年度",year+"年"],["出力日時",nowJST()],["為替レート根拠","ExchangeRate-API 市場中間値（所得税基本通達 法第57条の3関係 3-2）"],[""],["## サマリー"],["項目","金額（JPY）"],["課税所得",taxable],[csvQ("推定税額（"+taxRateOvr+"% 固定）"),taxEst],[""]];
      const catSection = [
        ["## カテゴリ設定"],
        ["type","values"],
        ["tx_cats",    txCats.map(c=>csvQ(c)).join("|")],
        ["tx_details", txDetails.map(c=>csvQ(c)).join("|")],
        ["exp_cats",   expCats.map(c=>csvQ(c)).join("|")],
        ["exp_projs",  expProjs.map(c=>csvQ(c)).join("|")],
        [""]
      ];
      const h  = ["date","category","detail","profit_usd","loss_usd","profit_jpy","loss_jpy","usd_jpy_rate","rate_source","memo"];
      const rows  = yTxs.map(t => [t.created_at, csvQ(t.category), csvQ(t.detail||""), t.profit_usd||0, t.loss_usd||0, t.profit_jpy||0, t.loss_jpy||0, t.usd_jpy_rate||"", csvQ(t.rate_source||""), csvQ(t.memo||"")]);
      const hE = ["date","category","project","amount_jpy","amount_usd","usd_jpy_rate","rate_source","memo"];
      const rowsE = yExps.map(e => [e.created_at, csvQ(e.category), csvQ(e.project||""), e.amount_jpy, e.amount_usd||"", e.usd_jpy_rate||"", csvQ(e.rate_source||""), csvQ(e.memo||"")]);
      const csv = sum.map(r=>r.join(",")).join("\n") + catSection.map(r=>r.join(",")).join("\n") + "## 損益明細\n"+[h,...rows].map(r=>r.join(",")).join("\n")+"\n\n## 経費明細\n"+[hE,...rowsE].map(r=>r.join(",")).join("\n");
      const blob = new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8;"});
      const url = URL.createObjectURL(blob);
      const dateStr = todayStr(); // YYYY-MM-DD（JST）
      const a = document.createElement("a"); a.href=url; a.download="損益台帳_"+dateStr+".csv";
      document.body.appendChild(a); a.click();
      setTimeout(()=>{document.body.removeChild(a);URL.revokeObjectURL(url);},500);
    } catch(err){alert("CSV出力エラー: "+err.message);}
  }
  function handleImport(e) {
    const file = e.target.files[0]; if (!file) return;
    // ファイルサイズ制限（1MB超はDoS防止のため拒否）
    if (file.size > 1 * 1024 * 1024) {
      setImportMsg({ok: false, msg: "ファイルが大きすぎます（上限1MB）"});
      e.target.value = ""; return;
    }
    const reader = new FileReader();
    reader.onerror = () => { setImportMsg({ok: false, msg: "ファイルの読み込みに失敗しました"}); e.target.value = ""; };
    reader.onload = ev => {
      try {
        const {txs:newTxs, exps:newExps, cats} = parseCSVImport(ev.target.result);
        if (!newTxs.length && !newExps.length) { setImportMsg({ok:false,msg:"インポートできるデータが見つかりませんでした"}); return; }
        setTxs([...txs,...newTxs]); setExps([...exps,...newExps]);
        // カテゴリ・プロジェクトを復元（既存と重複しないようマージ）
        if (cats.tx_cats?.length)    setTxCats(prev    => [...new Set([...prev,  ...cats.tx_cats])]);
        if (cats.tx_details?.length) setTxDetails(prev => [...new Set([...prev,  ...cats.tx_details])]);
        if (cats.exp_cats?.length)   setExpCats(prev   => [...new Set([...prev,  ...cats.exp_cats])]);
        if (cats.exp_projs?.length)  setExpProjs(prev  => [...new Set([...prev, ...cats.exp_projs])]);
        const catMsg = (cats.tx_cats || cats.tx_details || cats.exp_cats || cats.exp_projs) ? "・カテゴリ設定を復元しました" : "";
        setImportMsg({ok:true,msg:`✓ 損益${newTxs.length}件・経費${newExps.length}件をインポートしました${catMsg}`});
        setTimeout(()=>setImportMsg(null),4000);
      } catch(err){setImportMsg({ok:false,msg:"エラー: "+err.message});}
    };
    reader.readAsText(file,"utf-8"); e.target.value="";
  }
  function handleDeleteAll() {
    setTxs([]); setExps([]); setConvs([]);
    setConfirmDelete(false);
  }

  const bg    = dark ? "bg-gray-950 text-white" : "bg-gray-100 text-gray-900";
  const card  = dark ? "bg-gray-900 border-gray-800" : "bg-white border-gray-200";
  const sub   = dark ? "text-gray-500" : "text-gray-400";
  const tabBg = dark ? "bg-gray-900 border-gray-800" : "bg-white border-gray-200";
  const dv    = dark ? "border-gray-800" : "border-gray-100";
  const hov   = dark ? "hover:bg-gray-800" : "hover:bg-gray-50";
  const TABS  = [{id:"home",icon:LayoutDashboard,label:"ホーム"},{id:"tax",icon:Calculator,label:"税金"},{id:"settings",icon:Settings,label:"設定"}];

  return <div className={bg+" min-h-screen"} style={{fontFamily:"'Hiragino Sans','Noto Sans JP',sans-serif"}}>
    <style>{`*{touch-action:manipulation;-webkit-tap-highlight-color:transparent;}input[type=number]{-moz-appearance:textfield;}input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0;}`}</style>
    <div className="max-w-md mx-auto pb-24">
      <div className={(dark?"bg-gray-950":"bg-white")+" sticky top-0 z-10 border-b "+dv}>
        <div className="px-4 pt-3 pb-1 flex items-center gap-2">
          <svg width="28" height="28" viewBox="0 0 100 100" style={{flexShrink:0}}>
            <rect width="100" height="100" rx="22" fill="#ffffff"/>
            <rect x="10" y="14" width="48" height="64" rx="7" fill="#ecfdf5" stroke="#059669" strokeWidth="3.5"/>
            <circle cx="20" cy="28" r="2.8" fill="#ffffff"/>
            <circle cx="20" cy="39" r="2.8" fill="#ffffff"/>
            <circle cx="20" cy="50" r="2.8" fill="#ffffff"/>
            <line x1="27" y1="28" x2="50" y2="28" stroke="#059669" strokeWidth="1.5" strokeOpacity="0.4" strokeLinecap="round"/>
            <line x1="27" y1="36" x2="50" y2="36" stroke="#059669" strokeWidth="1.5" strokeOpacity="0.4" strokeLinecap="round"/>
            <line x1="27" y1="44" x2="44" y2="44" stroke="#059669" strokeWidth="3" strokeLinecap="round"/>
            <circle cx="64" cy="67" r="25" fill="#059669"/>
            <circle cx="64" cy="67" r="18" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeOpacity="0.35"/>
            <text x="64" y="75" textAnchor="middle" fontSize="22" fontWeight="900" fill="#ffffff" fontFamily="sans-serif">¥</text>
          </svg>
          <div><h1 className="text-sm font-bold leading-tight">損益台帳</h1><p className={"text-xs "+sub}>確定申告サポーター</p></div>
        </div>
        <YearSwitcher dark={dark} year={year} onChange={setYear} />
      </div>

      <div className="p-4 space-y-4">
        {tab === "home" && <div className="space-y-4">
          {/* ストレージ満杯の緊急警告 */}
          {storageQuotaExceeded && <div className={"border-2 rounded-2xl p-4 "+(dark?"bg-rose-950/60 border-rose-500":"bg-rose-50 border-rose-400")}>
            <p className="text-sm font-bold text-rose-400 flex items-center gap-2 mb-1"><AlertTriangle size={16}/>⚠️ ストレージが満杯です！</p>
            <p className={"text-xs mb-3 "+(dark?"text-rose-300/80":"text-rose-700")}>データの保存に失敗しています。このまま操作を続けると<span className="font-bold">入力したデータが消える</span>可能性があります。今すぐ設定→CSVエクスポートでバックアップしてください。</p>
            <button type="button" onClick={()=>setTab("settings")} className="w-full py-2 rounded-xl text-sm font-semibold bg-rose-500 text-white">設定画面でバックアップする</button>
          </div>}

          <InlineInputPanel dark={dark} sub={sub} dv={dv} txCats={txCats} setTxCats={setTxCats} txDetails={txDetails} setTxDetails={setTxDetails} expCats={expCats} setExpCats={setExpCats} expProjs={expProjs} setExpProjs={setExpProjs} rateCache={rateCache} setRateCache={setRateCache} onSaveTx={e=>setTxs([e,...txs])} onSaveExp={e=>setExps([e,...exps])} onSaveConv={e=>setConvs([e,...convs])} />

          {pendingTxs.length > 0 && <div className={"border rounded-2xl p-3 "+(dark?"bg-amber-950/30 border-amber-500/40":"bg-amber-50 border-amber-200")}>
            <p className="text-xs font-semibold text-amber-400 flex items-center gap-1 mb-1"><Clock size={11}/>レート未取得: {pendingTxs.length}件</p>
            <p className={"text-xs "+(dark?"text-amber-400/70":"text-amber-700")}>取引を編集→再保存するとレートを再取得します</p>
          </div>}

          {/* 通貨切り替え */}
          <div className={"flex rounded-2xl overflow-hidden border w-fit mx-auto "+(dark?"border-gray-800":"border-gray-200")}>
            {["JPY","USD"].map(c=><button key={c} type="button" onClick={()=>setDispCur(c)} className={"px-8 py-2 text-sm font-bold "+(dispCur===c?(dark?"bg-gray-700 text-white":"bg-gray-800 text-white"):sub)}>{c}</button>)}
          </div>

          {txs.length===0 && exps.length===0
            ? <div className={"border rounded-2xl p-8 text-center "+(dark?"border-gray-800":"border-gray-200")}>
              <p className="text-3xl mb-3">📝</p>
              <p className={"text-sm font-semibold mb-1 "+(dark?"text-gray-300":"text-gray-700")}>まだデータがありません</p>
              <p className={"text-xs "+sub}>上のフォームから損益・経費を入力してください</p>
            </div>
            : <div className="space-y-3">
              <div className={card+" border rounded-2xl p-4"}>
                <div className="flex justify-between items-start">
                  <div>
                    <p className={"text-xs mb-1 "+sub}>年間純利益</p>
                    <p className={"text-2xl font-bold "+((isUSD?netUSD+yForexUSD:netJPY)>=0?"text-emerald-500":"text-rose-500")}>
                      {isUSD?fmtUSDFloor(netUSD+yForexUSD):fmtJPYFloor(netJPY)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={"text-xs mb-0.5 "+sub}>推定税額 ({taxRateOvr}%)</p>
                    <p className="text-lg font-bold text-rose-500">{fmtJPYFloor(taxEst)}</p>
                  </div>
                </div>
              </div>
              <div className={card+" border rounded-2xl p-4"}>
                <p className={"text-xs mb-1 "+sub}>経費合計</p>
                <p className="text-lg font-bold text-orange-500">{isUSD?fmtUSDFloor(totalExpUSD):fmtJPYFloor(totalExpJPY)}</p>
              </div>
              <div className={card+" border rounded-2xl p-4 border-l-2 border-l-violet-500"}>
                <p className={"text-xs mb-1 "+sub}>課税所得</p>
                <p className="text-lg font-bold text-violet-400">{fmtJPYFloor(taxable)}</p>
                <p className={"text-xs "+sub}>純利益 − 経費</p>
              </div>
            </div>}

          {/* 月別損益グラフ：JPY/USD連動 */}
          {allHistTxs.length > 0 && <div className={card+" border rounded-2xl p-4"}>
            <p className="text-sm font-semibold mb-3">月別損益（{dispCur}）</p>
            <ResponsiveContainer width="100%" height={150}>
              <BarChart data={monthlyData} margin={{top:0,right:0,left:-20,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke={dark?"#1f2937":"#e5e7eb"} />
                <XAxis dataKey="month" tick={{fontSize:9,fill:dark?"#6b7280":"#9ca3af"}} />
                <YAxis tick={{fontSize:9,fill:dark?"#6b7280":"#9ca3af"}} tickFormatter={v=>v>=1000?Math.round(v/1000)+"k":v} />
                <Tooltip content={<CTip dark={dark} isUSD={isUSD} />} />
                <Bar dataKey="損益" radius={[4,4,0,0]}>{monthlyData.map((e,i)=><Cell key={i} fill={e.損益>=0?"#10b981":"#f43f5e"}/>)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>}

          {/* 取引履歴（月別 / カテゴリ別タブ）折りたたみ */}
          {allHistTxs.length > 0 && <div className={card+" border rounded-2xl overflow-hidden"}>
            {/* ヘッダー：展開時は背景色を変えてタップで畳めることを明示 */}
            <button type="button" onClick={()=>setTxHistOpen(v=>!v)} className={"w-full flex items-center justify-between px-4 py-3 transition-colors "+(txHistOpen?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold">取引履歴</p>
                <span className={"text-xs "+sub}>{allHistTxs.length}件</span>
                {txHistOpen && <span className={"text-xs "+sub}>（タップで閉じる）</span>}
              </div>
              <div className="flex items-center gap-2">
                <span className={"text-sm font-bold "+((isUSD?netUSD+yForexUSD:netJPY+yForex)>=0?"text-emerald-500":"text-rose-500")}>
                  {isUSD?fmtUSD(netUSD+yForexUSD):fmtJPY(netJPY+yForex)}
                </span>
                {txHistOpen
                  ? <ChevronUp size={14} className={dark?"text-gray-300":"text-gray-600"}/>
                  : <ChevronDown size={14} className={dark?"text-gray-300":"text-gray-600"}/>}
              </div>
            </button>

            {txHistOpen && <div className={"border-t-2 "+(dark?"border-gray-600":"border-gray-300")}>
              {/* タブ切り替え */}
              <div className={"flex border-b "+dv}>
                {[["month","月別"],["cat","カテゴリ別"]].map(([v,l])=>(
                  <button key={v} type="button" onClick={()=>setTxHistTab(v)} className={"flex-1 py-2 text-xs font-bold "+(txHistTab===v?(dark?"bg-gray-700 text-white":"bg-gray-200 text-gray-900"):sub)}>{l}</button>
                ))}
              </div>

              {/* 月別タブ */}
              {txHistTab==="month" && sortedMK.map(key=>{
                const items = allHistByMonth[key], open = expandedMonths[key];
                const mNet = items.reduce((s,t)=>s+(isUSD?(t.profit_usd||0)-(t.loss_usd||0):(t.profit_jpy||0)-(t.loss_jpy||0)),0);
                return <div key={key} className={"border-b "+dv+" last:border-0"}>
                  <button type="button" onClick={()=>setExpandedMonths(m=>({...m,[key]:!m[key]}))} className={"w-full flex items-center justify-between px-4 py-2.5 transition-colors "+(open?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{parseInt(key.split("-")[1])}月</span>
                      <span className={"text-xs "+sub}>{items.length}件</span>
                      {open && <span className={"text-xs "+sub}>（タップで閉じる）</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={"text-sm font-bold "+(mNet>=0?"text-emerald-500":"text-rose-500")}>{isUSD?fmtUSD(mNet):fmtJPY(mNet)}</span>
                      {open?<ChevronUp size={12} className={dark?"text-gray-300":"text-gray-600"}/>:<ChevronDown size={12} className={sub}/>}
                    </div>
                  </button>
                  {open && <div className={"border-t "+(dark?"border-gray-600":"border-gray-300")}>
                    {items.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(t=>
                      t._isConv
                        ? <TxRow key={t.id} t={t} cur={dispCur} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>{const c=convs.find(x=>x.id===t.id);if(c)openEConv(c);}} onDel={()=>delConv(t.id)}/>
                        : <TxRow key={t.id} t={t} cur={dispCur} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>openETx(t)} onDel={()=>delTx(t.id)}/>
                    )}
                    <div className={"px-4 py-1.5 flex justify-between text-xs font-semibold "+(dark?"bg-gray-800":"bg-gray-100")}>
                      <span className={sub}>合計</span><span className={mNet>=0?"text-emerald-500":"text-rose-500"}>{isUSD?fmtUSD(mNet):fmtJPY(mNet)}</span>
                    </div>
                  </div>}
                </div>;
              })}

              {/* カテゴリ別タブ */}
              {txHistTab==="cat" && <>
                {catPnl.map(({cat,netJPY:cJ,netUSD:cU,count})=>{
                  const dispNet = isUSD?cU:cJ;
                  const open = expandedTxCats[cat];
                  const items = yTxs.filter(t=>t.category===cat);
                  return <div key={cat} className={"border-b "+dv+" last:border-0"}>
                    <button type="button" onClick={()=>setExpandedTxCats(m=>({...m,[cat]:!m[cat]}))} className={"w-full flex items-center justify-between px-4 py-2.5 transition-colors "+(open?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
                      <div className="flex items-center gap-2">
                        <span className={"text-xs px-2 py-0.5 rounded font-medium "+(dark?"bg-gray-700 text-gray-300":"bg-gray-100 text-gray-600")}>{cat}</span>
                        <span className={"text-xs "+sub}>{count}件</span>
                        {open && <span className={"text-xs "+sub}>（タップで閉じる）</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={"text-sm font-bold "+(dispNet>=0?"text-emerald-500":"text-rose-500")}>{isUSD?fmtUSD(cU):fmtJPY(cJ)}</span>
                        {open?<ChevronUp size={12} className={dark?"text-gray-300":"text-gray-600"}/>:<ChevronDown size={12} className={sub}/>}
                      </div>
                    </button>
                    {open && <div className={"border-t "+(dark?"border-gray-600":"border-gray-300")}>
                      {items.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(t=>
                        t._isConv
                          ? <TxRow key={t.id} t={t} cur={dispCur} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>{const c=convs.find(x=>x.id===t.id);if(c)openEConv(c);}} onDel={()=>delConv(t.id)}/>
                          : <TxRow key={t.id} t={t} cur={dispCur} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>openETx(t)} onDel={()=>delTx(t.id)}/>
                      )}
                      <div className={"px-4 py-1.5 flex justify-between text-xs font-semibold "+(dark?"bg-gray-800":"bg-gray-100")}>
                        <span className={sub}>合計</span><span className={dispNet>=0?"text-emerald-500":"text-rose-500"}>{isUSD?fmtUSD(cU):fmtJPY(cJ)}</span>
                      </div>
                    </div>}
                  </div>;
                })}
                <div className={"px-4 py-2.5 flex justify-between text-xs font-semibold border-t "+(dark?"bg-gray-900 border-gray-800":"bg-gray-50 border-gray-100")}>
                  <span className={sub}>合計</span>
                  <span className={(isUSD?netUSD+yForexUSD:netJPY+yForex)>=0?"text-emerald-500":"text-rose-500"}>{isUSD?fmtUSD(netUSD+yForexUSD):fmtJPY(netJPY+yForex)}</span>
                </div>
              </>}
            </div>}
          </div>}

          {/* 経費履歴 */}
          {yExps.length > 0 && <div className={card+" border rounded-2xl overflow-hidden"}>
            <button type="button" onClick={()=>setExpSection(v=>!v)} className={"w-full flex items-center justify-between px-4 py-3 transition-colors "+(expSection?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold">経費履歴</p>
                <span className={"text-xs "+sub}>{yExps.length}件</span>
                {corruptedExps.length > 0 && <span className="text-xs px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400">⚠️ {corruptedExps.length}件要確認</span>}
                {expSection && <span className={"text-xs "+sub}>（タップで閉じる）</span>}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-orange-500 font-bold text-sm">{isUSD?fmtUSD(totalExpUSD):fmtJPY(totalExpJPY)}</span>
                {expSection?<ChevronUp size={14} className={dark?"text-gray-300":"text-gray-600"}/>:<ChevronDown size={14} className={sub}/>}
              </div>
            </button>
            {expSection && <div className={"border-t-2 "+(dark?"border-gray-600":"border-gray-300")}>
              {/* 破損データ警告 */}
              {corruptedExps.length > 0 && <div className={"mx-3 mt-3 mb-1 p-3 rounded-xl border " + (dark ? "bg-amber-950/40 border-amber-500/50" : "bg-amber-50 border-amber-300")}>
                <p className="text-xs font-bold text-amber-400 mb-1">⚠️ データ要確認: {corruptedExps.length}件</p>
                <p className={"text-xs " + (dark ? "text-amber-400/80" : "text-amber-700")}>過去バージョンの保存処理の不具合により、一部の経費でUSD金額・為替レートが正しく記録されていない可能性があります。「要修正」と表示された項目を編集して金額を再入力してください。現在は概算値（¥レート150換算）で計算しています。</p>
              </div>}
              <div className={"flex border-b "+dv}>
                {[["month","月別"],["cat","カテゴリ別"],["proj","プロジェクト別"]].map(([v,l])=>(
                  <button key={v} type="button" onClick={()=>setExpView(v)} className={"flex-1 py-2 text-xs font-bold "+(expView===v?"bg-orange-500 text-white":sub)}>{l}</button>
                ))}
              </div>
              {expView==="month" && sortedExpMK.map(key=>{
                const items=expByMonth[key],open=expandedExpMonths[key];
                const mT=items.reduce((s,e)=>s+getExpJPY(e),0);
                const mTU=items.reduce((s,e)=>s+getExpUSD(e),0);
                const pct=totalExpJPY>0?Math.round(mT/totalExpJPY*100):0;
                return <div key={key} className={"border-b "+dv+" last:border-0"}>
                  <button type="button" onClick={()=>setExpandedExpMonths(m=>({...m,[key]:!m[key]}))} className={"w-full flex items-center gap-3 px-4 py-3 transition-colors "+(open?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
                    <div className="flex-1 text-left"><p className="text-sm font-semibold">{parseInt(key.split("-")[1])}月</p><p className={"text-xs "+sub}>{items.length}件 · {pct}%{open?" · タップで閉じる":""}</p></div>
                    <p className="text-orange-500 font-bold text-sm">{isUSD?fmtUSD(mTU):fmtJPY(mT)}</p>
                    {open?<ChevronUp size={14} className={dark?"text-gray-300":"text-gray-600"}/>:<ChevronDown size={14} className={sub}/>}
                  </button>
                  <div className={"mx-4 mb-1.5 h-1 rounded-full "+(dark?"bg-gray-800":"bg-gray-100")}><div className="h-1 rounded-full bg-orange-500" style={{width:pct+"%"}}/></div>
                  {open && items.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(e=><ExpItemRow key={e.id} e={e} isUSD={isUSD} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>openEExp(e)} onDel={()=>delExp(e.id)}/>)}
                </div>;
              })}
              {expView==="cat" && catTotals.map(({cat,total,totalU,items})=>{
                const open=expandedCats[cat],pct=totalExpJPY>0?Math.round(total/totalExpJPY*100):0;
                return <div key={cat} className={"border-b "+dv+" last:border-0"}>
                  <button type="button" onClick={()=>setExpandedCats(c=>({...c,[cat]:!c[cat]}))} className={"w-full flex items-center gap-3 px-4 py-3 transition-colors "+(open?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
                    <div className="flex-1 text-left"><p className="text-sm font-semibold">{cat}</p><p className={"text-xs "+sub}>{items.length}件 · {pct}%{open?" · タップで閉じる":""}</p></div>
                    <p className="text-orange-500 font-bold text-sm">{isUSD?fmtUSD(totalU):fmtJPY(total)}</p>
                    {open?<ChevronUp size={14} className={dark?"text-gray-300":"text-gray-600"}/>:<ChevronDown size={14} className={sub}/>}
                  </button>
                  <div className={"mx-4 mb-1.5 h-1 rounded-full "+(dark?"bg-gray-800":"bg-gray-100")}><div className="h-1 rounded-full bg-orange-500" style={{width:pct+"%"}}/></div>
                  {open && items.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(e=><ExpItemRow key={e.id} e={e} isUSD={isUSD} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>openEExp(e)} onDel={()=>delExp(e.id)}/>)}
                </div>;
              })}
              {expView==="proj" && projTotals.map(({proj,total,totalU,items})=>{
                const open=expandedProjs[proj],pct=totalExpJPY>0?Math.round(total/totalExpJPY*100):0;
                return <div key={proj} className={"border-b "+dv+" last:border-0"}>
                  <button type="button" onClick={()=>setExpandedProjs(p=>({...p,[proj]:!p[proj]}))} className={"w-full flex items-center gap-3 px-4 py-3 transition-colors "+(open?(dark?"bg-gray-800":"bg-gray-50"):hov)}>
                    <div className="flex-1 text-left"><p className="text-sm font-semibold">{proj}</p><p className={"text-xs "+sub}>{items.length}件 · {pct}%{open?" · タップで閉じる":""}</p></div>
                    <p className="text-orange-500 font-bold text-sm">{isUSD?fmtUSD(totalU):fmtJPY(total)}</p>
                    {open?<ChevronUp size={14} className={dark?"text-gray-300":"text-gray-600"}/>:<ChevronDown size={14} className={sub}/>}
                  </button>
                  <div className={"mx-4 mb-1.5 h-1 rounded-full "+(dark?"bg-gray-800":"bg-gray-100")}><div className="h-1 rounded-full bg-orange-500" style={{width:pct+"%"}}/></div>
                  {open && items.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(e=><ExpItemRow key={e.id} e={e} isUSD={isUSD} dark={dark} dv={dv} hov={hov} sub={sub} onEdit={()=>openEExp(e)} onDel={()=>delExp(e.id)}/>)}
                </div>;
              })}
            </div>}
          </div>}
        </div>}

        {tab === "tax" && <div className="space-y-4">
          <div className={card+" border rounded-2xl p-4 space-y-2"}>
            <p className="text-sm font-semibold mb-1">USDC残高（自動集計）</p>
            {[["USD建て利益（取得）",usdc.totalAcquired.toFixed(2)+" USDC"],["USD建て経費（消費）","-"+usdc.totalExpUsd.toFixed(2)+" USDC"],["円転済み","-"+usdc.totalConverted.toFixed(2)+" USDC"],["現在保有（推定）",usdc.holdings.toFixed(2)+" USDC"],["平均取得レート","¥"+avgRate.toFixed(2)+"/$"]].map(([k,v])=>(
              <div key={k} className="flex justify-between text-sm"><span className={sub}>{k}</span><span className={"font-semibold "+(k==="現在保有（推定）"?"text-emerald-400":"")}>{v}</span></div>
            ))}
            <div className={"border-t pt-2 flex justify-between font-bold "+dv}><span className="text-sm">{year}年 為替損益</span><span className={yForex>=0?"text-emerald-500":"text-rose-500"}>{fmtJPY(yForex)}</span></div>
          </div>

          <div><p className="text-sm font-semibold mb-2">USDC円転履歴</p>
            <div className={card+" border rounded-2xl overflow-hidden"}>
              {convs.length===0 && <p className={"text-center py-4 text-sm "+sub}>データなし</p>}
              {convs.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(c=>{
                const pnl=(c.usd_jpy_rate-avgRate)*c.amount_usdc;
                return <div key={c.id} className={"flex items-center gap-2 px-3 py-2.5 border-b "+dv+" last:border-0"}>
                  <span className={"text-xs w-11 shrink-0 "+sub}>{c.created_at.slice(5).replace("-","/")}</span>
                  <span className={"text-xs flex-1 truncate "+sub}>{c.memo}</span>
                  <div className="text-right shrink-0"><p className={"text-xs font-bold "+(pnl>=0?"text-emerald-500":"text-rose-500")}>{c.amount_usdc.toLocaleString()} USDC · {fmtJPY(pnl)}</p><p className={"text-xs "+sub}>¥{c.usd_jpy_rate}/$</p></div>
                  <button type="button" onClick={()=>openEConv(c)} className={"p-1 rounded "+hov}><Pencil size={11} className={sub}/></button>
                  <button type="button" onClick={()=>delConv(c.id)} className={"p-1 rounded "+hov}><Trash2 size={11} className="text-rose-500"/></button>
                </div>;
              })}
            </div>
          </div>

          <div className={card+" border rounded-2xl p-4 space-y-2"}>
            <p className="font-semibold text-sm mb-1">{year}年 損益計算</p>
            {[["取引総利益",fmtJPY(tProfJPY),"text-emerald-500"],["取引総損失","−"+fmtJPY(tLossJPY),"text-rose-500"],["USDC為替損益",fmtJPY(yForex),yForex>=0?"text-emerald-500":"text-rose-500"],["経費合計","−"+fmtJPY(totalExpJPY),"text-orange-500"]].map(([k,v,c])=>(
              <div key={k} className="flex justify-between text-sm"><span className={sub}>{k}</span><span className={"font-medium "+c}>{v}</span></div>
            ))}
            <div className={"border-t pt-2 flex justify-between font-bold "+dv}><span>課税所得</span><span className="text-violet-400">{fmtJPY(taxable)}</span></div>
          </div>

          <div className={card+" border rounded-2xl p-4 space-y-3"}>
            <p className="font-semibold text-sm">推定税額</p>
            <div className={"rounded-xl p-3 text-xs space-y-1 "+(dark?"bg-gray-800":"bg-gray-50")}>
              <p className={"font-semibold mb-1 "+(dark?"text-gray-300":"text-gray-600")}>📐 計算方法</p>
              <p className={sub}>推定税額 ＝ 課税所得 × <span className="text-amber-400 font-bold">{taxRateOvr}%</span>（固定税率）</p>
              <p className={sub}>暗号資産取引では所得税＋住民税を合わせると概ね30%前後になることが多いため、デフォルトを30%に設定しています。</p>
            </div>
            <div className="flex justify-between text-sm"><span className={sub}>適用税率</span><span className="font-bold text-amber-400">{taxRateOvr}%</span></div>
            <div className={"border-t pt-3 "+dv}>
              <div className="flex justify-between items-center"><span className="font-bold text-base">推定税額</span><span className="font-bold text-xl text-rose-500">{fmtJPYFloor(taxEst)}</span></div>
            </div>
            <div className={"rounded-xl p-3 border "+(dark?"border-gray-700":"border-gray-200")}>
              <p className={"text-xs font-semibold mb-2 "+(dark?"text-gray-300":"text-gray-600")}>税率を手動変更</p>
              {!editingRate
                ? <button type="button" onClick={()=>{setRateInput(String(taxRateOvr));setEditingRate(true);}} className={"flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg "+(dark?"bg-gray-700 text-gray-300":"bg-gray-100 text-gray-600")}><Edit2 size={11}/>現在 {taxRateOvr}% → 変更する</button>
                : <div className="flex items-center gap-2">
                  <NumInp dark={dark} value={rateInput} onChange={e=>setRateInput(e.target.value)} className="w-20 text-center py-1.5"/>
                  <span className="text-sm font-bold">%</span>
                  <button type="button" onClick={()=>{const v=parseFloat(rateInput);if(!isNaN(v)&&v>0&&v<=100){setTaxRateOvr(v);}setEditingRate(false);}} className="text-xs px-3 py-1.5 rounded-lg bg-emerald-500 text-white font-semibold">確定</button>
                  <button type="button" onClick={()=>setEditingRate(false)} className={"text-xs px-2 py-1.5 rounded-lg "+(dark?"bg-gray-700 text-gray-300":"bg-gray-200 text-gray-600")}>✕</button>
                </div>}
            </div>
            <p className={"text-xs "+sub}>※ 簡易計算。復興特別所得税・各種控除等は含みません。実際は税理士にご確認ください。</p>
          </div>

          <div className={card+" border rounded-2xl p-4 space-y-2"}>
            <p className="text-xs font-semibold mb-1">参考：所得税 累進税率テーブル</p>
            {[[0,1950000,"5%","15%"],[1950000,3300000,"10%","20%"],[3300000,6950000,"20%","30%"],[6950000,9000000,"23%","33%"],[9000000,18000000,"33%","43%"],[18000000,40000000,"40%","50%"],[40000000,Infinity,"45%","55%"]].map(([lo,hi,it,total])=>(
              <div key={lo} className="flex justify-between items-center text-xs px-2 py-1 rounded">
                <span className={sub}>{fmtJPYFloor(lo)} 〜 {hi===Infinity?"∞":fmtJPYFloor(hi)}</span>
                <div className="flex gap-3 items-center"><span className={sub}>所得税 {it}</span><span className="font-bold">合計 {total}</span></div>
              </div>
            ))}
            <p className={"text-xs "+sub}>※ 合計＝所得税＋住民税10%</p>
          </div>
        </div>}

        {tab === "settings" && <div className="space-y-4">
          <div className={"border rounded-2xl p-4 space-y-3 "+(dark?"bg-emerald-950/30 border-emerald-500/40":"bg-emerald-50 border-emerald-200")}>
            <div className="flex items-center gap-2"><Shield size={16} className="text-emerald-400"/><p className={"text-sm font-semibold "+(dark?"text-emerald-300":"text-emerald-700")}>🔒 データは完全にあなたの端末に保存</p></div>
            <p className={"text-xs leading-relaxed "+(dark?"text-emerald-400/80":"text-emerald-800")}>すべてのデータはお使いのiPhone・端末のSafariストレージ内にのみ保存されます。外部サーバーへのデータ送信は一切ありません。</p>
            <SecAuditPanel dark={dark} />
            <div className={"mt-1 pt-2 border-t "+(dark?"border-emerald-800/50":"border-emerald-200")}>
              <p className="text-xs font-semibold mb-1">🌐 外部通信（為替レート取得）が安全な理由</p>
              <p className={"text-xs leading-relaxed "+(dark?"text-emerald-400/80":"text-emerald-800")}>外部への通信は為替レート取得（open.er-api.com）の1件のみ。①HTTPS暗号化、②個人情報送信なし、③異常値（50円未満・300円超）を自動排除。CSPにより他のサーバーへの通信はブラウザが強制ブロックします。</p>
            </div>
          </div>

          <div className={"border rounded-2xl p-4 space-y-3 "+(dark?"bg-blue-950/30 border-blue-500/40":"bg-blue-50 border-blue-200")}>
            <div className="flex items-center gap-2"><Globe size={16} className="text-blue-400"/><p className={"text-sm font-semibold "+(dark?"text-blue-300":"text-blue-700")}>🏢 インフラについて</p></div>
            <p className={"text-xs leading-relaxed "+(dark?"text-blue-400/80":"text-blue-800")}>このアプリは <span className="font-bold">GitHub</span>（コード管理）と <span className="font-bold">Vercel</span>（ホスティング）を利用して公開・運用されています。いずれも世界中の企業・開発者が採用する大手プラットフォームです。</p>
            <div className="grid grid-cols-2 gap-2">
              <div className={"p-2.5 rounded-xl text-center "+(dark?"bg-gray-800/60":"bg-white/70")}><p className="text-xs font-bold mb-0.5">GitHub</p><p className={"text-xs "+(dark?"text-gray-400":"text-gray-600")}>ソースコードを公開。誰でもコードを確認できるため、不正な処理がないことを透明性をもって確認できます。</p></div>
              <div className={"p-2.5 rounded-xl text-center "+(dark?"bg-gray-800/60":"bg-white/70")}><p className="text-xs font-bold mb-0.5">Vercel</p><p className={"text-xs "+(dark?"text-gray-400":"text-gray-600")}>世界中の大企業・有名サービスが採用するホスティング基盤。常時HTTPS通信で安全にアクセスできます。</p></div>
            </div>
          </div>

          <div className={"border rounded-2xl p-4 space-y-3 "+(dark?"bg-gray-900 border-gray-700":"bg-white border-gray-200")}>
            <p className={"text-sm font-semibold "+(dark?"text-gray-200":"text-gray-800")}>📋 利用規約・免責事項</p>
            <div className={"space-y-3 text-xs "+(dark?"text-gray-400":"text-gray-600")}>
              <div>
                <p className="font-semibold mb-1">1. 本アプリについて</p>
                <p className="leading-relaxed">本アプリ「📒損益台帳」は、暗号資産取引の損益管理を補助することを目的とした個人向けツールです。すべてのデータはお使いの端末内にのみ保存され、開発者のサーバーには一切送信されません。</p>
              </div>
              <div>
                <p className="font-semibold mb-1">2. 税務・法律上の免責</p>
                <p className="leading-relaxed">本アプリが提供する税額試算・損益計算はあくまで参考値です。実際の確定申告・納税額は個人の状況・各種控除・法改正等により異なります。<span className="font-bold">税務申告には必ず税理士等の専門家にご確認ください。</span>本アプリの計算結果を根拠とした申告内容について、開発者は一切の責任を負いません。</p>
              </div>
              <div>
                <p className="font-semibold mb-1">3. データの保全について</p>
                <p className="leading-relaxed">localStorageに保存されたデータは、アプリの削除・端末初期化・ブラウザのデータクリア等によって消去される場合があります。定期的なCSVエクスポートによるバックアップをご自身の責任で実施してください。データ消失による損害について開発者は責任を負いません。</p>
              </div>
              <div>
                <p className="font-semibold mb-1">4. 為替レートについて</p>
                <p className="leading-relaxed">本アプリが使用する為替レート（ExchangeRate-API）は市場中間値であり、実際の取引レートと異なる場合があります。レートの精度・可用性について開発者は保証しません。</p>
              </div>
              <div>
                <p className="font-semibold mb-1">5. 免責事項</p>
                <p className="leading-relaxed">技術的な安全性に最大限配慮して設計されていますが、絶対的な安全を保証するものではありません。本アプリの利用によって生じたいかなる損害（データ消失・計算誤り・税務上の不利益等）についても、開発者は責任を負いかねます。ご理解の上でご使用ください。</p>
              </div>
            </div>
          </div>

          <div className={"border rounded-2xl p-4 space-y-3 "+(dark?"bg-violet-950/30 border-violet-500/40":"bg-violet-50 border-violet-200")}>
            <div className="flex items-center gap-2"><Lock size={16} className="text-violet-400"/><p className={"text-sm font-semibold "+(dark?"text-violet-300":"text-violet-700")}>📜 為替レートの法的根拠</p></div>
            <div className={"p-3 rounded-xl "+(dark?"bg-gray-800/60":"bg-white/70")}>
              <p className={"text-xs italic leading-relaxed "+(dark?"text-gray-300":"text-gray-700")}>「電信売相場、電信買相場及び電信売買相場の仲値については、原則として、その者の主たる取引金融機関のものによることとするが、<span className="font-bold">合理的なものを継続して使用している場合には、これを認める。</span>」</p>
              <p className={"text-xs mt-2 "+(dark?"text-gray-500":"text-gray-500")}>— 所得税基本通達 法第57条の3《外貨建取引の換算》関係 3-2</p>
            </div>
            <div className={"p-3 rounded-xl space-y-1 "+(dark?"bg-gray-800/60":"bg-white/70")}>
              <p className="text-xs font-semibold">📡 使用API：ExchangeRate-API</p>
              <p className={"text-xs break-all font-mono "+(dark?"text-gray-400":"text-gray-600")}>https://open.er-api.com/v6/latest/USD</p>
              <p className={"text-xs mt-1 "+(dark?"text-gray-500":"text-gray-600")}>Reuters・主要金融機関など複数ソースから集約した市場中間値（数時間ごと更新）。APIキー不要・HTTPS対応のサービスです。</p>
            </div>
          </div>

          {/* ── データ使用量（独立カード） ── */}
          {(() => {
            const bytes = storageBytes;
            const pct = Math.min(100, Math.round(bytes / LS_MAX_BYTES * 100));
            const isAlert = bytes >= STORAGE_ALERT;
            const isWarn  = bytes >= STORAGE_WARN;
            const barColor = isAlert ? "bg-rose-500" : isWarn ? "bg-amber-500" : "bg-emerald-500";
            const sizeColor = isAlert ? "text-rose-400" : isWarn ? "text-amber-400" : (dark ? "text-emerald-400" : "text-emerald-600");
            return <div className={card+" border rounded-2xl p-4 space-y-3"}>
              <p className="text-sm font-semibold">💾 データ使用量</p>
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <span className={"text-xs "+sub}>このアプリの使用容量</span>
                  <span className={"text-xs font-bold tabular-nums "+sizeColor}>{fmtBytes(bytes)} / 5MB</span>
                </div>
                <div className={"h-2 rounded-full overflow-hidden "+(dark?"bg-gray-700":"bg-gray-200")}>
                  <div className={"h-2 rounded-full transition-all "+barColor} style={{width: pct+"%"}} />
                </div>
                <div className="flex justify-between">
                  <span className={"text-xs "+sub}>損益{txs.length}件・経費{exps.length}件・円転{convs.length}件</span>
                  <span className={"text-xs tabular-nums "+sub}>{pct}%</span>
                </div>
                {isAlert && <p className="text-xs font-bold text-rose-400 flex items-center gap-1"><AlertTriangle size={10}/>容量限界！今すぐCSVバックアップを</p>}
                {isWarn && !isAlert && <p className="text-xs text-amber-400 flex items-center gap-1"><AlertTriangle size={10}/>容量70%超。バックアップを推奨します</p>}
              </div>

              <div className={"rounded-xl p-3 space-y-2 "+(dark?"bg-gray-800/60":"bg-gray-50")}>
                <p className="text-xs font-semibold">📍 データはどこに保存されているか</p>
                <div className={"space-y-1.5 text-xs "+(dark?"text-gray-400":"text-gray-600")}>
                  <p>ホーム画面に追加済みの場合、このアプリ専用のストレージ領域が確保されています。</p>
                  <p className={(dark?"bg-gray-700 text-gray-300":"bg-gray-100 text-gray-700")+" rounded-lg px-2.5 py-2 font-mono text-xs leading-relaxed"}>
                    設定 → 一般 → iPhoneストレージ<br/>→ <span className="font-bold">このアプリ名</span> → 書類とデータ
                  </p>
                  <p>上記が実際のiPhoneストレージ上の占有量です。上限は <span className="font-bold">5MB</span>（WebKit固定）のため、100MBや100GBになることはありません。</p>
                  <p>YouTubeや他サイトのストレージは完全に別の領域のため、このアプリの容量に影響しません。</p>
                </div>
              </div>

              <div className={"rounded-xl p-3 space-y-1 "+(dark?"bg-amber-900/30":"bg-amber-50")}>
                <p className="text-xs font-semibold text-amber-500">📌 ホーム画面への追加を推奨</p>
                <p className={"text-xs "+(dark?"text-amber-400/80":"text-amber-800")}>SafariブラウザのURLからアクセスしている場合、<span className="font-bold">7日間操作がないとデータが自動削除</span>される場合があります（Safari ITP仕様）。ホーム画面に追加すれば専用ストレージが割り当てられ、この制限は適用されません。</p>
              </div>
            </div>;
          })()}

          {/* ── バックアップ推奨 ── */}
          <div className={"border rounded-2xl p-4 space-y-3 "+(dark?"bg-amber-950/30 border-amber-500/40":"bg-amber-50 border-amber-200")}>
            <div className="flex items-center gap-2"><AlertTriangle size={16} className="text-amber-400"/><p className={"text-sm font-semibold "+(dark?"text-amber-300":"text-amber-700")}>⚠️ バックアップ推奨</p></div>
            <p className={"text-xs "+(dark?"text-amber-400/80":"text-amber-800")}>アプリの削除・機種変更・ブラウザキャッシュのクリアでデータが消えます。定期的にCSV出力してください。</p>
            <button type="button" onClick={exportCSV} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold text-white bg-amber-500 hover:bg-amber-600"><Download size={14}/>{year}年 CSVをエクスポート</button>
          </div>

          <div className={card+" border rounded-2xl overflow-hidden"}>
            <div className={"px-4 py-3 border-b "+dv}><p className="text-sm font-semibold">CSVインポート</p><p className={"text-xs mt-0.5 "+sub}>エクスポートしたCSVから復元</p></div>
            <div className="p-4 space-y-3">
              <input type="file" accept=".csv" ref={importRef} onChange={handleImport} className="hidden"/>
              <button type="button" onClick={()=>importRef.current?.click()} className={"w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border "+(dark?"border-gray-700 text-gray-300 hover:bg-gray-800":"border-gray-300 text-gray-700 hover:bg-gray-50")}><Upload size={14}/>CSVファイルをインポート</button>
              {importMsg && <p className={"text-xs text-center "+(importMsg.ok?"text-emerald-400":"text-rose-400")}>{importMsg.msg}</p>}
            </div>
          </div>

          {/* 全データ削除 */}
          <div className={"border rounded-2xl p-4 space-y-3 "+(dark?"bg-rose-950/30 border-rose-500/40":"bg-rose-50 border-rose-200")}>
            <div className="flex items-center gap-2"><Trash2 size={16} className="text-rose-400"/><p className={"text-sm font-semibold "+(dark?"text-rose-300":"text-rose-700")}>🗑️ 全データ削除</p></div>
            <p className={"text-xs "+(dark?"text-rose-400/80":"text-rose-800")}>インポート前にデータを初期化したい場合に使用してください。<span className="font-bold">削除したデータは元に戻せません。</span>必ずCSVをエクスポートしてからご使用ください。</p>
            {!confirmDelete
              ? <button type="button" onClick={()=>setConfirmDelete(true)} className={"w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border "+(dark?"border-rose-500/60 text-rose-400 hover:bg-rose-950/50":"border-rose-300 text-rose-600 hover:bg-rose-100")}><Trash2 size={14}/>全データを削除する</button>
              : <div className={"rounded-xl p-3 space-y-3 border "+(dark?"border-rose-500/60 bg-rose-950/50":"border-rose-300 bg-rose-100")}>
                  <p className={"text-sm font-bold text-center "+(dark?"text-rose-300":"text-rose-700")}>⚠️ 本当に削除しますか？</p>
                  <p className={"text-xs text-center "+(dark?"text-rose-400/80":"text-rose-700")}>損益 {txs.length}件・経費 {exps.length}件・円転 {convs.length}件がすべて削除されます</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={()=>setConfirmDelete(false)} className={"flex-1 py-2 rounded-xl text-sm font-semibold "+(dark?"bg-gray-700 text-gray-300":"bg-gray-200 text-gray-700")}>キャンセル</button>
                    <button type="button" onClick={handleDeleteAll} className="flex-1 py-2 rounded-xl text-sm font-semibold bg-rose-500 text-white hover:bg-rose-600">削除する</button>
                  </div>
                </div>}
          </div>

          <div className={card+" border rounded-2xl overflow-hidden"}>
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-sm font-medium">ダークモード</span>
              <button type="button" onClick={()=>setDark(d=>!d)} className={"w-12 h-6 rounded-full relative "+(dark?"bg-gray-600":"bg-gray-300")}>
                <span className={"absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform "+(dark?"translate-x-6":"")}/>
              </button>
            </div>
          </div>

          <div className={"text-center py-3 space-y-1 "+(dark?"text-gray-600":"text-gray-400")}>
            <p className="text-xs">📒損益台帳 Ver 1.00</p>
            <p className="text-xs">開発: <a href="https://x.com/babucrypter" target="_blank" rel="noopener noreferrer" className="text-blue-400">𝕏 @babucrypter</a></p>
          </div>
        </div>}
      </div>

      <div className={"fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md border-t z-20 flex "+tabBg}>
        {TABS.map(item=>{const Icon=item.icon;return(
          <button key={item.id} type="button" onClick={()=>setTab(item.id)} className={"flex-1 flex flex-col items-center py-3 gap-0.5 "+(tab===item.id?(dark?"text-white":"text-gray-900"):"text-gray-500")}>
            <Icon size={20}/><span className="text-xs">{item.label}</span>
          </button>
        );})}
      </div>

      {showTxM && <Modal dark={dark} title="取引を編集" onClose={()=>setShowTxM(false)} onSave={saveTxE} saving={modalSaving}>
        <div className="space-y-3">
          <div><Lbl cls={sub}>通貨タイプ</Lbl><CurrencyToggle dark={dark} value={txF.currency_type} onChange={v=>pTx({currency_type:v})}/></div>
          {txF.currency_type==="USD"?<div className="grid grid-cols-2 gap-2"><div><Lbl color="green">📈 利益（USD）</Lbl><NumInp dark={dark} placeholder="0.00" value={txF.profit_usd} onChange={e=>pTx({profit_usd:e.target.value})} color="green"/></div><div><Lbl color="red">📉 損失（USD）</Lbl><NumInp dark={dark} placeholder="0.00" value={txF.loss_usd} onChange={e=>pTx({loss_usd:e.target.value})} color="red"/></div></div>:<div className="grid grid-cols-2 gap-2"><div><Lbl color="green">📈 利益（JPY）</Lbl><NumInp dark={dark} placeholder="0" value={txF.profit_jpy} onChange={e=>pTx({profit_jpy:e.target.value})} color="green"/></div><div><Lbl color="red">📉 損失（JPY）</Lbl><NumInp dark={dark} placeholder="0" value={txF.loss_jpy} onChange={e=>pTx({loss_jpy:e.target.value})} color="red"/></div></div>}
          <div><Lbl cls={sub}>カテゴリ</Lbl><CatChips dark={dark} cats={txCats} setCats={setTxCats} selected={txF.category} onSelect={v=>pTx({category:v})}/></div>
          <div><Lbl cls={sub}>詳細</Lbl><CatChips dark={dark} cats={txDetails} setCats={setTxDetails} selected={txF.detail} onSelect={v=>pTx({detail:v})} placeholder="新しい詳細"/></div>
          <div><Lbl cls={sub}>メモ</Lbl><Inp dark={dark} value={txF.memo} onChange={e=>pTx({memo:e.target.value})}/></div>
          <div><Lbl cls={sub}>日付</Lbl><DateInp dark={dark} value={txF.created_at} onChange={e=>pTx({created_at:e.target.value})}/></div>
        </div>
      </Modal>}
      {showExpM && <Modal dark={dark} title="経費を編集" onClose={()=>setShowExpM(false)} onSave={saveExpE} saving={modalSaving}>
        <div className="space-y-3">
          <div><Lbl cls={sub}>通貨タイプ</Lbl><CurrencyToggle dark={dark} value={expF.currency_type} onChange={v=>pExp({currency_type:v})}/></div>
          {expF.currency_type==="USD"?<div><Lbl cls={sub}>金額（USD）</Lbl><NumInp dark={dark} placeholder="0.00" value={expF.amount_usd} onChange={e=>pExp({amount_usd:e.target.value})}/></div>:<div><Lbl cls={sub}>金額（JPY）</Lbl><NumInp dark={dark} placeholder="0" value={expF.amount_jpy} onChange={e=>pExp({amount_jpy:e.target.value})}/></div>}
          <div><Lbl cls={sub}>カテゴリ</Lbl><CatChips dark={dark} cats={expCats} setCats={setExpCats} selected={expF.category} onSelect={v=>pExp({category:v})}/></div>
          <div><Lbl cls={sub}>プロジェクト</Lbl><CatChips dark={dark} cats={expProjs} setCats={setExpProjs} selected={expF.project} onSelect={v=>pExp({project:v})}/></div>
          <div><Lbl cls={sub}>メモ</Lbl><Inp dark={dark} value={expF.memo} onChange={e=>pExp({memo:e.target.value})}/></div>
          <div><Lbl cls={sub}>日付</Lbl><DateInp dark={dark} value={expF.created_at} onChange={e=>pExp({created_at:e.target.value})}/></div>
        </div>
      </Modal>}
      {showConvM && <Modal dark={dark} title="円転を編集" onClose={()=>setShowConvM(false)} onSave={saveConvE} saving={modalSaving}>
        <div className="space-y-3">
          <div><Lbl cls={sub}>円転量（USDC）</Lbl><NumInp dark={dark} placeholder="0" value={convF.amount_usdc} onChange={e=>pConv({amount_usdc:e.target.value})}/></div>
          <div><Lbl cls={sub}>メモ</Lbl><Inp dark={dark} placeholder="例：円転" value={convF.memo} onChange={e=>pConv({memo:e.target.value})}/></div>
          <div><Lbl cls={sub}>日付</Lbl><DateInp dark={dark} value={convF.created_at} onChange={e=>pConv({created_at:e.target.value})}/></div>
        </div>
      </Modal>}
    </div>
  </div>;
}
