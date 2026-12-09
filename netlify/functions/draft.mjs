// 임시 저장: POST /api/draft {sid, pin, name, ws, log, pad, score}
//           GET  /api/draft?sid=학번&pin=비밀번호
// 학번 + 선생님이 나눠 준 비밀번호(난수 3자리)가 맞아야 저장·불러오기가 됩니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
const cleanSid = (s) => String(s || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, 8);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));


// ---- 잠금: 5번 틀리면 5분 동안 막기 ----
const guard = () => getStore({ name: "guard", consistency: "strong" });
const gkey = (k) => encodeURIComponent(k).slice(0, 200);
async function lockedMin(k) {
  const g = await guard().get(gkey(k), { type: "json" });
  if (g && g.until && Date.parse(g.until) > Date.now()) return Math.ceil((Date.parse(g.until) - Date.now()) / 60000);
  return 0;
}
async function noteFail(k) {
  const s = guard();
  const g = (await s.get(gkey(k), { type: "json" })) || { n: 0 };
  if (g.until && Date.parse(g.until) <= Date.now()) { g.n = 0; delete g.until; }
  g.n = (g.n || 0) + 1;
  if (g.n >= 5) { g.until = new Date(Date.now() + 5 * 60000).toISOString(); g.n = 0; await s.setJSON(gkey(k), g); return { locked: true, left: 0 }; }
  await s.setJSON(gkey(k), g);
  return { locked: false, left: 5 - g.n };
}
async function clearFail(k) { try { await guard().delete(gkey(k)); } catch {} }
const clientIp = (req) => req.headers.get("x-nf-client-connection-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";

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
  const k = "pin_" + sid;
  const m = await lockedMin(k);
  if (m) return `비밀번호를 5번 이상 틀려서 잠겼습니다. ${m}분 뒤에 다시 시도하세요.`;
  if (String(all[sid].pin) !== String(pin || "")) {
    const f = await noteFail(k);
    await wait(500);
    return f.locked ? "비밀번호를 5번 틀려서 5분 동안 잠겼습니다." : `비밀번호가 맞지 않습니다. (남은 기회 ${f.left}번)`;
  }
  await clearFail(k);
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
