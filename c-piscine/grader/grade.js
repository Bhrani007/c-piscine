// Compiles and tests a student's C file against one exercise.
// Result: { ok, stage, message }   stage = compile | forbidden | test | timeout | crash | ok

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const HARNESS = fs.readFileSync(path.join(__dirname, 'harness.h'), 'utf8');
const CFLAGS = ['-Wall', '-Wextra', '-Werror', '-std=gnu23'];
const SAN = ['-fsanitize=address,undefined', '-fno-omit-frame-pointer', '-g'];
const CACHE = path.join(os.tmpdir(), 'c-piscine-cache');
fs.mkdirSync(CACHE, { recursive: true });

// Symbols the compiler may add on its own; never counted as forbidden.
const IMPLICIT = new Set(['__stack_chk_fail', '_GLOBAL_OFFSET_TABLE_', '__gmon_start__', 'stdin', 'stdout', 'stderr']);
// gcc rewrites some calls (printf("x\n") becomes puts, fprintf becomes fwrite...)
const REWRITES = { printf: ['puts', 'putchar'], fprintf: ['fwrite', 'fputs', 'fputc'], fputs: ['fwrite', 'fputc'], dprintf: ['write'] };

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = execFile(
      'timeout',
      ['-k', '1', String(opts.timeout || 10), cmd, ...args],
      {
        cwd: opts.cwd,
        env: { PATH: process.env.PATH, LANG: 'C', ...(opts.env || {}) },
        maxBuffer: 4 * 1024 * 1024,
        encoding: 'utf8',
      },
      (err, stdout, stderr) => {
        const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
        resolve({ code, stdout: stdout || '', stderr: stderr || '' });
      },
    );
    if (opts.stdin != null) child.stdin.end(opts.stdin);
    else child.stdin.end();
  });
}

// rename every exported reference function foo -> ref_foo
function renameRef(src, names) {
  let out = src;
  for (const n of names) out = out.replace(new RegExp(`\\b${n}\\b`, 'g'), `ref_${n}`);
  return out;
}

function sourceName(ex) {
  return `${ex.id}.c`;
}

function cleanCompilerOutput(s, dir) {
  return s.split(dir + '/').join('').trim();
}

// Turn a long sanitizer report into the few lines that matter.
function summarizeSanitizer(stderr) {
  const lines = stderr.split('\n');
  const out = [];
  const head = lines.find((l) => /ERROR: (AddressSanitizer|LeakSanitizer)|runtime error:/.test(l));
  if (!head) return null;
  out.push(head.replace(/^==\d+==/, '').replace(/\S*\/cpiscine-[^/]+\//g, '').trim());
  // first frames that point into the student's file or the test
  for (const l of lines) {
    const m = l.match(/#\d+ 0x[0-9a-f]+ in (\S+) (\S+\.c:\d+)/);
    if (m && !/harness\.h|libc|sysdeps|libsanitizer|^\/usr/.test(m[2])) {
      out.push(`    in ${m[1]} ${path.basename(m[2])}`);
      if (out.length > 5) break;
    }
  }
  const sum = lines.find((l) => l.startsWith('SUMMARY:'));
  if (sum) out.push(sum.trim());
  return out.join('\n');
}

function explainSignal(code) {
  if (code === 124 || code === 137) return 'timeout';
  if (code === 139 || code === 134 || code === 136) return 'crash';
  return null;
}

async function checkForbidden(dir, file, ex) {
  const obj = path.join(dir, 'plain.o');
  const c = await run('gcc', [...CFLAGS, '-c', file, '-o', obj], { cwd: dir });
  if (c.code !== 0) return { stage: 'compile', message: cleanCompilerOutput(c.stderr, dir) };
  const nm = await run('nm', ['-u', obj]);
  const used = nm.stdout
    .split('\n')
    .map((l) => l.trim().split(/\s+/).pop())
    .filter(Boolean)
    .map((s) => s.replace(/@.*$/, ''));
  const allowed = new Set([...ex.allowed, ...IMPLICIT, ...ex.allowed.flatMap((f) => REWRITES[f] || [])]);
  const bad = used.filter((s) => !allowed.has(s) && !s.startsWith('__'));
  if (bad.length)
    return {
      stage: 'forbidden',
      message:
        `Forbidden function${bad.length > 1 ? 's' : ''}: ${bad.join(', ')}\n` +
        `Allowed: ${ex.allowed.length ? ex.allowed.join(', ') : 'nothing (no library function)'}` +
        (bad.some((b) => /^(putchar|puts|printf)$/.test(b)) ? '\n(note: the compiler turns printf into putchar/puts)' : ''),
    };
  return null;
}

function writeCommon(dir, ex) {
  fs.writeFileSync(path.join(dir, 'harness.h'), HARNESS);
  for (const [name, body] of Object.entries(ex.files || {}))
    fs.writeFileSync(path.join(dir, name), body);
}

async function gradeFunction(ex, code, dir) {
  writeCommon(dir, ex);
  const student = path.join(dir, sourceName(ex));
  fs.writeFileSync(student, code);
  if (/\bint\s+main\s*\(/.test(code))
    return { stage: 'compile', message: 'Your file must not contain a main function for this exercise.' };

  const forb = await checkForbidden(dir, student, ex);
  if (forb) return forb;

  fs.writeFileSync(path.join(dir, 'ref.c'), renameRef(ex.solution, ex.names));
  const includes = [...ex.headers, ...ex.testHeaders].map((h) => `#include "${h}"`).join('\n');
  const protos = ex.proto.map((p) => `${p}\n${renameRef(p, ex.names)}`).join('\n');
  const body = /piscine_tests\s*\(/.test(ex.test)
    ? ex.test
    : `void piscine_tests(void)\n{\n${ex.test}\n}\n`;
  fs.writeFileSync(
    path.join(dir, 'test.c'),
    `#include "harness.h"\n${includes}\n${protos}\n\n${body}`,
  );
  const bin = path.join(dir, 'test_bin');
  const link = await run(
    'gcc',
    [...SAN, '-w', '-std=gnu23', student, 'ref.c', 'test.c', '-o', bin],
    { cwd: dir, timeout: 30 },
  );
  if (link.code !== 0) return { stage: 'compile', message: cleanCompilerOutput(link.stderr, dir) };

  const r = await run(bin, [], {
    cwd: dir,
    timeout: 6,
    env: {
      ASAN_OPTIONS: `detect_leaks=${ex.leaks ? 1 : 0}:allocator_may_return_null=1`,
      UBSAN_OPTIONS: 'print_stacktrace=1:halt_on_error=1',
    },
  });
  return interpret(r);
}

function interpret(r) {
  if (r.code === 0) return { stage: 'ok' };
  const san = summarizeSanitizer(r.stderr);
  if (san) return { stage: 'crash', message: san };
  const sig = explainSignal(r.code);
  if (sig === 'timeout') return { stage: 'timeout', message: 'Your code took too long (infinite loop?).' };
  if (sig === 'crash') return { stage: 'crash', message: `Your program crashed (exit ${r.code}).\n${r.stderr.trim()}` };
  return { stage: 'test', message: r.stderr.trim() || `Exit status ${r.code}` };
}

async function refBinary(ex) {
  const hash = crypto.createHash('sha1').update(ex.solution).update(JSON.stringify(ex.files || {})).digest('hex');
  const bin = path.join(CACHE, `${ex.id}-${hash.slice(0, 12)}`);
  if (fs.existsSync(bin)) return bin;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpref-'));
  writeCommon(dir, ex);
  fs.writeFileSync(path.join(dir, 'ref.c'), ex.solution);
  const c = await run('gcc', ['-O1', '-w', 'ref.c', '-o', bin], { cwd: dir, timeout: 30 });
  fs.rmSync(dir, { recursive: true, force: true });
  if (c.code !== 0) throw new Error(`reference for ${ex.id} does not compile:\n${c.stderr}`);
  return bin;
}

// run a binary with argv[0] set to ./<exercise>, so both programs see the same name
const EXEC_AS = ['-c', 'exec -a "$0" "$@"'];

function parseProgramTests(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .map((l) => {
      const v = JSON.parse(l);
      return Array.isArray(v) ? { args: v } : v;
    });
}

function shellQuote(a) {
  return /^[A-Za-z0-9_\-+=.,/:]+$/.test(a) ? a : `"${a.replace(/(["\\$`])/g, '\\$1')}"`;
}

function catE(s) {
  return s.replace(/\n/g, '$\n');
}

async function gradeProgram(ex, code, dir) {
  writeCommon(dir, ex);
  const student = path.join(dir, sourceName(ex));
  fs.writeFileSync(student, code);
  const forb = await checkForbidden(dir, student, ex);
  if (forb) return forb;
  const bin = path.join(dir, ex.id);
  const c = await run('gcc', [...CFLAGS, ...SAN, student, '-o', bin], { cwd: dir, timeout: 30 });
  if (c.code !== 0) return { stage: 'compile', message: cleanCompilerOutput(c.stderr, dir) };
  const ref = await refBinary(ex);
  const env = {
    ASAN_OPTIONS: `detect_leaks=${ex.leaks ? 1 : 0}`,
    UBSAN_OPTIONS: 'print_stacktrace=1:halt_on_error=1',
  };
  for (const t of parseProgramTests(ex.test)) {
    const args = t.args || [];
    const [g, e] = await Promise.all([
      run('bash', [...EXEC_AS, `./${ex.id}`, bin, ...args], { cwd: dir, timeout: 5, stdin: t.stdin, env }),
      run('bash', [...EXEC_AS, `./${ex.id}`, ref, ...args], { cwd: dir, timeout: 5, stdin: t.stdin }),
    ]);
    const cmd =
      (t.stdin != null ? `echo -n ${shellQuote(t.stdin)} | ` : '') +
      `./${ex.id}${args.map((a) => ' ' + shellQuote(a)).join('')} | cat -e`;
    const san = summarizeSanitizer(g.stderr);
    if (san) return { stage: 'crash', message: `$ ${cmd}\n${san}` };
    const sig = explainSignal(g.code);
    if (sig === 'timeout') return { stage: 'timeout', message: `$ ${cmd}\nYour program took too long.` };
    if (sig === 'crash') return { stage: 'crash', message: `$ ${cmd}\nYour program crashed (exit ${g.code}).` };
    if (g.stdout !== e.stdout)
      return {
        stage: 'test',
        message: `$ ${cmd}\n--- got:\n${catE(g.stdout) || '(nothing)'}\n--- expected:\n${catE(e.stdout) || '(nothing)'}`,
      };
  }
  return { stage: 'ok' };
}

async function grade(ex, code) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cpiscine-'));
  try {
    const res = ex.type === 'program' ? await gradeProgram(ex, code, dir) : await gradeFunction(ex, code, dir);
    return { ok: res.stage === 'ok', ...res };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// Compile and run the student's own test (their file + an optional main.c), like on their machine.
async function runCode(ex, { code, main, args = [], stdin = '' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cprun-'));
  try {
    writeCommon(dir, ex);
    const student = sourceName(ex);
    fs.writeFileSync(path.join(dir, student), code);
    const srcs = [student];
    if (ex.type !== 'program') {
      fs.writeFileSync(path.join(dir, 'main.c'), main || '');
      srcs.unshift('main.c');
    }
    const c = await run('gcc', [...CFLAGS, ...SAN, ...srcs, '-o', 'a.out'], { cwd: dir, timeout: 30 });
    const cmd = `$ gcc -std=gnu23 -Wall -Wextra -Werror ${srcs.join(' ')} && ./a.out${args.map((a) => ' ' + shellQuote(a)).join('')}`;
    if (c.code !== 0) return { ok: false, cmd, compile: cleanCompilerOutput(c.stderr, dir) };
    const r = await run('bash', [...EXEC_AS, './a.out', path.join(dir, 'a.out'), ...args], {
      cwd: dir,
      timeout: 5,
      stdin,
      env: { ASAN_OPTIONS: 'detect_leaks=0', UBSAN_OPTIONS: 'print_stacktrace=1' },
    });
    const san = summarizeSanitizer(r.stderr);
    const sig = explainSignal(r.code);
    return {
      ok: true,
      cmd,
      stdout: r.stdout.slice(0, 64 * 1024),
      stderr: san || r.stderr.slice(0, 16 * 1024),
      code: r.code,
      note: sig === 'timeout' ? 'Stopped after 5 seconds (infinite loop?)' : null,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { grade, runCode };
