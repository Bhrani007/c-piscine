#!/usr/bin/env node
// C Piscine — local server.
//   node server.js            → http://localhost:4242
//   PORT=8080 node server.js
// No dependencies: only Node.js and gcc are needed.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { load } = require('./grader/content');
const { grade, runCode } = require('./grader/grade');

const PORT = Number(process.env.PORT) || 4242;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC = path.join(__dirname, 'public');
const MAX_PARALLEL = 4;

let cache = null;
let cacheStamp = '';

// reload the curriculum when a content file changes
function curriculum() {
  const dir = path.join(__dirname, 'content');
  const stamp = fs
    .readdirSync(dir)
    .map((f) => f + fs.statSync(path.join(dir, f)).mtimeMs)
    .join('|');
  if (!cache || stamp !== cacheStamp) {
    cache = load();
    cacheStamp = stamp;
  }
  return cache;
}

function publicExercise(e) {
  const files = {};
  for (const h of e.headers) files[h] = e.files[h];
  return {
    id: e.id,
    unit: e.unit,
    type: e.type,
    allowed: e.allowed,
    proto: e.proto,
    headers: e.headers,
    files,
    leaks: e.leaks,
    subject: e.subject,
  };
}

function publicCurriculum() {
  const c = curriculum();
  return {
    quests: c.quests.map((q) => ({
      id: q.id,
      title: q.title,
      summary: q.summary,
      lesson: q.lesson || '',
      exercises: q.exercises.map(publicExercise),
    })),
    pools: c.pools.map((p) => ({
      id: p.id,
      title: p.title,
      exercises: p.exercises.map(publicExercise),
    })),
    checkpoints: c.checkpoints,
  };
}

// small queue so that many submissions do not overload the machine
let running = 0;
const waiting = [];
function limit(fn) {
  return new Promise((resolve, reject) => {
    const go = () => {
      running++;
      fn()
        .then(resolve, reject)
        .finally(() => {
          running--;
          if (waiting.length) waiting.shift()();
        });
    };
    if (running < MAX_PARALLEL) go();
    else waiting.push(go);
  });
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, max = 200 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) {
        reject(new Error('too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden', 'text/plain');
  fs.readFile(file, (err, data) => {
    if (err) {
      // single page app: unknown paths get the app
      return fs.readFile(path.join(PUBLIC, 'index.html'), (e2, html) =>
        e2 ? send(res, 404, 'not found', 'text/plain') : send(res, 200, html, TYPES['.html']),
      );
    }
    send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/api/curriculum')
      return send(res, 200, publicCurriculum());

    if (req.method === 'GET' && url.pathname.startsWith('/api/solution/')) {
      const key = decodeURIComponent(url.pathname.slice('/api/solution/'.length));
      const ex = curriculum().byId.get(key);
      if (!ex) return send(res, 404, { error: 'unknown exercise' });
      return send(res, 200, { solution: ex.solution });
    }

    if (req.method === 'POST' && url.pathname === '/api/grade') {
      const body = JSON.parse(await readBody(req));
      const ex = curriculum().byId.get(`${body.unit}/${body.id}`);
      if (!ex) return send(res, 404, { error: 'unknown exercise' });
      if (typeof body.code !== 'string') return send(res, 400, { error: 'no code' });
      const t0 = Date.now();
      const result = await limit(() => grade(ex, body.code));
      result.ms = Date.now() - t0;
      return send(res, 200, result);
    }

    if (req.method === 'POST' && url.pathname === '/api/run') {
      const body = JSON.parse(await readBody(req));
      const ex = curriculum().byId.get(`${body.unit}/${body.id}`);
      if (!ex) return send(res, 404, { error: 'unknown exercise' });
      const args = Array.isArray(body.args) ? body.args.map(String).slice(0, 50) : [];
      const result = await limit(() =>
        runCode(ex, { code: String(body.code || ''), main: String(body.main || ''), args, stdin: String(body.stdin || '') }),
      );
      return send(res, 200, result);
    }

    if (req.method === 'GET') return serveStatic(req, res);
    send(res, 405, { error: 'method not allowed' });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: String(err.message || err) });
  }
});

server.listen(PORT, HOST, () => {
  const c = curriculum();
  const n = c.quests.reduce((a, q) => a + q.exercises.length, 0);
  const m = c.pools.reduce((a, p) => a + p.exercises.length, 0);
  console.log(`C Piscine ready on http://localhost:${PORT}`);
  console.log(`  ${c.quests.length} quests, ${n} quest exercises, ${m} checkpoint exercises, ${c.checkpoints.length} checkpoints`);
});
