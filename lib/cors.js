// The phone apps run the same page from inside the app, so their requests come from these fixed origins.
const APPS = new Set(['capacitor://localhost', 'https://localhost']);
export const cors = req => { const o = req.headers.get('origin'); return APPS.has(o) ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-max-age': '86400', vary: 'origin' } : {}; };
