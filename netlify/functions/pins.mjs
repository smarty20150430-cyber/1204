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
const cleanSid = (s) => String(s || "").replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, "").slice(0, 8);
const list = (all) =>
  Object.entries(all).map(([sid, v]) => ({ sid, name: v.name || "", pin: v.pin, created: v.created }))
    .sort((a, b) => (a.sid < b.sid ? -1 : 1));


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


// 관리자 비밀번호: 관리 화면에서 바꾼 값(저장소에 암호화해 보관)이 있으면 그것을, 없으면 Netlify 환경 변수 ADMIN_KEY를 씁니다.
const sha = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function keyOk(k) {
  const cfg = await getStore({ name: "config", consistency: "strong" }).get("admin", { type: "json" });
  if (cfg && cfg.hash) return cfg.hash === (await sha(cfg.salt + String(k || "")));
  return !!process.env.ADMIN_KEY && String(k || "") === process.env.ADMIN_KEY;
}
async function hasKey() {
  const cfg = await getStore({ name: "config", consistency: "strong" }).get("admin", { type: "json" });
  return !!(cfg && cfg.hash) || !!process.env.ADMIN_KEY;
}

async function adminCheck(req, key) {
  const k = "admin_" + clientIp(req);
  const m = await lockedMin(k);
  if (m) return reply({ ok: false, error: `관리자 키를 5번 이상 틀려서 잠겼습니다. ${m}분 뒤에 다시 시도하세요.` }, 429);
  if (!(await keyOk(key))) {
    const f = await noteFail(k);
    await new Promise((r) => setTimeout(r, 500));
    return reply({ ok: false, error: f.locked ? "관리자 키를 5번 틀려서 5분 동안 잠겼습니다." : `관리자 키가 맞지 않습니다. (남은 기회 ${f.left}번)` }, f.locked ? 429 : 401);
  }
  await clearFail(k);
  return null;
}

async function missList(all) {
  const m = getStore({ name: "misses", consistency: "strong" });
  const { blobs } = await m.list();
  const out = [];
  for (const b of blobs) {
    if (all[b.key]) { await m.delete(b.key); continue; }        // 이미 비밀번호가 생긴 학번은 목록에서 제거
    const r = await m.get(b.key, { type: "json" });
    if (r) out.push(r);
  }
  return out.sort((a, b) => (a.sid < b.sid ? -1 : 1));
}

export default async (req) => {
  if (!(await hasKey())) return reply({ ok: false, error: "관리자 비밀번호가 아직 설정되지 않았습니다." }, 500);
  const store = getStore({ name: "pins", consistency: "strong" });
  const all = (await store.get("all", { type: "json" })) || {};

  if (req.method === "GET") {
    const bad = await adminCheck(req, new URL(req.url).searchParams.get("key"));
    if (bad) return bad;
    return reply({ ok: true, pins: list(all), misses: await missList(all) });
  }
  if (req.method !== "POST") return reply({ ok: false, error: "지원하지 않는 요청입니다." }, 405);
  let d;
  try { d = await req.json(); } catch { return reply({ ok: false, error: "형식이 올바르지 않습니다." }, 400); }
  const bad = await adminCheck(req, d.key);
  if (bad) return bad;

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
    return reply({ ok: true, made, pins: list(all), misses: await missList(all) });
  }
  if (d.action === "regen") {
    const sid = cleanSid(d.sid);
    if (!all[sid]) return reply({ ok: false, error: "없는 학번입니다." }, 404);
    all[sid].pin = rnd(); all[sid].created = now;
    await store.setJSON("all", all);
    return reply({ ok: true, pins: list(all), misses: await missList(all) });
  }
  if (d.action === "setKey") {
    const nk = String(d.newKey || "").trim();
    if (nk.length < 4 || nk.length > 40) return reply({ ok: false, error: "새 비밀번호는 4자 이상 40자 이하로 정하세요." }, 400);
    const salt = crypto.randomUUID();
    await getStore({ name: "config", consistency: "strong" }).setJSON("admin", { salt, hash: await sha(salt + nk), changed: new Date().toISOString() });
    return reply({ ok: true, changed: true, pins: list(all), misses: await missList(all) });
  }
  if (d.action === "clearMisses") {
    const m = getStore({ name: "misses", consistency: "strong" });
    const { blobs } = await m.list();
    for (const b of blobs) await m.delete(b.key);
    return reply({ ok: true, pins: list(all), misses: [] });
  }
  if (d.action === "delete") {
    (d.sids || []).forEach((s) => delete all[cleanSid(s)]);
    await store.setJSON("all", all);
    return reply({ ok: true, pins: list(all), misses: await missList(all) });
  }
  return reply({ ok: false, error: "알 수 없는 작업입니다." }, 400);
};

export const config = { path: "/api/pins" };
