// 학생 제출 저장: POST /api/submit  →  Netlify Blobs 'results' 저장소에 한 건씩 저장
// 학번 + 비밀번호(난수 3자리)가 맞아야 제출됩니다. 비밀번호는 저장하지 않습니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
const cleanSid = (s) => String(s || "").replace(/\D/g, "").slice(0, 8);

export default async (req) => {
  if (req.method !== "POST") return reply({ ok: false, error: "POST만 받습니다." }, 405);
  const text = await req.text();
  if (text.length > 400000) return reply({ ok: false, error: "제출 내용이 너무 큽니다." }, 413);
  let d;
  try { d = JSON.parse(text); } catch { return reply({ ok: false, error: "형식이 올바르지 않습니다." }, 400); }

  const sid = cleanSid(d.sid);
  const pins = (await getStore("pins").get("all", { type: "json" })) || {};
  if (!sid || !pins[sid]) return reply({ ok: false, error: "등록되지 않은 학번입니다. 선생님께 비밀번호를 받으세요." }, 403);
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
  await getStore("results").setJSON(key, {
    time, student, sid,
    unit: String(d.unit || ""),
    page: String(d.page?.title || ""),
    data: d,
  });
  return reply({ ok: true });
};

export const config = { path: "/api/submit" };
