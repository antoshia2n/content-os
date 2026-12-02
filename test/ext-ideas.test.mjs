import test from "node:test";
import assert from "node:assert/strict";
import { ideaFields, parseIds, onRequest, ALLOW_ORIGINS } from "../functions/api/ext/ideas.js";

const MAP = "https://mindmap.shia2n.jp/m/11111111-2222-3333-4444-555555555555";

test("枝の字をネタの名前とメモにする・マップの住所だけ通す", () => {
  assert.deepEqual(ideaFields({ title: " 書けない人は\n材料が無い ", memo: "- a\n- b", mm_url: MAP + "?n=nabc123" }),
    { title: "書けない人は 材料が無い", memo: "- a\n- b", mm_url: MAP + "?n=nabc123" });
  assert.equal(ideaFields({ title: "x", mm_url: "https://evil.example/m/1" }).mm_url, null);
  assert.equal(ideaFields({ title: "x", mm_url: MAP + "?n=a&b=c" }).mm_url, null);
});

test("?ids= は数字だけ・重なりなし・100 件まで", () => {
  assert.deepEqual(parseIds("12, 34,abc,12,,9999999999999999999"), ["12", "34", "9999999999999999999"]);
  assert.equal(parseIds(Array.from({ length: 150 }, (_, i) => i + 1).join(",")).length, 100);
});

test("思考整理くん以外の画面からは呼べない・ログイン無しは断る", async () => {
  const call = (origin, method = "POST") => onRequest({ request: new Request("https://content-os.shia2n.jp/api/ext/ideas", { method, headers: { Origin: origin } }), env: {} });
  assert.equal((await (await call("https://evil.example")).json()).ok, false);
  const pre = await call(ALLOW_ORIGINS[0], "OPTIONS");
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), ALLOW_ORIGINS[0]);
  const r = await (await call(ALLOW_ORIGINS[0])).json();
  assert.equal(r.ok, false);
  assert.match(r.error, /ログイン/);
});

// 2026-11-22 ブレインくん 便B
import { brainFields } from "../functions/api/ext/ideas.js";
test("ブレインくんのネタ：題・本文・ノートの住所（決まった形だけ）", () => {
  const id = "11111111-2222-3333-4444-555555555555";
  const f = brainFields({ title: " 勉強は\n時間の問題 ", memo: "わからない時間", note_id: id });
  assert.equal(f.title, "勉強は 時間の問題");
  assert.equal(f.memo, "わからない時間");
  assert.equal(f.src_url, `https://brain.shia2n.jp/?note=${id}`);
  assert.equal(brainFields({ title: "x", note_id: "../evil" }).src_url, null);
  assert.equal(brainFields({ title: "x" }).memo, "x");
  assert.ok(ALLOW_ORIGINS.includes("https://brain.shia2n.jp"));
});

// 2026-11-11 読書くん 便3
import { bookFields, BOOK_ORIGINS } from "../functions/api/ext/ideas.js";
test("読書くんのメモ：題は 1 行目・メモに出どころ・住所は決まった形だけ", () => {
  const b = "11111111-2222-3333-4444-555555555555", m = "66666666-7777-8888-9999-000000000000";
  const f = bookFields({ text: "問いを選ぶ量で差がつく\n二行目", book: "イシューからはじめよ", page: 44, src_url: `https://dokusho.shia2n.jp/?book=${b}&memo=${m}` });
  assert.equal(f.title, "問いを選ぶ量で差がつく");
  assert.equal(f.memo, "問いを選ぶ量で差がつく\n二行目\n\n— 『イシューからはじめよ』 p.44");
  assert.equal(f.label, "『イシューからはじめよ』 p.44");
  assert.equal(f.src_url, `https://dokusho.shia2n.jp/?book=${b}&memo=${m}`);
  assert.equal(bookFields({ text: "a", src_url: "https://evil.example/?book=x" }).src_url, null);
  assert.equal(bookFields({ text: "a", book: "本" }).label, "『本』");
  assert.ok(BOOK_ORIGINS.includes("https://dokusho.shia2n.jp"));
});

// 2026-12-02 種類と置き場の対応表 便2（11/13 の「セミナー」の名前合わせを置き換え）
import { typeForPlace } from "../functions/api/ext/ideas.js";
test("マップの置き場から種類を逆に引く：表まで合う種類 → フォルダだけの種類・無ければ null（受け箱）", () => {
  const mp = { custom_sem: { f: "seminar" }, x_article: { f: "out", t: "tx" }, note: { f: "out", t: "tn" }, memb: { f: "out" } };
  assert.equal(typeForPlace(mp, { f: "seminar" }), "custom_sem");
  assert.equal(typeForPlace(mp, { f: "seminar", t: "tsh" }), "custom_sem"); // フォルダだけを決めた種類は、どの表のマップでも合う
  assert.equal(typeForPlace(mp, { f: "out", t: "tn" }), "note"); // 表まで合う種類が先
  assert.equal(typeForPlace(mp, { f: "out", t: "other" }), "memb");
  assert.equal(typeForPlace({ x_article: { f: "out", t: "tx" } }, { f: "out" }), null); // 表を決めた種類は、表に入っていないマップには合わない
  assert.equal(typeForPlace(mp, { f: "article" }), null);
  assert.equal(typeForPlace(null, { f: "seminar" }), null);
  assert.equal(typeForPlace(mp, null), null);
});
