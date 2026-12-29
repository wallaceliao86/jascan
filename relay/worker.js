// 一起記帳・掃描中繼站（Cloudflare Worker）
// App 把收據照片送到這裡，這裡再用存在 Cloudflare 的 Gemini 金鑰轉給 Google。
// 金鑰放在 Worker 的「GEMINI_KEY」密碼設定裡，不會出現在程式碼、App 或任何人的手機上。

const ALLOWED_ORIGINS = ['https://wallaceliao86.github.io']; // 只接受來自這個網站的請求
const UPSTREAM = 'https://generativelanguage.googleapis.com';
const MAX_BODY = 20 * 1024 * 1024;   // 一次最多 20 MB（約 10 張收據照片）
const PER_MINUTE = 30;               // 同一個網路位址每分鐘最多 30 次

const hits = new Map();
function tooMany(ip) {
  const now = Date.now(), win = 60000;
  const list = (hits.get(ip) || []).filter(t => now - t < win);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > PER_MINUTE;
}

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function fail(code, message, origin) {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status: code, headers: { 'Content-Type': 'application/json', ...cors(origin) },
  });
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (!ALLOWED_ORIGINS.includes(origin)) return fail(403, '只接受一起記帳 App 的請求', origin);
    if (!env.GEMINI_KEY) return fail(500, '中繼站還沒設定 GEMINI_KEY', origin);

    const url = new URL(req.url);
    const list = url.pathname === '/v1beta/models' && req.method === 'GET';
    const gen = /^\/v1beta\/models\/gemini-[a-z0-9.\-]+:(generateContent|streamGenerateContent)$/.test(url.pathname) && req.method === 'POST';
    if (!list && !gen) return fail(404, '不支援的路徑', origin);

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
    if (tooMany(ip)) return fail(429, '掃描太頻繁，請等一分鐘再試', origin);
    if (+(req.headers.get('Content-Length') || 0) > MAX_BODY) return fail(413, '照片太大', origin);

    const up = new URL(UPSTREAM + url.pathname);
    for (const [k, v] of url.searchParams) if (k !== 'key') up.searchParams.set(k, v);

    const r = await fetch(up, {
      method: req.method,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY },
      body: gen ? req.body : undefined,
    });
    const h = new Headers();
    for (const k of ['Content-Type', 'Cache-Control']) if (r.headers.get(k)) h.set(k, r.headers.get(k));
    for (const [k, v] of Object.entries(cors(origin))) h.set(k, v);
    return new Response(r.body, { status: r.status, headers: h });
  },
};
