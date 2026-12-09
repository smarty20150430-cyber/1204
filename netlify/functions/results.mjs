// 관리자 조회: GET /api/results?key=관리자키  →  저장된 제출 전체
// 관리자 키는 Netlify 환경 변수 ADMIN_KEY 로 설정합니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });

export default async (req) => {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) return reply({ ok: false, error: "ADMIN_KEY 환경 변수가 설정되지 않았습니다." }, 500);
  const key = new URL(req.url).searchParams.get("key") || "";
  if (key !== adminKey) { await new Promise((r) => setTimeout(r, 1500)); return reply({ ok: false, error: "관리자 키가 맞지 않습니다." }, 401); }

  const store = getStore({ name: "results", consistency: "strong" });
  const { blobs } = await store.list();
  const rows = [];
  for (let i = 0; i < blobs.length; i += 50) {           // 50건씩 나눠 읽기
    const part = await Promise.all(blobs.slice(i, i + 50).map((b) => store.get(b.key, { type: "json" })));
    rows.push(...part.filter(Boolean));
  }
  rows.sort((a, b) => (a.time < b.time ? -1 : 1));
  return reply({ ok: true, rows });
};

export const config = { path: "/api/results" };
