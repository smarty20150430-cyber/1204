// 임시 저장: POST /api/draft {sid, pin, name, ws, log, pad, score}
//           GET  /api/draft?sid=학번&pin=비밀번호
// 학번 + 선생님이 나눠 준 비밀번호(난수 3자리)가 맞아야 저장·불러오기가 됩니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
const cleanSid = (s) => String(s || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, 8);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function noteMiss(sid) {
  try {
    const m = getStore({ name: "misses", consistency: "strong" });
    const r = (await m.get(sid, { type: "json" })) || { sid, count: 0 };
    r.count++; r.last = new Date().toISOString();
    await m.setJSON(sid, r);
  } catch {}
}

async function check(sid, pin) {
  if (!sid) return "학번을 입력하세요.";
  const all = (await getStore({ name: "pins", consistency: "strong" }).get("all", { type: "json" })) || {};
  if (!all[sid]) { await noteMiss(sid); return `학번 ${sid}은(는) 아직 비밀번호가 없습니다. 선생님께 말씀하세요. (선생님 화면에 자동으로 표시됩니다)`; }
  if (String(all[sid].pin) !== String(pin || "")) { await wait(800); return "비밀번호가 맞지 않습니다."; }
  return null;
}

export default async (req) => {
  const store = getStore({ name: "drafts", consistency: "strong" });
  if (req.method === "GET") {
    const q = new URL(req.url).searchParams;
    const sid = cleanSid(q.get("sid"));
    const err = await check(sid, q.get("pin"));
    if (err) return reply({ ok: false, error: err }, 403);
    const d = await store.get(sid, { type: "json" });
    return reply(d ? { ok: true, found: true, draft: d } : { ok: true, found: false });
  }
  if (req.method !== "POST") return reply({ ok: false, error: "지원하지 않는 요청입니다." }, 405);
  const text = await req.text();
  if (text.length > 4000000) return reply({ ok: false, error: "저장할 내용이 너무 큽니다. 연습장 쪽을 줄여 보세요." }, 413);
  let d;
  try { d = JSON.parse(text); } catch { return reply({ ok: false, error: "형식이 올바르지 않습니다." }, 400); }
  const sid = cleanSid(d.sid);
  const err = await check(sid, d.pin);
  if (err) return reply({ ok: false, error: err }, 403);
  const savedAt = new Date().toISOString();
  await store.setJSON(sid, {
    sid, name: String(d.name || "").trim().slice(0, 30), savedAt,
    ws: d.ws || {}, log: d.log || {}, pad: d.pad || {}, score: d.score || null,
  });
  return reply({ ok: true, savedAt });
};

export const config = { path: "/api/draft" };
