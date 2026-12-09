// 관리자 조회: GET /api/results?key=관리자키  →  저장된 제출 전체
// 관리자 키는 Netlify 환경 변수 ADMIN_KEY 로 설정합니다.
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });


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

async function adminCheck(req, key, adminKey) {
  const k = "admin_" + clientIp(req);
  const m = await lockedMin(k);
  if (m) return reply({ ok: false, error: `관리자 키를 5번 이상 틀려서 잠겼습니다. ${m}분 뒤에 다시 시도하세요.` }, 429);
  if ((key || "") !== adminKey) {
    const f = await noteFail(k);
    await new Promise((r) => setTimeout(r, 500));
    return reply({ ok: false, error: f.locked ? "관리자 키를 5번 틀려서 5분 동안 잠겼습니다." : `관리자 키가 맞지 않습니다. (남은 기회 ${f.left}번)` }, f.locked ? 429 : 401);
  }
  await clearFail(k);
  return null;
}

export default async (req) => {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) return reply({ ok: false, error: "ADMIN_KEY 환경 변수가 설정되지 않았습니다." }, 500);
  const bad = await adminCheck(req, new URL(req.url).searchParams.get("key"), adminKey);
  if (bad) return bad;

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
