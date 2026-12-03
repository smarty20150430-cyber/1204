// 학생 제출 저장: POST /api/submit  →  Netlify Blobs 'results' 저장소에 한 건씩 저장
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });

export default async (req) => {
  if (req.method !== "POST") return reply({ ok: false, error: "POST만 받습니다." }, 405);
  const text = await req.text();
  if (text.length > 400000) return reply({ ok: false, error: "제출 내용이 너무 큽니다." }, 413);
  let d;
  try { d = JSON.parse(text); } catch { return reply({ ok: false, error: "형식이 올바르지 않습니다." }, 400); }
  const student = typeof d?.student === "string" ? d.student.trim().slice(0, 60) : "";
  if (!student) return reply({ ok: false, error: "이름·학번이 없습니다." }, 400);

  const time = new Date().toISOString();
  const key = `${time}_${crypto.randomUUID().slice(0, 8)}`;
  await getStore("results").setJSON(key, {
    time,
    student,
    unit: String(d.unit || ""),
    page: String(d.page?.title || ""),
    data: d,
  });
  return reply({ ok: true });
};

export const config = { path: "/api/submit" };
