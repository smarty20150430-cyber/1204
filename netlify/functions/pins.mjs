// 학생 비밀번호(난수 3자리) 관리 — 관리자 키가 있어야 보거나 바꿀 수 있습니다.
// GET  /api/pins?key=관리자키                      → 목록
// POST /api/pins {key, action, ...}
//   action:"generate" list:[{sid,name}] overwrite:true|false  → 없는 학번(또는 전부)에 새 번호
//   action:"regen"  sid  → 한 명 새 번호
//   action:"delete" sids:[…] → 삭제
import { getStore } from "@netlify/blobs";

const reply = (obj, status = 200) =>
  Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
const rnd = () => String(crypto.getRandomValues(new Uint16Array(1))[0] % 1000).padStart(3, "0");
const cleanSid = (s) => String(s || "").replace(/\D/g, "").slice(0, 8);
const list = (all) =>
  Object.entries(all).map(([sid, v]) => ({ sid, name: v.name || "", pin: v.pin, created: v.created }))
    .sort((a, b) => (a.sid < b.sid ? -1 : 1));

export default async (req) => {
  const adminKey = process.env.ADMIN_KEY;
  if (!adminKey) return reply({ ok: false, error: "ADMIN_KEY 환경 변수가 설정되지 않았습니다." }, 500);
  const store = getStore("pins");
  const all = (await store.get("all", { type: "json" })) || {};

  if (req.method === "GET") {
    if ((new URL(req.url).searchParams.get("key") || "") !== adminKey) return reply({ ok: false, error: "관리자 키가 맞지 않습니다." }, 401);
    return reply({ ok: true, pins: list(all) });
  }
  if (req.method !== "POST") return reply({ ok: false, error: "지원하지 않는 요청입니다." }, 405);
  let d;
  try { d = await req.json(); } catch { return reply({ ok: false, error: "형식이 올바르지 않습니다." }, 400); }
  if ((d.key || "") !== adminKey) return reply({ ok: false, error: "관리자 키가 맞지 않습니다." }, 401);

  const now = new Date().toISOString();
  if (d.action === "generate") {
    let made = 0;
    for (const it of (d.list || []).slice(0, 2000)) {
      const sid = cleanSid(it.sid);
      if (!sid) continue;
      const name = String(it.name || "").trim().slice(0, 30);
      if (!all[sid] || d.overwrite) { all[sid] = { pin: rnd(), name: name || all[sid]?.name || "", created: now }; made++; }
      else if (name) all[sid].name = name;
    }
    await store.setJSON("all", all);
    return reply({ ok: true, made, pins: list(all) });
  }
  if (d.action === "regen") {
    const sid = cleanSid(d.sid);
    if (!all[sid]) return reply({ ok: false, error: "없는 학번입니다." }, 404);
    all[sid].pin = rnd(); all[sid].created = now;
    await store.setJSON("all", all);
    return reply({ ok: true, pins: list(all) });
  }
  if (d.action === "delete") {
    (d.sids || []).forEach((s) => delete all[cleanSid(s)]);
    await store.setJSON("all", all);
    return reply({ ok: true, pins: list(all) });
  }
  return reply({ ok: false, error: "알 수 없는 작업입니다." }, 400);
};

export const config = { path: "/api/pins" };
