const COOKIE = "panrita_session";
const SESSION_SECONDS = 60 * 60 * 24 * 7;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function cookieValue(request, name) {
  const cookies = request.headers.get("Cookie") || "";
  const item = cookies.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signature(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}

async function validSession(request, env) {
  const token = cookieValue(request, COOKIE);
  const [expires, sig] = token.split(".");
  if (!expires || !sig || !/^\d+$/.test(expires) || Number(expires) < Math.floor(Date.now() / 1000)) return false;
  const expected = await signature(expires, env.SESSION_SECRET);
  if (sig.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function cookieHeader(value, maxAge) {
  return `${COOKIE}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

async function handleApi(request, env, url) {
  if (request.method === "POST" && url.pathname === "/api/login") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "Permintaan tidak diizinkan." }, 403);
    let body;
    try { body = await request.json(); } catch { return json({ error: "Format permintaan tidak valid." }, 400); }
    const supplied = String(body.password || "");
    if (!env.APP_PASSWORD || supplied !== env.APP_PASSWORD) return json({ error: "Password salah." }, 401);
    const expires = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
    const sig = await signature(expires, env.SESSION_SECRET);
    return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(`${expires}.${sig}`, SESSION_SECONDS) });
  }

  if (request.method === "POST" && url.pathname === "/api/logout") {
    return json({ ok: true }, 200, { "Set-Cookie": cookieHeader("", 0) });
  }

  if (!(await validSession(request, env))) return json({ error: "Sesi berakhir. Silakan masuk kembali." }, 401);

  if (request.method === "GET" && url.pathname === "/api/state") {
    const row = await env.DB.prepare("SELECT data FROM app_state WHERE id = 1").first();
    if (!row) return json({ initialized: false, items: [], info: {} });
    try {
      const state = JSON.parse(row.data);
      return json({ initialized: true, items: Array.isArray(state.items) ? state.items : [], info: state.info || {} });
    } catch {
      return json({ error: "Data database tidak dapat dibaca." }, 500);
    }
  }

  if (request.method === "PUT" && url.pathname === "/api/state") {
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin) return json({ error: "Permintaan tidak diizinkan." }, 403);
    const raw = await request.text();
    if (raw.length > 1_000_000) return json({ error: "Ukuran data terlalu besar." }, 413);
    let state;
    try { state = JSON.parse(raw); } catch { return json({ error: "Format data tidak valid." }, 400); }
    if (!state || !Array.isArray(state.items) || !state.info || typeof state.info !== "object" || Array.isArray(state.info)) {
      return json({ error: "Struktur data tidak valid." }, 400);
    }
    await env.DB.prepare(
      "INSERT INTO app_state (id, data, updated_at) VALUES (1, ?, CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = CURRENT_TIMESTAMP"
    ).bind(JSON.stringify({ items: state.items, info: state.info })).run();
    return json({ ok: true });
  }

  return json({ error: "Endpoint tidak ditemukan." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try { return await handleApi(request, env, url); }
      catch (error) {
        console.error("Panrita API error:", error);
        return json({ error: "Terjadi kesalahan pada server." }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
