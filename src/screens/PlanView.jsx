// src/screens/PlanView.jsx
// 2026-10-23 作り直し 2便：カレンダーの横の「ネタの棚」・Buffer に入れる確認の窓（と、カレンダーの見た目 PLAN_CSS）。
// 2026-12-01「リスト」は screens/CalendarTable.jsx（日付順の表）に置き換えたので、ここから消した。
import { getWorkspace } from "shia2n-core/lib/supabase-lite.js"; // 2026-11-04 場所の投稿は Buffer に入れない（サーバーで断る）
import React, { useState, useMemo, useEffect, useRef } from "react";
import { getPostTypeStyle, stripHtml } from "../constants.js";
import { auth } from "../firebase.js";
import { useDialogFocus } from "../lib/useDialogFocus.js";

// Buffer の窓口があるアカウント（functions/api/buffer-schedule.js の CHANNELS と同じ）
export const BUFFER_ACCOUNTS = ["acc_1"];
const W = ["日", "月", "火", "水", "木", "金", "土"];
const headOf = p => (p.title || "").trim() || (p.memo || "").trim().split("\n")[0] || stripHtml(p.body || "").trim().slice(0, 60);

export const PLAN_CSS = `
.ck-cal{display:flex;align-items:flex-start;min-height:calc(100vh - 100px)}
.ck-cal-main{flex:1;min-width:0}
.ck-tray{width:250px;flex:none;border-left:1px solid var(--line);background:var(--panel);position:sticky;top:0;align-self:flex-start;height:calc(100vh - 100px);overflow:auto;padding:12px 10px 40px}
.ck-tray.off{display:none}
.ck-tray-h{font-size:12px;font-weight:700;color:var(--faint);letter-spacing:.04em;padding:10px 6px 6px;display:flex;justify-content:space-between}
.ck-tray-note{font-size:12px;color:var(--faint);line-height:1.6;padding:0 6px 6px}
.ck-chip{display:flex;flex-direction:column;gap:4px;padding:8px 9px;border:1px solid var(--line);border-radius:9px;background:var(--panel);margin-bottom:6px;cursor:grab;text-align:left;width:100%}
.ck-chip:hover{border-color:var(--accent-line);background:var(--rowhover)}
.ck-chip.dragging{opacity:.4}
.ck-chip .t{font-size:12.5px;font-weight:600;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ck-chip .m{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--faint)}
.ck-bq{padding:4px 18px 8px;display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow:auto}
.ck-bq .it{border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-family:'Noto Sans JP','Hiragino Sans',sans-serif;font-size:14px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;position:relative}
.ck-bq .it .c{position:absolute;right:8px;top:6px;font-size:12px;font-weight:700;color:var(--faint);font-family:'Geist',system-ui,sans-serif}
.ck-bq .it.over{border-color:var(--warn)}
.ck-bq .it.over .c{color:var(--warn)}
.ck-berr{margin:0 18px 8px;font-size:12.5px;color:var(--warn);font-weight:600;line-height:1.6}
@media (max-width:900px){.ck-tray{position:fixed;right:0;top:100px;bottom:0;max-height:none;z-index:60;box-shadow:var(--shadow)}}
`;

// 2026-11-10 threadTexts・xLen は lib/xtext.js へ移した（依頼の「予約」でも使うため）。ここからも渡す
export { threadTexts, xLen } from "../lib/xtext.js";
import { threadTexts, xLen } from "../lib/xtext.js";
// Buffer へ入れている途中の印（pending:時刻）。30 分より古ければ途中で止まったものとみなす
const BUF_STALE_MS = 30 * 60 * 1000;
const bufPendingAt = id => { const m = /^pending:(\d{13})$/.exec(String(id || "")); return m ? Number(m[1]) : 0; };
export const isBufStale = id => { const t = bufPendingAt(id); return !!t && Date.now() - t > BUF_STALE_MS; };
export const isBufPending = id => !!bufPendingAt(id) && !isBufStale(id);
export const isBufIn = id => !!id && !bufPendingAt(id);
export function bufferReason(p, now = new Date()) {
  if (!BUFFER_ACCOUNTS.includes(p.account_id)) return "このアカウントには Buffer の窓口がありません";
  if ((p.postType || "x_post") !== "x_post") return "Buffer に入れられるのは Xポストだけです";
  if (isBufPending(p.buffer_post_id)) return "Buffer に入れているところです（30 分たっても変わらなければ、押し直せます）";
  if (p.buffer_post_id && !isBufStale(p.buffer_post_id)) return "もう Buffer に入っています";
  if (!p.datetime) return "日時が入っていません";
  if (new Date(p.datetime + ":00+09:00").getTime() < now.getTime() + 2 * 60 * 1000) return "日時が過ぎています";
  return "";
}
const fmtDt = dt => { if (!dt) return ""; const d = new Date(dt + ":00"); return `${d.getMonth() + 1}/${d.getDate()}(${W[d.getDay()]}) ${dt.slice(11, 16)}`; };

function TypeTag({ t, postTypes }) { const pt = getPostTypeStyle(t, postTypes); return <span className="ck-type" style={{ color: pt.color, background: pt.bg }}>{pt.label}</span>; }

// ── Buffer に入れる確認の窓（日時と、送る本文をそのまま見せる） ──
export function BufferModal({ post, onClose, onDone }) {
  const texts = useMemo(() => threadTexts(post.body), [post.body]);
  const hasImg = /<img\b/i.test(post.body || "");
  const over = texts.some(t => xLen(t) > 280);
  const why = bufferReason(post);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  useDialogFocus(ref, { initialFocus: false }); // 窓の決まり：Esc と開いたときのフォーカスはこの窓が自分で持つ。足りない Tab の囲い込み・閉じたら戻すだけを足す
  const block = why || (!texts.length ? "本文が空です" : "") || (hasImg ? "画像入りのポストは、まだ Buffer の画面で入れてください" : "") || (over ? "280 を超えているポストがあります（X の数え方。日本語は 1 字 2）" : "");
  const send = async () => {
    if (busy || block) return;
    setBusy(true); setErr("");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("ログインを確認できませんでした。開き直してください");
      const token = await user.getIdToken();
      const res = await fetch("/api/buffer-schedule", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(getWorkspace() ? { "X-Workspace": getWorkspace() } : {}) }, body: JSON.stringify({ post_id: post.id, texts }) });
      const raw = await res.text();
      let data = {}; try { data = JSON.parse(raw); } catch { /* JSON でない返事はそのまま一部を見せる */ }
      if (!data.ok) throw new Error(data.error || `入れられませんでした（${res.status}）${raw ? "：" + raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) : ""}`);
      onDone(data.buffer_post_id, data.warn);
    } catch (e) { setErr(e.message || String(e)); setBusy(false); }
  };
  return <div className="ck"><div className="ck-scrim" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <div className="ck-modal" role="dialog" aria-modal="true" aria-label="Buffer に入れる" tabIndex={-1} ref={ref} onKeyDown={e => { if (e.key === "Escape" && !busy) onClose(); }}>
      <div className="ck-mti">{headOf(post) || "（タイトルなし）"}</div>
      <div className="ck-mrow"><span>いつ出す（X @antoshia2n）</span><div style={{ fontWeight: 700, fontSize: 15 }}>{fmtDt(post.datetime)}</div></div>
      <div className="ck-mrow" style={{ paddingBottom: 2 }}><span>送る本文{texts.length > 1 ? `（スレッド ${texts.length} 本）` : ""}</span></div>
      <div className="ck-bq">{texts.map((t, i) => <div key={i} className={`it ${xLen(t) > 280 ? "over" : ""}`}><span className="c">{texts.length > 1 ? `${i + 1}/${texts.length}・` : ""}{xLen(t)}/280</span>{t}</div>)}
        {!texts.length && <div className="ck-empty">本文が空です</div>}</div>
      {(block || err) && <div className="ck-berr">{err || block}</div>}
      <div className="ck-mft"><span>押すと本物の X 予約になります。取り消しは Buffer の画面で</span>
        <button className="ck-ghost" onClick={onClose} disabled={busy}>今回は入れない</button>
        <button className="ck-ink" onClick={send} disabled={!!block || busy}>{busy ? "入れています…" : "Buffer に入れる"}</button></div>
    </div>
  </div></div>;
}

// ── ネタの棚（カレンダーの右）：ドラッグで空き枠へ。日時なしのアウトプットもここに ──
export function IdeaTray({ ideas, undated, postTypes, dragStart, dragEnd, onOpen, onNext, open }) {
  const [q, setQ] = useState("");
  const qq = q.trim().toLowerCase();
  const hit = p => !qq || (headOf(p) + " " + (p.memo || "")).toLowerCase().includes(qq);
  return <aside className={`ck-tray ${open ? "" : "off"}`}>
    <label className="ck-search" style={{ width: "100%", margin: "0 0 4px" }}><input value={q} onChange={e => setQ(e.target.value)} placeholder="棚を探す" /></label>
    {undated.length > 0 && <>
      <div className="ck-tray-h"><span>日時なしのアウトプット</span><span>{undated.length}</span></div>
      {undated.filter(hit).map(p => <div key={p.id} className="ck-chip" draggable onDragStart={dragStart(p)} onDragEnd={dragEnd} onClick={() => onOpen(p)}>
        <span className="t">{headOf(p) || "（タイトルなし）"}</span>
        <span className="m"><TypeTag t={p.postType} postTypes={postTypes} /><button className="ck-mini" onClick={e => { e.stopPropagation(); onNext(p); }}>次の空き枠へ</button></span>
      </div>)}
    </>}
    <div className="ck-tray-h"><span>ネタ</span><span>{ideas.length}</span></div>
    <div className="ck-tray-note">空き枠へドラッグすると、その日時の下書きになる</div>
    {ideas.filter(hit).slice(0, 80).map(p => <div key={p.id} className="ck-chip" draggable onDragStart={dragStart(p)} onDragEnd={dragEnd} onClick={() => onOpen(p)}>
      <span className="t">{headOf(p) || "（空のネタ）"}</span>
      <span className="m"><TypeTag t={p.postType} postTypes={postTypes} />{p.genre && <span>{p.genre}</span>}<button className="ck-mini" onClick={e => { e.stopPropagation(); onNext(p); }}>次の空き枠へ</button></span>
    </div>)}
    {!ideas.length && <div className="ck-tray-note">ネタはまだない。⌘K で入れられる</div>}
  </aside>;
}
