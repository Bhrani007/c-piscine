// Loads the curriculum from content/*.piscine files.
//
// File format (one quest or one exam pool per file):
//
//   @@QUEST q01                 or  @@POOL exam
//   title: First steps
//   summary: one line
//   @@LESSON                    (Arabic markdown, optional)
//   ...
//   @@EXERCISE ft_putchar
//   type: function | program
//   allowed: write, malloc
//   proto: void ft_putchar(char c);
//   names: ft_putchar            (functions renamed ref_* in the solution; default = proto names)
//   header: ft_list.h            (a header file given to the student, defined by @@FILE)
//   testheader: list_test.h      (a helper only included by the test, hidden from the student)
//   leaks: yes                   (turn on LeakSanitizer)
//   @@SUBJECT
//   markdown shown to the student
//   @@SOLUTION
//   reference C code
//   @@TEST
//   function: C code; either a full `void piscine_tests(void) {...}` or only its body
//   program:  one test per line, JSON array of args, or {"args":[..],"stdin":".."}
//   @@FILE ft_list.h
//   content of a shared header

const fs = require('fs');
const path = require('path');

const CONTENT_DIR = path.join(__dirname, '..', 'content');

function parseMeta(lines) {
  const meta = {};
  for (const l of lines) {
    const m = l.match(/^([a-z_]+):\s*(.*)$/);
    if (m) {
      if (m[1] === 'proto') (meta.proto = meta.proto || []).push(m[2]);
      else meta[m[1]] = m[2].trim();
    }
  }
  return meta;
}

function protoName(p) {
  // "char *ft_strdup(char *src);" -> ft_strdup ; handles function-pointer params
  const m = p.match(/([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
  return m ? m[1] : null;
}

function parseFile(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const unit = { files: {}, exercises: [] };
  let section = null; // {kind, name, lines}
  const sections = [];
  for (const line of lines) {
    const m = line.match(/^@@([A-Z]+)\s*(.*)$/);
    if (m) {
      section = { kind: m[1], arg: m[2].trim(), lines: [] };
      sections.push(section);
    } else if (section) section.lines.push(line);
  }
  const trim = (ls) => ls.join('\n').replace(/^\n+|\s+$/g, '') + '\n';
  let ex = null;
  for (const s of sections) {
    switch (s.kind) {
      case 'QUEST':
      case 'POOL':
        unit.kind = s.kind.toLowerCase();
        unit.id = s.arg;
        Object.assign(unit, parseMeta(s.lines));
        break;
      case 'LESSON':
        unit.lesson = trim(s.lines);
        break;
      case 'EXERCISE':
        ex = { id: s.arg, ...parseMeta(s.lines) };
        ex.type = ex.type || 'function';
        ex.proto = ex.proto || [];
        ex.names = ex.names
          ? ex.names.split(/[\s,]+/).filter(Boolean)
          : ex.proto.map(protoName).filter(Boolean);
        ex.allowed = (ex.allowed || '').split(/[\s,]+/).filter(Boolean);
        ex.headers = (ex.header || '').split(/[\s,]+/).filter(Boolean);
        ex.testHeaders = (ex.testheader || '').split(/[\s,]+/).filter(Boolean);
        ex.leaks = /^(yes|true|1)$/i.test(ex.leaks || '');
        ex.level = ex.level ? Number(ex.level) : undefined;
        unit.exercises.push(ex);
        break;
      case 'SUBJECT':
        ex.subject = trim(s.lines);
        break;
      case 'SOLUTION':
        ex.solution = trim(s.lines);
        break;
      case 'TEST':
        ex.test = trim(s.lines);
        break;
      case 'FILE':
        unit.files[s.arg] = trim(s.lines);
        break;
      default:
        throw new Error(`${file}: unknown section @@${s.kind}`);
    }
  }
  for (const e of unit.exercises) {
    e.unit = unit.id;
    e.files = {};
    for (const h of [...e.headers, ...e.testHeaders]) {
      if (!unit.files[h]) throw new Error(`${file}: ${e.id} needs missing @@FILE ${h}`);
      e.files[h] = unit.files[h];
    }
    for (const k of ['subject', 'solution', 'test'])
      if (!e[k]) throw new Error(`${file}: exercise ${e.id} has no @@${k.toUpperCase()}`);
  }
  return unit;
}

function load() {
  const quests = [];
  const pools = [];
  for (const f of fs.readdirSync(CONTENT_DIR).sort()) {
    if (!f.endsWith('.piscine')) continue;
    const u = parseFile(path.join(CONTENT_DIR, f));
    if (u.kind === 'quest') quests.push(u);
    else {
      // several files may add exercises to the same pool
      const same = pools.find((p) => p.id === u.id);
      if (same) {
        same.exercises.push(...u.exercises);
        Object.assign(same.files, u.files);
      } else pools.push(u);
    }
  }
  const checkpoints = JSON.parse(
    fs.readFileSync(path.join(CONTENT_DIR, 'checkpoints.json'), 'utf8'),
  );
  const byId = new Map();
  for (const u of [...quests, ...pools])
    for (const e of u.exercises) {
      const key = `${u.id}/${e.id}`;
      if (byId.has(key)) throw new Error(`duplicate exercise ${key}`);
      byId.set(key, e);
    }
  for (const cp of checkpoints)
    for (const lv of cp.levels)
      for (const ref of lv.pool)
        if (!byId.has(ref)) throw new Error(`checkpoint ${cp.id}: unknown exercise ${ref}`);
  return { quests, pools, checkpoints, byId };
}

module.exports = { load, parseFile };
