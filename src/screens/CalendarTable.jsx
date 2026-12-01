// src/screens/CalendarTable.jsx
// 2026-12-01 開発部（Naoki「切り替えたら日にち順に並ぶ・スプシみたいに」「枠が並んで、ネタがまだのものはネタから探せる」
//   「セミナーも入れたい」「配信計画にない手動のカレンダー追加」「日付ごとに畳めて、畳んだところに何がどれくらい埋まっていないか」
//   「ちょっと圧迫感があるかも」→ デモ3に OK 19:22）
// カレンダーの「リスト」を置き換える表。今日から 4 週ぶんを週で切らずに日付順に並べ、日付ごとに畳める。
// 1 行＝配信計画の枠 1 つか、日時のある投稿 1 本。枠に合う投稿（日付・時・種類が同じ）はその枠の行に入る。
// 枠に合わない投稿は「手動」（配信計画にない予定）として並ぶ。空き枠は「＋ ネタを選ぶ」でネタを選ぶと、その日時の下書きになる。
// 引用・告知の枠は、もとの枠の下に小さくぶら下げ、相手と「済」を出す（済の決めは 2026-11-20 のまま）。
// 便2（マップの列）・便3（思考整理くんのマップから AI の案）は、この画面に列と帯を足す形で入れる。
// 2026-12-01 20:00 見直し（Naoki「セミナーとかを選ぶと他が非表示になる必要はない」「左の＞を押さなくても展開」「コードレビューと UI・UX チェック」）：
//   種類のチップは「選んだものだけ出す」から「全部出ていて、押した種類だけ隠す／戻す」へ。日付の行はどこを押しても畳む／開く。
//   小窓は body へ出す（カレンダーの表示倍率で位置がずれないように）。表は自分の中でスクロールし、見出しの行が上に残る。
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getPostTypeStyle, STATUS, slotTime, stripHtml, isRelType, REL_TYPES, fmtDate } from "../constants.js";
import { slotMatchesDate } from "./CalendarView.jsx";
import { effSlot } from "../lib/materials.js";
import { slotNote, dowOfDate } from "../lib/slotNote.js";
import { slotKey, sourcePostFor } from "../lib/slotDone.js";
import { relOf } from "../lib/slotRel.js";

const W = ["日", "月", "火", "水", "木", "金", "土"];
const DAYS = 28;
const OPEN_AHEAD = 3; // 最初に開いておく日数（今日から）
const FOLD_KEY = "contentos.table.fold";
const OUT_ST = ["draft", "review", "waiting", "reserved", "published"];
const headOf = p => (p.title || "").trim() || (p.memo || "").trim().split("\n")[0] || stripHtml(p.body || "").trim().slice(0, 60);
const md = ds => `${+ds.slice(5, 7)}/${+ds.slice(8, 10)}`;
const dow = ds => W[new Date(ds + "T00:00").getDay()];
const addDays = (ds, n) => { const d = new Date(ds + "T00:00"); d.setDate(d.getDate() + n); return fmtDate(d); };
const ptOf = x => x.postType || "x_post";
const hourKey = (ds, t, pt) => `${ds}_${String(t).slice(0, 2)}_${pt}`;

export const TABLE_CSS = `
.ck-tb{max-width:1180px;margin:0 auto;padding:10px 16px 72px}
.ck-tbbar{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin-bottom:8px}
.ck-tbchip{height:30px;padding:0 11px;border:1px solid var(--line);border-radius:99px;background:var(--panel);font-size:13px!important;font-weight:600;color:var(--muted);display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.ck-tbchip i{width:8px;height:8px;border-radius:50%}
.ck-tbchip[aria-pressed=true]{color:var(--fg)}
.ck-tbchip[aria-pressed=false]{color:var(--faint);background:var(--soft);text-decoration:line-through;text-decoration-color:var(--field)}
.ck-tbchip[aria-pressed=false] i{background:transparent!important;box-shadow:inset 0 0 0 1.5px var(--field)}
.ck-tbchip.all[aria-pressed=true]{border-color:var(--fg)!important;background:var(--soft);text-decoration:none}
.ck-tbchip.all[aria-pressed=false]{text-decoration:none;background:var(--panel);color:var(--muted)}
.ck-tbbar .r{margin-left:auto;display:flex;gap:4px;align-items:center;flex-wrap:wrap}
.ck-tbbtn{height:30px;padding:0 10px;border-radius:8px;font-size:13px!important;font-weight:700;color:var(--muted);white-space:nowrap}
.ck-tbbtn:hover{background:var(--soft);color:var(--fg)}
.ck-tbbtn.pri{background:var(--accent-ink);color:#fff}.ck-tbbtn.pri:hover{background:#92400e;color:#fff}
.ck-tbw{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:auto;max-height:calc(100vh - 170px)}
.ck-tbt{border-collapse:separate;border-spacing:0;width:100%;min-width:760px}
.ck-tbt th{position:sticky;top:0;z-index:2;background:var(--soft);text-align:left;font-size:12px;font-weight:700;color:var(--faint);padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}
.ck-tbt td{padding:5px 10px;vertical-align:middle;font-size:13.5px}
.ck-tbt tr.it+tr.it td{border-top:1px solid var(--hair)}
.ck-tbt tr.it:hover td{background:var(--rowhover)}
.ck-tbt tr.cur td{background:var(--accent-bg)!important}
.ck-tbt tr.cur td:first-child{box-shadow:inset 3px 0 0 var(--accent)}
.ck-tbt tr.it[draggable=true] .ck-tbti{cursor:grab}
.ck-tbt tr.it.dragging{opacity:.4}
.ck-tbt tr.it.drop td{background:var(--accent-bg);box-shadow:inset 0 0 0 1px var(--accent)}
.ck-tbt tr.dh td{padding:0;border-top:1px solid var(--hair);cursor:pointer}
.ck-tbt tr.dh:hover td{background:var(--rowhover)}
.ck-tbt tr.dh.today td{background:#fffaf0}
.ck-tbt tr.dh.miss td{background:#fef2f2}
.ck-tbt tr.wk td{padding:14px 12px 4px;font-size:12px;font-weight:700;color:var(--faint)}
.ck-tbdh{display:flex;align-items:center;gap:10px;min-height:36px;padding:2px 10px 2px 4px}
.ck-tbfold{display:flex;align-items:center;gap:8px;min-width:150px;height:32px;padding:0 8px;border-radius:8px;font-weight:800;font-size:14px!important;white-space:nowrap;color:var(--fg)}
.ck-tbfold:hover{background:var(--soft)}
.ck-tbfold svg{transition:transform .15s;color:var(--faint);flex:none}
.ck-tbfold[aria-expanded=false] svg{transform:rotate(-90deg)}
.ck-tbfold small{font-weight:600;color:var(--faint);font-size:12.5px}
.ck-tbt tr.dh.today .ck-tbfold{color:var(--accent-ink)}
.ck-tbt tr.dh.miss .ck-tbfold{color:var(--warn)}
.ck-tbtdy{font-size:12px;color:#fff;background:var(--accent-ink);border-radius:5px;padding:0 5px;font-weight:700}
.ck-tbcnt{display:flex;flex-wrap:wrap;gap:2px 12px;align-items:center;font-size:12.5px;color:var(--faint)}
.ck-tbcnt .ty{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;font-variant-numeric:tabular-nums}
.ck-tbcnt .ty i{width:7px;height:7px;border-radius:50%}
.ck-tbcnt .ty b{color:var(--muted);font-weight:600}
.ck-tbcnt .ty.gap b{color:var(--accent-ink);font-weight:800}
.ck-tbcnt .tot{font-weight:700;white-space:nowrap}
.ck-tbcnt .tot .gp{color:var(--accent-ink)}
.ck-tbcnt .tot .ok{color:var(--ok)}
.ck-tbcnt .tot .ms{color:var(--warn);margin-left:10px}
.ck-tbadd{margin-left:auto;height:28px;padding:0 10px;border-radius:7px;font-size:12.5px!important;font-weight:700;color:var(--muted);opacity:.55;white-space:nowrap}
.ck-tbt tr.dh:hover .ck-tbadd,.ck-tbadd:focus-visible,.ck-tbt tr.dh.cur .ck-tbadd{opacity:1}
.ck-tbadd:hover{background:var(--soft);color:var(--fg)}
.ck-tbt td.t{width:84px;padding-left:40px;font-variant-numeric:tabular-nums;font-weight:700;color:var(--muted);white-space:nowrap}
.ck-tbt td.t small{display:block;font-size:12px;color:var(--faint);font-weight:600}
.ck-tbt td.k{width:104px;white-space:nowrap}
.ck-tbk{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600}
.ck-tbk i{width:7px;height:7px;border-radius:50%}
.ck-tbti{font-weight:600;display:block;max-width:480px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;font-size:13.5px!important}
.ck-tbti:hover{text-decoration:underline}
.ck-tbpick{display:flex;align-items:center;gap:6px;width:100%;max-width:480px;height:28px;padding:0 8px;border:1.5px dashed transparent;border-radius:8px;color:var(--faint);font-size:13px!important;text-align:left}
.ck-tbpick:hover,.ck-tbpick:focus-visible,.ck-tbt tr.cur .ck-tbpick{border-color:var(--accent);color:var(--accent-ink)}
.ck-tbt tr.rel td{padding-top:2px;padding-bottom:4px;font-size:12.5px}
.ck-tbt tr.rel td.t{font-size:12px;color:var(--faint)}
.ck-tbt tr.rel td.n{padding-left:26px}
.ck-tbrel{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12.5px;min-width:0}
.ck-tbrel>span{white-space:nowrap}
.ck-tbrel .tg{overflow:hidden;text-overflow:ellipsis;max-width:340px}
.ck-tbdone{height:24px;min-width:30px;padding:0 8px;border-radius:6px;font-size:12px!important;font-weight:700;border:1px solid #a7f3d0!important;color:var(--ok);background:var(--panel)}
.ck-tbdone.miss{background:#dc2626;border-color:#dc2626!important;color:#fff}
.ck-tbdone.ok{background:#d1fae5;border-color:transparent!important;cursor:default}
.ck-tbt td.s{width:110px;white-space:nowrap}
.ck-tbst{font-size:12px;font-weight:700;border-radius:6px;padding:1px 7px;white-space:nowrap}
.ck-tbst.draft{padding:0;color:var(--faint);font-weight:600}
.ck-tbst.miss{background:#fef2f2;color:var(--warn)}
.ck-tbsel{appearance:none;-webkit-appearance:none;border:0!important;font-family:inherit;font-size:12px!important;font-weight:700;padding:2px 8px;border-radius:6px;cursor:pointer;max-width:110px}
.ck-tbsel.draft{background:transparent;color:var(--faint);font-weight:600;padding-left:0}
.ck-tbsel:hover{box-shadow:inset 0 0 0 1px var(--field)}
.ck-tbt td.memo{color:var(--faint);font-size:12.5px;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ck-tbman{display:inline-block;font-size:12px;font-weight:700;color:var(--muted);border:1px dashed var(--field);border-radius:5px;padding:0 5px;margin-right:6px}
.ck-tbkeys{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:var(--faint);padding:10px 2px}
.ck-tbpop{position:fixed;z-index:900;width:min(440px,calc(100vw - 24px));background:var(--panel);border:1px solid var(--line);border-radius:14px;box-shadow:var(--shadow);padding:10px}
.ck-tbpop .h{font-size:12px;color:var(--faint);font-weight:700;padding:2px 4px 8px;display:flex;gap:8px;align-items:center}
.ck-tbpop input,.ck-tbpop select{width:100%;height:36px;border:1px solid var(--field);border-radius:8px;padding:0 10px;font-size:14px;background:var(--panel);color:var(--fg);font-family:inherit}
.ck-tbpop ul{list-style:none;margin:8px 0 0;padding:0;max-height:300px;overflow:auto}
.ck-tbpop li.g{font-size:12px;font-weight:700;color:var(--faint);padding:8px 6px 4px}
.ck-tbpop li.o{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:8px;cursor:pointer;font-size:13px}
.ck-tbpop li.o.on,.ck-tbpop li.o:hover{background:var(--accent-bg)}
.ck-tbpop li.o span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ck-tbpop li.o small{font-size:12px;color:var(--faint);white-space:nowrap}
.ck-tbpop li.nw{color:var(--accent-ink);font-weight:700}
.ck-tbform{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ck-tbform label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:var(--faint)}
.ck-tbform .full{grid-column:1/-1}
.ck-tbform .ft{grid-column:1/-1;display:flex;align-items:center;gap:8px;margin-top:4px}
.ck-tbform .ft small{color:var(--faint);font-size:12px;margin-right:auto}
@media (max-width:760px){.ck-tb{padding:8px 8px 72px}.ck-tbt{min-width:0}.ck-tbt td.memo,.ck-tbt th.memo{display:none}.ck-tbt td.t,.ck-tbt th:first-child{padding-left:12px!important;width:58px}.ck-tbt td.k{width:auto}.ck-tbt td.s{width:auto}.ck-tbt td.n{min-width:0}.ck-tbti,.ck-tbpick{max-width:none}.ck-tbrel{flex-wrap:wrap;gap:2px 6px}.ck-tbrel>span{white-space:normal}.ck-tbrel .tg{max-width:none}.ck-tbsel{max-width:88px}.ck-tbt td.k{padding-left:4px;padding-right:4px}.ck-tbfold{min-width:0}.ck-tbdh{flex-wrap:wrap;row-gap:0}.ck-tbkeys{display:none}.ck-tbbar .r{margin-left:0}.ck-tbw{max-height:none}}
@media (pointer:coarse){.ck-tbfold,.ck-tbadd,.ck-tbpick,.ck-tbchip{min-height:44px}.ck-tbpop input,.ck-tbpop select{font-size:16px}}
`;

function readFold() { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || "{}") || {}; } catch { return {}; } }

// 日ごとの行を組む（テストしやすいよう、画面から切り出した）
export function buildDays({ start, today, nowHM, slots, posts, occupied, allSlots, missFrom, onlyEmpty }) {
  const past = (ds, t) => ds < today || (ds === today && t <= nowHM);
  // 投稿は 日付_時_種類 で引く（枠が埋まっているかの見方は App.jsx の takenSlot と同じ）
  const byKey = new Map();
  (occupied || posts).forEach(p => { if (p.status === "idea" || !p.datetime) return; const k = hourKey(p.datetime.slice(0, 10), p.datetime.slice(11, 13), ptOf(p)); if (!byKey.has(k)) byKey.set(k, p); });
  const shown = new Set((posts || []).filter(p => p.status !== "idea" && p.datetime).map(p => p.id));
  const dayRows = ds => {
    const d = new Date(ds + "T00:00");
    const used = new Set(), out = [];
    (slots || []).filter(s => slotMatchesDate(s, d)).forEach(s => {
      const pt = ptOf(s), t = slotTime(s), post = byKey.get(slotKey(ds, s)) || null;
      if (post) used.add(post.id);
      if (post && !shown.has(post.id)) return; // 絞り込みで外れた投稿の枠は出さない
      const rel = isRelType(pt);
      let src = null, relTxt = "";
      if (rel && s.quote_of) {
        const tgt = (allSlots || slots).find(x => String(x.id) === String(s.quote_of));
        if (tgt) { const r = relOf(tgt, s); const tds = addDays(ds, r.after ? r.n : -r.n); relTxt = `${md(tds)}（${dow(tds)}）${slotTime(tgt)}`; src = sourcePostFor(s, ds, allSlots || slots, occupied || posts); }
      }
      out.push({ id: `s:${ds}:${s.id}`, ds, t, pt, s, post, rel, src, relTxt, past: past(ds, t), manual: false });
    });
    (posts || []).filter(p => p.status !== "idea" && p.datetime && p.datetime.startsWith(ds) && !used.has(p.id)).forEach(p => {
      out.push({ id: `p:${p.id}`, ds, t: p.datetime.slice(11, 16), pt: ptOf(p), s: null, post: p, rel: isRelType(ptOf(p)), past: past(ds, p.datetime.slice(11, 16)), manual: true });
    });
    out.sort((a, b) => a.t.localeCompare(b.t) || (a.rel - b.rel));
    return out.filter(r => !onlyEmpty || (!r.post && !r.rel));
  };
  const days = [];
  for (let i = 0; i < DAYS; i++) {
    const ds = addDays(start, i), rows = dayRows(ds);
    // 今日より前の日は出さない（済んでいない枠の段にまとめる）。今日の過ぎた空き枠も同じ
    days.push({ ds, rows: rows.filter(r => !(r.past && !r.post)) });
  }
  const miss = [];
  for (let ds = missFrom; ds <= today; ds = addDays(ds, 1)) dayRows(ds).forEach(r => { if (r.past && !r.post && !(r.manual)) miss.push(r); });
  return { days, miss };
}

const filled = r => !!r.post;

function Summary({ rows, open, postTypes, isMiss, missN = 0 }) {
  const main = rows.filter(r => !r.rel), rel = rows.filter(r => r.rel);
  const gap = main.filter(r => !filled(r)).length;
  const miss = isMiss ? rows.length : missN; // 過ぎた空き枠は「済んでいない枠」の段にあるので、その日の数だけ受け取る
  const types = [...new Set(main.map(r => r.pt))];
  return <span className="ck-tbcnt">
    {!open && types.map(k => { const xs = main.filter(r => r.pt === k), f = xs.filter(filled).length, st = getPostTypeStyle(k, postTypes);
      return <span key={k} className={`ty ${f < xs.length ? "gap" : ""}`}><i style={{ background: st.dot }} />{st.label} <b>{f}/{xs.length}</b></span>; })}
    {!open && Object.keys(REL_TYPES).map(k => { const xs = rel.filter(r => r.pt === k); if (!xs.length || !xs.some(r => r.past && !filled(r))) return null;
      return <span key={k} className="ty"><i style={{ background: getPostTypeStyle(k, postTypes).dot }} />{REL_TYPES[k].word} <b>{xs.filter(filled).length}/{xs.length}</b> 済</span>; })}
    <span className="tot">{!isMiss && main.length > 0 && (gap ? <span className="gp">空き {gap}</span> : miss ? null : <span className="ok">✓ 全部埋まり</span>)}{!isMiss && !main.length && !rel.length && <span style={{ fontWeight: 600 }}>予定なし</span>}{miss > 0 && <span className="ms" style={isMiss || !main.length || !gap ? { marginLeft: 0 } : undefined}>未 {miss}</span>}</span>
  </span>;
}

const Chev = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>;

function place(el, anchor) {
  if (!el || !anchor) return;
  const b = anchor.getBoundingClientRect();
  el.style.left = Math.max(12, Math.min(b.left, innerWidth - el.offsetWidth - 12)) + "px";
  // 下に入りきらないときは、押した所の上に出す（押した所を隠さないように）
  const below = b.bottom + 6, h = el.offsetHeight;
  const top = below + h + 12 <= innerHeight ? below : (b.top - h - 6 >= 12 ? b.top - h - 6 : Math.max(12, innerHeight - h - 12));
  el.style.top = top + "px";
}

// ── ネタを選ぶ小窓 ──
function PickPop({ row, anchor, ideas, postTypes, onPick, onWrite, onClose }) {
  const box = useRef(null), inp = useRef(null);
  const [q, setQ] = useState(""), [sel, setSel] = useState(0);
  const st = getPostTypeStyle(row.pt, postTypes);
  const items = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const hit = p => !qq || `${headOf(p)} ${p.genre || ""} ${p.memo || ""}`.toLowerCase().includes(qq);
    const fit = ideas.filter(p => ptOf(p) === row.pt && hit(p)), other = ideas.filter(p => ptOf(p) !== row.pt && hit(p)).slice(0, 30);
    return { fit, other, all: [...fit, ...other, { nw: true }] };
  }, [ideas, q, row.pt]);
  useEffect(() => { place(box.current, anchor); inp.current?.focus(); }, [anchor]);
  useEffect(() => { box.current?.querySelector("li.on")?.scrollIntoView({ block: "nearest" }); }, [sel]);
  useEffect(() => {
    const h = e => { if (box.current && !box.current.contains(e.target) && e.target !== anchor && !anchor?.contains(e.target)) onClose(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [anchor, onClose]);
  const choose = i => { const it = items.all[i]; if (!it) return; if (it.nw) onWrite(q.trim()); else onPick(it); };
  let n = 0;
  const li = p => { const i = n++; return <li key={p.id} className={`o ${i === sel ? "on" : ""}`} role="option" aria-selected={i === sel} onMouseDown={e => e.preventDefault()} onClick={() => choose(i)}><span>{headOf(p) || "（空のネタ）"}</span><small>{p.genre || ""}{ptOf(p) !== row.pt ? `${p.genre ? "・" : ""}${getPostTypeStyle(ptOf(p), postTypes).label}` : ""}</small></li>; };
  return createPortal(<div className="ck"><div ref={box} className="ck-tbpop" role="dialog" aria-label="ネタを選ぶ">
    <div className="h"><span className="ck-tbk" style={{ color: st.color }}><i style={{ background: st.dot }} />{st.label}</span><span>{md(row.ds)}（{dow(row.ds)}）{row.t} の枠に入れるネタ</span></div>
    <input ref={inp} value={q} placeholder="ネタを探す（名前・ジャンル）" aria-label="ネタを探す" autoComplete="off"
      onChange={e => { setQ(e.target.value); setSel(0); }}
      onKeyDown={e => {
        if (e.key === "ArrowDown") { e.preventDefault(); setSel(s => (s + 1) % items.all.length); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setSel(s => (s - 1 + items.all.length) % items.all.length); }
        else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); choose(sel); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(true); }
        else if (e.key === "Tab") e.preventDefault();
      }} />
    <ul role="listbox">
      {items.fit.length > 0 && <li className="g">この枠に合うネタ（{st.label}）{items.fit.length}</li>}
      {items.fit.map(li)}
      {items.other.length > 0 && <li className="g">ほかのネタ</li>}
      {items.other.map(li)}
      {(() => { const i = n++; return <li className={`o nw ${i === sel ? "on" : ""}`} role="option" aria-selected={i === sel} onMouseDown={e => e.preventDefault()} onClick={() => choose(i)}><span>＋ {q.trim() ? `「${q.trim()}」をこの枠に入れる` : "新しく書く"}</span></li>; })()}
    </ul>
  </div></div>, document.body);
}

// ── 配信計画にない予定を追加する小窓 ──
function AddPop({ day, anchor, today, postTypes, onAdd, onClose }) {
  const box = useRef(null), first = useRef(null);
  const types = Object.entries(postTypes).filter(([k]) => !isRelType(k));
  const [d, setD] = useState(day || today), [t, setT] = useState("19:00"), [k, setK] = useState(types[0]?.[0] || "x_post"), [title, setTitle] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { place(box.current, anchor); first.current?.focus(); }, [anchor]);
  useEffect(() => {
    const h = e => { if (box.current && !box.current.contains(e.target) && !anchor?.contains(e.target)) onClose(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [anchor, onClose]);
  const go = () => { if (!d) { setErr("日付を入れてください"); return; } if (!t) { setErr("時刻を入れてください"); return; } onAdd(`${d}T${t}`, { title: title.trim(), postType: k }); };
  return createPortal(<div className="ck"><div ref={box} className="ck-tbpop" role="dialog" aria-label="配信計画にない予定を追加">
    <div className="h">配信計画にない予定を追加</div>
    <form className="ck-tbform" onSubmit={e => { e.preventDefault(); go(); }}
      onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go(); } else if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(true); } }}>
      <label>日付<input ref={day ? null : first} type="date" value={d} onChange={e => setD(e.target.value)} /></label>
      <label>時刻<input ref={day ? first : null} type="time" value={t} onChange={e => setT(e.target.value)} /></label>
      <label className="full">種類<select value={k} onChange={e => setK(e.target.value)}>{types.map(([key, v]) => <option key={key} value={key}>{v.label}</option>)}</select></label>
      <label className="full">タイトル<input value={title} onChange={e => setTitle(e.target.value)} placeholder="空でもよい（あとで書ける）" autoComplete="off" /></label>
      {err && <div className="full" role="alert" style={{ color: "var(--warn)", fontSize: 12.5 }}>{err}</div>}
      <div className="ft"><small>⌘／Ctrl＋Enter で追加。タイトルが空なら書く画面が開きます</small>
        <button type="button" className="ck-tbbtn" onClick={() => onClose(true)}>キャンセル</button>
        <button type="submit" className="ck-tbbtn pri">追加</button></div>
    </form>
  </div></div>, document.body);
}

export function CalendarTable({ start, today, nowHM, missFrom, posts, occupied, slots, allSlots, templates, postTypes, ideas,
  filterPlatform, setFilterPlatform, dragId, setDragId, onPlace, onPick, onOpen, openNew, onAdd, onDone, onStatus, keysOff }) {
  // タイトルがあればその場で表に入れる（書く画面で何も書かずに閉じると消えてしまうため）。空なら書く画面を開く
  const addAt = (dt, o) => { if (o.title && onAdd) onAdd(dt, o); else openNew(dt, o); };
  const [fold, setFold] = useState(readFold);
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [cur, setCur] = useState(null);
  const [pick, setPick] = useState(null); // { row, anchor }
  const [add, setAdd] = useState(null);   // { day, anchor }
  const [over, setOver] = useState(null);
  const wrap = useRef(null);
  const { days, miss } = useMemo(() => buildDays({ start, today, nowHM, slots, posts, occupied, allSlots, missFrom, onlyEmpty }),
    [start, today, nowHM, slots, posts, occupied, allSlots, missFrom, onlyEmpty]);
  const isOpen = ds => ds === "miss" ? fold.miss === 1 : (fold[ds] != null ? fold[ds] === 1 : ds < addDays(today, OPEN_AHEAD));
  const setOpen = (keys, v) => setFold(f => { const n = { ...f }; keys.forEach(k => { n[k] = v ? 1 : 0; });
    // 4 週より前の日は覚えておかない（増え続けないように）
    Object.keys(n).forEach(k => { if (k !== "miss" && k < addDays(today, -7)) delete n[k]; });
    try { localStorage.setItem(FOLD_KEY, JSON.stringify(n)); } catch { /* 覚えられなくても動く */ } return n; });
  const toggle = ds => setOpen([ds], !isOpen(ds));

  // 種類で切り替え（右の「絞り込み」の種類と同じものを動かす）
  const relKeys = Object.keys(REL_TYPES);
  // チップは絞り込む前の全部の枠・予定から作る（隠した種類のチップも残して、押せば戻せるように）
  const chipTypes = useMemo(() => { const ks = new Set(); (allSlots || slots || []).forEach(s => { if (!isRelType(ptOf(s))) ks.add(ptOf(s)); }); (occupied || posts || []).forEach(p => { if (p.status !== "idea" && p.datetime && p.datetime >= today && !isRelType(ptOf(p))) ks.add(ptOf(p)); }); return [...ks]; }, [allSlots, slots, occupied, posts, today]);
  const hasRel = (allSlots || slots || []).some(s => isRelType(ptOf(s)));
  const fp = filterPlatform || [];
  // 出す種類：空なら全部。チップを押すと、その種類だけ隠す／戻す（ほかは出したまま）
  const allTypeKeys = Object.keys(postTypes || {});
  const shownSet = new Set(fp.length ? fp : allTypeKeys);
  const isShown = keys => keys.every(k => shownSet.has(k));
  const toggleTypes = keys => {
    const next = new Set(shownSet), hide = isShown(keys);
    keys.forEach(k => hide ? next.delete(k) : next.add(k));
    if (![...next].some(k => chipTypes.includes(k) || relKeys.includes(k))) return; // 全部を隠すことはしない（何も出なくなるため）
    setFilterPlatform(allTypeKeys.every(k => next.has(k)) ? [] : [...next]);
  };
  const chip = (key, label, dot, keys) => {
    if (key === "all") return <button key="all" type="button" className="ck-tbchip all" aria-pressed={!fp.length} onClick={() => setFilterPlatform([])}>全部</button>;
    const on = isShown(keys);
    return <button key={key} type="button" className="ck-tbchip" aria-pressed={on} title={on ? `${label}を隠す` : `${label}を出す`} onClick={() => toggleTypes(keys)}>{dot && <i style={{ background: dot }} />}{label}</button>; };

  // 行の並び（キー操作用）
  const order = [];
  if (miss.length) { order.push("d:miss"); if (isOpen("miss")) miss.forEach(r => order.push(r.id)); }
  days.forEach(d => { if (!d.rows.length && (filterPlatform || []).length) return; order.push("d:" + d.ds); if (isOpen(d.ds)) d.rows.forEach(r => order.push(r.id)); });
  const rowById = id => miss.find(r => r.id === id) || days.flatMap(d => d.rows).find(r => r.id === id);

  const openPick = (row, el) => { setAdd(null); setPick({ row, anchor: el }); };
  const openAdd = (day, el) => { setPick(null); setAdd({ day, anchor: el }); };
  const backTo = el => { if (el && document.contains(el)) el.focus(); };

  useEffect(() => {
    if (keysOff || pick || add) return;
    const h = e => {
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      const i = order.indexOf(cur);
      const rowEl = () => wrap.current?.querySelector(`[data-k="${CSS.escape(cur || "")}"]`);
      if (e.key === "j" || e.key === "J") { e.preventDefault(); setCur(order[Math.min(order.length - 1, i + 1)] || order[0]); }
      else if (e.key === "k" || e.key === "K") { e.preventDefault(); setCur(order[Math.max(0, i - 1)] || order[0]); }
      else if (e.key === "Enter" && cur && !e.target.closest("button,a")) {
        e.preventDefault();
        if (cur.startsWith("d:")) { toggle(cur.slice(2)); return; }
        const r = rowById(cur); if (!r) return;
        if (r.post) onOpen(r.post); else if (!r.rel) openPick(r, rowEl()?.querySelector(".ck-tbpick"));
      } else if ((e.key === "a" || e.key === "A") && cur) {
        e.preventDefault(); const ds = cur.startsWith("d:") ? cur.slice(2) : rowById(cur)?.ds;
        if (ds && ds !== "miss") openAdd(ds, wrap.current?.querySelector(`[data-k="d:${ds}"] .ck-tbadd`));
      }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });
  useEffect(() => { if (cur) wrap.current?.querySelector(`[data-k="${CSS.escape(cur)}"]`)?.scrollIntoView({ block: "nearest" }); }, [cur]);

  // 投稿の行は引っぱって空き枠へ動かせる（公開済み・引用・告知は動かさない）
  const dg = r => (!r.post || r.rel || r.post.status === "published") ? {} : {
    draggable: true,
    onDragStart: e => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/ck", String(r.post.id)); setDragId(r.post.id); },
    onDragEnd: () => { setDragId(null); setOver(null); },
  };
  const dz = (key, r) => (r.post || r.rel) ? {} : {
    onDragOver: e => { if (!dragId) return; e.preventDefault(); if (over !== key) setOver(key); },
    onDragLeave: () => setOver(o => o === key ? null : o),
    onDrop: e => { e.preventDefault(); setOver(null); if (dragId) onPlace(dragId, `${r.ds}T${r.t}`, r.pt); setDragId(null); },
  };

  const row = (r, isMiss) => {
    const st = getPostTypeStyle(r.pt, postTypes);
    const note = r.s ? slotNote(effSlot(r.s, dowOfDate(r.ds)), templates) : null;
    const memoTxt = note ? (note.memo || note.rules) : "";
    const k = r.id;
    let n, s = null;
    if (r.rel) {
      const word = (REL_TYPES[r.pt] || {}).target || "相手";
      n = <div className="ck-tbrel"><span aria-hidden="true" style={{ color: "var(--faint)" }}>↳</span>{r.relTxt ? <><span>{word}：{r.relTxt}</span><span className="tg">{r.src ? `「${headOf(r.src) || "タイトルなし"}」` : "まだ空き"}</span></> : r.post ? <span className="tg">{headOf(r.post)}</span> : <span>{st.label}の枠</span>}</div>;
      s = r.post ? <button type="button" className="ck-tbdone ok" aria-label="済み" tabIndex={-1}>済 ✓</button>
        : (r.s && onDone) ? <button type="button" className={`ck-tbdone ${r.past ? "miss" : ""}`} aria-label={`${md(r.ds)} ${r.t} の${st.label}を済みにする`} title="X で出したら押す：公開済みとして残します" onClick={e => { e.stopPropagation(); onDone(r.ds, r.s); }}>済</button> : null;
    } else if (r.post) {
      const S = STATUS[r.post.status] || {};
      n = <button type="button" className="ck-tbti" onClick={e => { e.stopPropagation(); onOpen(r.post); }} title={headOf(r.post)}>{headOf(r.post) || "（タイトルなし）"}</button>;
      // 状態はその場で切り替えられる（前のリストにあった操作を残す）
      s = onStatus ? <select className={`ck-tbsel ${r.post.status}`} value={r.post.status} aria-label={`「${headOf(r.post) || "タイトルなし"}」の状態`}
          style={r.post.status === "draft" ? undefined : { background: S.chip, color: S.text }}
          onClick={e => e.stopPropagation()} onChange={e => onStatus(r.post.id, e.target.value, r.post.score)}>
          {OUT_ST.map(k => <option key={k} value={k}>{STATUS[k]?.label || k}</option>)}</select>
        : r.post.status === "draft" ? <span className="ck-tbst draft">下書き</span> : <span className="ck-tbst" style={{ background: S.chip, color: S.text }}>{S.label}</span>;
    } else {
      n = <button type="button" className="ck-tbpick" onClick={e => { e.stopPropagation(); setCur(k); openPick(r, e.currentTarget); }}><span aria-hidden="true">＋</span>ネタを選ぶ</button>;
      s = isMiss ? <span className="ck-tbst miss">未</span> : null;
    }
    return <tr key={k} data-k={k} className={`it ${r.rel ? "rel" : ""} ${cur === k ? "cur" : ""} ${over === k ? "drop" : ""} ${r.post && dragId === r.post.id ? "dragging" : ""}`} onClick={() => setCur(k)} {...dz(k, r)} {...dg(r)}>
      <td className="t">{isMiss && <small>{md(r.ds)}（{dow(r.ds)}）</small>}{r.t}</td>
      <td className="k"><span className="ck-tbk" style={{ color: st.color }}><i style={{ background: st.dot }} />{st.label}</span></td>
      <td className="n">{n}</td>
      <td className="s">{s}</td>
      <td className="memo" title={r.manual ? "配信計画にない予定" : (note?.tip || "")}>{r.manual ? <><span className="ck-tbman">手動</span>配信計画にない予定</> : memoTxt}</td>
    </tr>;
  };

  // 日付の行はどこを押しても畳む／開く（＋ 追加は除く）
  const headClick = ds => () => { setCur("d:" + ds); toggle(ds); };
  const weekOf = ds => { const d = new Date(ds + "T00:00"); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return fmtDate(d); };
  let lastWk = "";
  const body = [];
  if (miss.length) {
    const o = isOpen("miss");
    body.push(<tr key="d:miss" data-k="d:miss" className={`dh miss ${cur === "d:miss" ? "cur" : ""}`} onClick={headClick("miss")}><td colSpan={5}><div className="ck-tbdh">
      <button type="button" className="ck-tbfold" aria-expanded={o}><Chev />済んでいない枠（直近7日）</button>
      <Summary rows={miss} open={o} postTypes={postTypes} isMiss /></div></td></tr>);
    if (o) miss.forEach(r => body.push(row(r, true)));
  }
  days.forEach(({ ds, rows }) => {
    if (!rows.length && fp.length) return;
    const wk = weekOf(ds);
    if (wk !== lastWk) {
      const wr = days.filter(d => weekOf(d.ds) === wk).flatMap(d => d.rows).filter(r => !r.rel);
      const sun = addDays(wk, 6);
      body.push(<tr key={"w:" + wk} className="wk"><td colSpan={5}>{md(wk)}〜{md(sun)}　予定 {wr.length}・空き {wr.filter(r => !r.post).length}</td></tr>);
      lastWk = wk;
    }
    const o = isOpen(ds), key = "d:" + ds;
    body.push(<tr key={key} data-k={key} className={`dh ${ds === today ? "today" : ""} ${cur === key ? "cur" : ""}`} onClick={headClick(ds)}><td colSpan={5}><div className="ck-tbdh">
      <button type="button" className="ck-tbfold" aria-expanded={o}><Chev />{md(ds)}<small>（{dow(ds)}）</small>{ds === today && <span className="ck-tbtdy">今日</span>}</button>
      <Summary rows={rows} open={o} postTypes={postTypes} missN={miss.filter(r => r.ds === ds).length} />
      <button type="button" className="ck-tbadd" aria-label={`${md(ds)}に予定を追加`} onClick={e => { e.stopPropagation(); setCur(key); openAdd(ds, e.currentTarget); }}>＋ 追加</button>
    </div></td></tr>);
    if (o) rows.forEach(r => body.push(row(r, false)));
  });

  return <div className="ck-tb" ref={wrap}>
    <style>{TABLE_CSS}</style>
    <div className="ck-tbbar">
      <div role="group" aria-label="種類で切り替え" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {chip("all", "全部", null, [])}
        {chipTypes.map(k => { const s = getPostTypeStyle(k, postTypes); return chip(k, s.label, s.dot, [k]); })}
        {hasRel && chip("rel", "引用・告知", null, relKeys)}
      </div>
      <button type="button" className="ck-tbchip all" aria-pressed={onlyEmpty} onClick={() => setOnlyEmpty(v => !v)}>空きだけ</button>
      <div className="r">
        <button type="button" className="ck-tbbtn" onClick={() => setOpen(["miss", ...days.map(d => d.ds)], false)}>すべて畳む</button>
        <button type="button" className="ck-tbbtn" onClick={() => setOpen(["miss", ...days.map(d => d.ds)], true)}>すべて開く</button>
        <button type="button" className="ck-tbbtn pri" onClick={e => openAdd(null, e.currentTarget)}>＋ 予定を追加</button>
      </div>
    </div>
    <div className="ck-tbw">
      <table className="ck-tbt">
        <thead><tr><th style={{ paddingLeft: 40 }}>時刻</th><th>種類</th><th>ネタ・タイトル</th><th>状態</th><th className="memo">枠のメモ</th></tr></thead>
        <tbody>{body}</tbody>
      </table>
    </div>
    <div className="ck-tbkeys"><span><span className="ck-kbd">J</span> <span className="ck-kbd">K</span> 行を選ぶ</span><span><span className="ck-kbd">Enter</span> 日付は畳む／開く・空きはネタを選ぶ・埋まっていれば開く</span><span><span className="ck-kbd">A</span> 選んだ日に予定を追加</span></div>
    {pick && <PickPop row={pick.row} anchor={pick.anchor} ideas={ideas || []} postTypes={postTypes}
      onPick={idea => { const a = pick.anchor; setPick(null); onPick(idea, `${pick.row.ds}T${pick.row.t}`, pick.row.pt); backTo(a); }}
      onWrite={title => { const r = pick.row; setPick(null); addAt(`${r.ds}T${r.t}`, { title, postType: r.pt }); }}
      onClose={back => { const a = pick.anchor; setPick(null); if (back) backTo(a); }} />}
    {add && <AddPop day={add.day} anchor={add.anchor} today={today} postTypes={postTypes}
      onAdd={(dt, o) => { setAdd(null); setOpen([dt.slice(0, 10)], true); addAt(dt, o); }}
      onClose={back => { const a = add.anchor; setAdd(null); if (back) backTo(a); }} />}
  </div>;
}
