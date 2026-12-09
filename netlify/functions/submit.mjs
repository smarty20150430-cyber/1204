// 학생 제출 저장: POST /api/submit  →  Netlify Blobs 'results' 저장소에 한 건씩 저장
// 학번 + 비밀번호(난수 3자리)가 맞아야 제출됩니다. 비밀번호는 저장하지 않습니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
const cleanSid = (s) => String(s || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, 8);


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

export default async (req) => {
  if (req.method !== "POST") return reply({ ok: false, error: "POST만 받습니다." }, 405);
  const text = await req.text();
  if (text.length > 400000) return reply({ ok: false, error: "제출 내용이 너무 큽니다." }, 413);
  let d;
  try { d = JSON.parse(text); } catch { return reply({ ok: false, error: "형식이 올바르지 않습니다." }, 400); }

  const sid = cleanSid(d.sid);
  const pins = (await getStore({ name: "pins", consistency: "strong" }).get("all", { type: "json" })) || {};
  if (!sid) return reply({ ok: false, error: "학번을 입력하세요." }, 400);
  if (!pins[sid]) {
    try {
      const m = getStore({ name: "misses", consistency: "strong" });
      const r = (await m.get(sid, { type: "json" })) || { sid, count: 0 };
      r.count++; r.last = new Date().toISOString(); r.name = String(d.name || "").slice(0, 30);
      await m.setJSON(sid, r);
    } catch {}
    return reply({ ok: false, error: `학번 ${sid}은(는) 아직 비밀번호가 없습니다. 선생님께 말씀하세요. (선생님 화면에 자동으로 표시됩니다)` }, 403);
  }
  const lk = "pin_" + sid;
  const lm = await lockedMin(lk);
  if (lm) return reply({ ok: false, error: `비밀번호를 5번 이상 틀려서 잠겼습니다. ${lm}분 뒤에 다시 시도하세요.` }, 429);
  if (String(pins[sid].pin) !== String(d.pin || "")) {
    const f = await noteFail(lk);
    await new Promise((r) => setTimeout(r, 500));
    return reply({ ok: false, error: f.locked ? "비밀번호를 5번 틀려서 5분 동안 잠겼습니다." : `비밀번호가 맞지 않습니다. (남은 기회 ${f.left}번)` }, f.locked ? 429 : 403);
  }
  await clearFail(lk);
  delete d.pin;
  const name = String(d.name || pins[sid].name || "").trim().slice(0, 30);
  const student = (sid + " " + name).trim();
  d.student = student;

  const time = new Date().toISOString();
  const key = `${time}_${crypto.randomUUID().slice(0, 8)}`;
  await getStore({ name: "results", consistency: "strong" }).setJSON(key, {
    time, student, sid,
    unit: String(d.unit || ""),
    page: String(d.page?.title || ""),
    data: d,
  });
  return reply({ ok: true });
};

export const config = { path: "/api/submit" };
