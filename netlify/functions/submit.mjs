// 학생 제출 저장: POST /api/submit  →  Netlify Blobs 'results' 저장소에 한 건씩 저장
// 학번 + 비밀번호(난수 3자리)가 맞아야 제출됩니다. 비밀번호는 저장하지 않습니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
const cleanSid = (s) => String(s || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, 8);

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
  if (String(pins[sid].pin) !== String(d.pin || "")) {
    await new Promise((r) => setTimeout(r, 800));
    return reply({ ok: false, error: "비밀번호가 맞지 않습니다." }, 403);
  }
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
