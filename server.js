// Canopy Tag multiplayer relay server. Plain Node.js, no dependencies.
// Runs on Render (uses the PORT it provides), Oracle Cloud, or your own PC (`node server.js`).
//
// Players connect with a WebSocket and join a room by name. The server relays each player's position
// to the others and passes game events (round start, tags, punches...) to everyone in the room in one
// agreed order. The oldest player in a room is its host; the host decides when rounds start and end.
'use strict';
const http = require('http');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
const MAX_ROOM = 10;            // players per room
const MAX_MSG = 4096;           // bytes per message
const rooms = new Map();        // name -> [client]
let nextId = 1;

const fs = require('fs'), path = require('path');
// names other players see are filtered here too, so a modified game can't get around it
const BADW = /(fu+c?k|sh[i1]t|b[i1]tch|c[u\*]nt|n[i1]gg|f[a@]gg?|wh[o0]re|sl[u\*]t|d[i1]ck|c[o0]ck|puss|p[e3]n[i1]s|v[a@]g[i1]n|s[e3]x|p[o0]rn|r[a@]p[e3]|n[a@]z[i1]|h[i1]tl|k[i1]ll ?y|a(ss|rse)h)/i;
function cleanName(n) { n = String(n || '').replace(/[^A-Za-z0-9 _.-]/g, '').trim().slice(0, 12); return !n || BADW.test(n.replace(/[ _.-]/g, '')) ? 'Monke' + (100 + Math.floor(Math.random() * 900)) : n; }
// the game itself (the store's web app) is served from ./play at /play/
const PLAY = path.join(__dirname, 'play');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
  '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.css': 'text/css' };
function serveFile(res, file, cache) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': cache, 'access-control-allow-origin': '*' });
    res.end(data);
  });
}
let testPage = null;  // the multiplayer test page, served at /test
try { testPage = fs.readFileSync(path.join(__dirname, 'multiplayer-test.html')); } catch (e) {}
const reports = [];             // problem reports sent by the Quest app (newest last), readable at /logs
const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/log') {   // the native Quest app sends its startup log here when it fails to start
    let body = '';
    req.on('data', (d) => { if (body.length < 60000) body += d; });
    req.on('end', () => {
      reports.push(`----- ${new Date().toISOString()} -----\n${body.slice(0, 60000)}`);
      while (reports.length > 30) reports.shift();
      res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok');
    });
    return;
  }
  const u = (req.url || '/').split('?')[0];
  if (u === '/play') { res.writeHead(301, { location: '/play/' }); res.end(); return; }
  if (u.startsWith('/play/')) {
    const rel = decodeURIComponent(u.slice(6)) || 'index.html', file = path.join(PLAY, rel);
    if (!file.startsWith(PLAY + path.sep) || rel.includes('..')) { res.writeHead(403); res.end(); return; }
    // the page and the service worker are always checked for updates; images can be cached
    serveFile(res, file, /\.(png)$/.test(rel) ? 'public, max-age=86400' : 'no-cache'); return;
  }
  if (u === '/privacy') { res.writeHead(301, { location: '/play/privacy.html' }); res.end(); return; }
  if (u === '/.well-known/assetlinks.json') {   // proves to the Quest that the store app and this website belong together
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(process.env.ASSETLINKS_JSON || (fs.existsSync(path.join(__dirname, 'assetlinks.json')) ? fs.readFileSync(path.join(__dirname, 'assetlinks.json')) : '[]'));
    return;
  }
  if (req.url === '/test' && testPage) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(testPage); return; }
  if (req.url === '/logs') {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(reports.length ? reports.slice().reverse().join('\n\n') : 'no reports yet');
    return;
  }
  // Render checks that the service answers HTTP; this page also lets you see that it's up.
  const n = [...rooms.values()].reduce((a, r) => a + r.length, 0);
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end(`Canopy Tag server OK\nplayers online: ${n}\nrooms: ${rooms.size}\n`);
});

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if ((req.headers.upgrade || '').toLowerCase() !== 'websocket' || !key) return sock.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
             `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  const c = { id: nextId++, sock, room: null, buf: Buffer.alloc(0), name: 'Monke', col: 0, alive: true, closed: false, frag: [] };
  sock.on('data', (d) => { c.alive = true; c.buf = Buffer.concat([c.buf, d]); readFrames(c); });
  sock.on('close', () => drop(c));
  sock.on('error', () => drop(c));
});

// ---- WebSocket framing (RFC 6455) ----
function readFrames(c) {
  while (c.buf.length >= 2) {
    const b0 = c.buf[0], b1 = c.buf[1], fin = b0 & 0x80, op = b0 & 0x0f, masked = b1 & 0x80;
    let len = b1 & 0x7f, off = 2;
    if (len === 126) { if (c.buf.length < 4) return; len = c.buf.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (c.buf.length < 10) return; len = Number(c.buf.readBigUInt64BE(2)); off = 10; }
    if (len > MAX_MSG * 4) return drop(c);
    const need = off + (masked ? 4 : 0) + len;
    if (c.buf.length < need) return;
    let data = c.buf.subarray(off + (masked ? 4 : 0), need);
    if (masked) { const m = c.buf.subarray(off, off + 4); data = Buffer.from(data); for (let i = 0; i < data.length; i++) data[i] ^= m[i & 3]; }
    c.buf = c.buf.subarray(need);
    if (op === 0x8) return drop(c);                                  // close
    if (op === 0x9) { sendRaw(c, 0xA, data); continue; }             // ping -> pong
    if (op === 0xA) continue;                                        // pong
    if (op === 0x1 || op === 0x0) {                                  // text (or continuation)
      c.frag.push(data);
      if (fin) { const msg = Buffer.concat(c.frag).toString('utf8'); c.frag = []; if (msg.length <= MAX_MSG) onMessage(c, msg); }
    }
  }
}
function sendRaw(c, op, payload) {
  if (c.closed) return;
  const len = payload.length;
  const head = len < 126 ? Buffer.from([0x80 | op, len]) : len < 65536 ? Buffer.from([0x80 | op, 126, len >> 8, len & 255])
    : (() => { const h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); return h; })();
  try { c.sock.write(Buffer.concat([head, payload])); } catch (e) { drop(c); }
}
const send = (c, obj) => sendRaw(c, 0x1, Buffer.from(typeof obj === 'string' ? obj : JSON.stringify(obj)));

// ---- rooms ----
function roomInfo(room) { const r = rooms.get(room) || []; return { host: r[0] ? r[0].id : 0, players: r.map((p) => ({ id: p.id, name: p.name, col: p.col })) }; }
function broadcast(room, obj, except) { const s = JSON.stringify(obj); for (const p of rooms.get(room) || []) if (p !== except) send(p, s); }
function leaveRoom(c) {
  if (!c.room) return;
  const room = c.room, r = rooms.get(room) || [], wasHost = r[0] === c;
  rooms.set(room, r.filter((p) => p !== c)); c.room = null;
  if (!rooms.get(room).length) { rooms.delete(room); return; }
  broadcast(room, { t: 'leave', id: c.id, host: rooms.get(room)[0].id, hostChanged: wasHost });
}
function drop(c) { if (c.closed) return; leaveRoom(c); c.closed = true; try { c.sock.destroy(); } catch (e) {} }

// ---- admin (Super Ape): only someone who knows ADMIN_CODE (set it in Render's Environment settings) gets it.
// The server checks the code, and won't pass on Super Ape's powers (laser eyes, ripping in half) from anyone else.
// Owner codes live only in Render's Environment settings, never in the game's files:
//   ADMIN_CODE  -> Super Ape (laser eyes, rip in half)      STRONG_CODE -> 5x strength
const envCode = (k) => String(process.env[k] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const ADMIN_CODE = envCode('ADMIN_CODE'), STRONG_CODE = envCode('STRONG_CODE');
function codeIs(code, secret) {
  if (!secret) return false;
  const a = Buffer.from(String(code || '').toUpperCase()), b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function onMessage(c, text) {
  let m; try { m = JSON.parse(text); } catch (e) { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'admin') {   // a player typed a code the game doesn't know: maybe it's the admin code
    c.adminTries = (c.adminTries || 0) + 1;
    if (c.adminTries > 5) return send(c, { t: 'admin', ok: false, msg: 'Too many tries' });
    const kind = codeIs(m.code, ADMIN_CODE) ? 'sa' : codeIs(m.code, STRONG_CODE) ? 'strong' : '';
    if (kind === 'sa') c.admin = true; if (kind === 'strong') c.strong = true;
    send(c, { t: 'admin', ok: !!kind, kind, silent: !!m.silent, code: m.silent ? String(m.code || '').slice(0, 16) : undefined });
    if (kind) c.adminTries = 0;
    return;
  }
  if (m.t === 'join') {
    const room = String(m.room || 'main').replace(/[^a-z0-9-]/gi, '').slice(0, 16).toLowerCase() || 'main';
    c.name = cleanName(m.name);
    c.col = Math.max(0, Math.min(6, m.col | 0));
    leaveRoom(c);
    const r = rooms.get(room) || [];
    if (r.length >= MAX_ROOM) return send(c, { t: 'full', room });
    r.push(c); rooms.set(room, r); c.room = room;
    send(c, { t: 'welcome', id: c.id, room, ...roomInfo(room) });
    broadcast(room, { t: 'join', id: c.id, name: c.name, col: c.col, host: roomInfo(room).host }, c);
  } else if (!c.room) {
    return;
  } else if (m.t === 's') {                       // position update: to everyone else
    if (!c.admin) { delete m.sm; delete m.lz; }   // only the admin can be Super Ape
    if (!c.strong) delete m.x5;
    m.i = c.id; broadcast(c.room, m, c);
  } else if (m.t === 'ev') {
    if (!c.admin && (m.e === 'tear' || m.e === 'zap')) return;   // laser eyes and ripping in half are Super Ape's                      // game event: to everyone, sender included, so all apply it in the same order
    m.i = c.id; m.host = roomInfo(c.room).host; broadcast(c.room, m);
  } else if (m.t === 'vc') {                      // voice: a short chunk of 12 kHz mu-law audio, to everyone else in the room (never stored)
    if (typeof m.d !== 'string' || m.d.length > 1400 || !/^[A-Za-z0-9+/=]*$/.test(m.d)) return;
    const now = Date.now(); if (now - (c.vcT || 0) > 1000) { c.vcT = now; c.vcN = 0; } if (++c.vcN > 40) return;   // at most 40 chunks a second
    broadcast(c.room, {t: 'vc', i: c.id, d: m.d}, c);
  } else if (m.t === 'leave') {
    leaveRoom(c);
  }
}

// drop players that stopped answering (closed the app without saying goodbye)
setInterval(() => {
  for (const r of rooms.values()) for (const c of r) {
    if (!c.alive) { drop(c); continue; }
    c.alive = false; sendRaw(c, 0x9, Buffer.alloc(0));
  }
}, 15000);

server.listen(PORT, () => console.log(`Canopy Tag server listening on port ${PORT}`));
