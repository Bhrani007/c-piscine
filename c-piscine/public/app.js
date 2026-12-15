// C Piscine — single page app (no framework, no build step).
(function () {
  'use strict';

  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) => window.MD.esc(String(s));
  const app = $('#app');

  // ================= state =================
  const DATA = { quests: [], pools: [], checkpoints: [], ex: new Map() };
  const KEY = 'cpiscine:v1';
  let store = loadStore();

  function loadStore() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.v === 1) return s;
    } catch (_) { /* ignore */ }
    return { v: 1, passed: {}, tries: {}, drafts: {}, mains: {}, exams: {}, active: null };
  }
  function save() {
    localStorage.setItem(KEY, JSON.stringify(store));
  }
  const exKey = (unit, id) => `${unit}/${id}`;
  const isPassed = (k) => Boolean(store.passed[k]);

  // ================= api =================
  async function api(path, body) {
    const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    return res.json();
  }

  // ================= helpers =================
  function questNumber(q) {
    return q.id.replace(/^q0?/, '').padStart(2, '0');
  }
  function questProgress(q) {
    const done = q.exercises.filter((e) => isPassed(exKey(q.id, e.id))).length;
    return { done, total: q.exercises.length };
  }
  function totals() {
    let done = 0;
    let total = 0;
    for (const q of DATA.quests) {
      const p = questProgress(q);
      done += p.done;
      total += p.total;
    }
    return { done, total };
  }
  function levelWeights(n) {
    const sum = (n * (n + 1)) / 2;
    return Array.from({ length: n }, (_, k) => ((k + 1) / sum) * 100);
  }
  function fmtPct(x) {
    return `${(Math.round(x * 10) / 10).toFixed(1)}%`;
  }
  function bestScore(cpId) {
    const h = (store.exams[cpId] && store.exams[cpId].history) || [];
    return h.length ? Math.max(...h.map((r) => r.score)) : null;
  }
  function scoreColor(score) {
    if (score === null) return '#55555c';
    if (score >= 99.9) return 'var(--teal)';
    if (score >= 50) return 'var(--yellow)';
    if (score > 0) return 'var(--salmon)';
    return 'var(--pink)';
  }

  function starter(ex) {
    if (ex.type === 'program') {
      const stdio = ex.allowed.some((f) => /^(getchar|getline|printf|putchar|fputs)$/.test(f));
      const usesArgs = /argument/i.test(ex.subject.replace(/arguments are ignored/gi, ''));
      return (
        (stdio ? '#include <stdio.h>\n' : '#include <unistd.h>\n') +
        (usesArgs ? '\nint\tmain(int argc, char **argv)\n' : '\nint\tmain(void)\n') +
        '{\n\t\n\treturn (0);\n}\n'
      );
    }
    const inc = [];
    const sig = ex.proto.join(' ');
    if (/\bsize_t\b/.test(sig) && !ex.allowed.some((f) => f === 'malloc' || f === 'free' || f === 'write'))
      inc.push('#include <stddef.h>');
    if (/\bu?int(8|16|32|64)_t\b/.test(sig)) inc.push('#include <stdint.h>');
    if (/\bva_list\b|\.\.\./.test(sig)) inc.push('#include <stdarg.h>');
    if (ex.allowed.includes('write')) inc.push('#include <unistd.h>');
    if (ex.allowed.some((f) => f === 'malloc' || f === 'free')) inc.push('#include <stdlib.h>');
    for (const h of ex.headers) inc.push(`#include "${h}"`);
    const fns = ex.proto.map((p) => {
      const m = p.replace(/;\s*$/, '').match(/^(.*?)([A-Za-z_]\w*)\s*\((.*)\)\s*$/s);
      if (!m) return p.replace(/;\s*$/, '') + '\n{\n\t\n}\n';
      let ret = m[1].trim();
      let stars = '';
      while (ret.endsWith('*')) {
        stars += '*';
        ret = ret.slice(0, -1).trim();
      }
      return `${ret}\t${stars}${m[2]}(${m[3]})\n{\n\t\n}\n`;
    });
    return (inc.length ? inc.join('\n') + '\n\n' : '') + fns.join('\n');
  }

  const PROTO_RE = /^\s*(?:const\s+)?(?:unsigned\s+|signed\s+)?(?:void|char|int|long|short|double|float|bool|size_t|ssize_t|u?int(?:8|16|32|64)_t|t_\w+)(?:\s+|\s*\*+\s*)\w+\s*\(.*\)\s*;\s*$/;

  // Build a main.c from the "Usage" part of the subject, so the student can try their function.
  function starterMain(ex) {
    const blocks = [...ex.subject.matchAll(/```c\n([\s\S]*?)```/g)].map((m) => m[1]);
    // the Usage block is the last C block of the subject (when it is more than prototypes)
    const lastBlock = blocks[blocks.length - 1] || '';
    const onlyDecl = lastBlock.split('\n').every((l) => !l.trim() || PROTO_RE.test(l) || /^\s*#/.test(l));
    const usage = blocks.length > 1 && !onlyDecl ? lastBlock : '';
    const head = ['#include <stdio.h>', '#include <stdlib.h>', '#include <string.h>', '#include <stdint.h>', '#include <unistd.h>'];
    for (const h of ex.headers) head.push(`#include "${h}"`);
    const protos = ex.proto.join('\n');
    if (usage && /\bmain\s*\(/.test(usage))
      return `${head.join('\n')}\n\n${protos}\n\n${usage.replace(/^#include.*\n/gm, '').trim()}\n`;
    const top = [];
    const body = [];
    for (const line of (usage || '').split('\n')) {
      if (/^\w[\w\s*]*\s+\**\w+\s*\([^;]*\)\s*\{.*\}\s*$/.test(line) || /^\s*(typedef|struct|#)/.test(line)) top.push(line);
      else if (PROTO_RE.test(line)) top.push(line);
      else body.push(line);
    }
    // with no usage code, call the functions that take no argument (ft_print_numbers...)
    const noArg = ex.proto.map((p) => p.match(/^void\s+(\w+)\s*\(\s*void\s*\)/)).filter(Boolean);
    const inner = body.filter((l) => l.trim()).length
      ? body.map((l) => (l.trim() ? '\t' + l : '')).join('\n').replace(/^\n+|\n+$/g, '')
      : noArg.length
        ? noArg.map((m) => `\t${m[1]}();`).join('\n')
        : '\t/* call your function here and print the result */';
    return `${head.join('\n')}\n\n${protos}\n${top.length ? '\n' + top.join('\n') + '\n' : ''}\nint\tmain(void)\n{\n${inner}\n\treturn (0);\n}\n`;
  }

  // split a command line like the shell does (quotes supported)
  function parseArgs(s) {
    const out = [];
    let cur = '';
    let q = null;
    let has = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === q) q = null;
        else if (c === '\\' && q === '"' && i + 1 < s.length) cur += s[++i];
        else cur += c;
      } else if (c === '"' || c === "'") {
        q = c;
        has = true;
      } else if (/\s/.test(c)) {
        if (cur || has) out.push(cur);
        cur = '';
        has = false;
      } else if (c === '\\' && i + 1 < s.length) {
        cur += s[++i];
        has = true;
      } else {
        cur += c;
        has = true;
      }
    }
    if (cur || has) out.push(cur);
    return out;
  }

  function nextExercise(unit, id) {
    if (unit === 'exam') return null;
    const qi = DATA.quests.findIndex((q) => q.id === unit);
    const q = DATA.quests[qi];
    const i = q.exercises.findIndex((e) => e.id === id);
    if (i + 1 < q.exercises.length) return { unit, id: q.exercises[i + 1].id };
    const nq = DATA.quests[qi + 1];
    return nq ? { unit: nq.id, id: nq.exercises[0].id } : null;
  }

  // ================= header =================
  function setCrumbs(items) {
    $('#crumbs').innerHTML = items
      .map((it, i) => {
        const last = i === items.length - 1;
        const part = last || !it.href ? `<span class="${last ? 'here' : ''}">${esc(it.label)}</span>` : `<a href="${it.href}">${esc(it.label)}</a>`;
        return (i ? '<span class="sep">/</span>' : '') + part;
      })
      .join('');
  }
  function refreshHeader() {
    const t = totals();
    $('#xp').innerHTML = `<b>${t.done}</b> / ${t.total} ★`;
    const slot = $('#exam-slot');
    const a = store.active;
    if (a && Date.now() < a.ends && !location.hash.startsWith('#/exam/')) {
      const cp = DATA.checkpoints.find((c) => c.id === a.cp);
      slot.innerHTML = `<a class="exam-pill" href="#/exam/${a.cp}">● ${esc(cp ? cp.title : a.cp)} — ${fmtTime(a.ends - Date.now())}</a>`;
    } else slot.innerHTML = '';
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  // menu: export / import / reset
  $('#menu-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('#menu').classList.toggle('open');
  });
  document.addEventListener('click', () => $('#menu').classList.remove('open'));
  $('#menu').addEventListener('click', (e) => {
    e.stopPropagation();
    const act = e.target.dataset.act;
    if (act === 'export') {
      const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `c-piscine-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } else if (act === 'reset') {
      if (confirm('Delete ALL your progress, code and checkpoint history? This cannot be undone.')) {
        localStorage.removeItem(KEY);
        store = loadStore();
        route();
      }
    }
    $('#menu').classList.remove('open');
  });
  $('#import-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const s = JSON.parse(await f.text());
      if (s.v !== 1) throw new Error('bad file');
      store = s;
      save();
      route();
    } catch (err) {
      alert('This file is not a C Piscine progress file.');
    }
    e.target.value = '';
    $('#menu').classList.remove('open');
  });

  // ================= map =================
  function starPath(cx, cy, R, r) {
    let d = '';
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 ? r : R;
      d += `${i ? 'L' : 'M'}${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`;
    }
    return d + 'Z';
  }
  function rays(cx, cy, r1, r2, n) {
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      d += `M${(cx + r1 * Math.cos(a)).toFixed(2)},${(cy + r1 * Math.sin(a)).toFixed(2)}L${(cx + r2 * Math.cos(a)).toFixed(2)},${(cy + r2 * Math.sin(a)).toFixed(2)}`;
    }
    return d;
  }

  function viewMap() {
    setCrumbs([{ label: 'Map' }]);
    const W = 1000;
    const H = 760;
    const cx = W / 2;
    const cy = H / 2 - 10;
    const arms = [
      { dx: -1, dy: -1 },
      { dx: 1, dy: -1 },
      { dx: 1, dy: 1 },
      { dx: -1, dy: 1 },
    ];
    // first quest that is not finished pulses
    const current = DATA.quests.find((q) => {
      const p = questProgress(q);
      return p.done < p.total;
    });
    let svg = `<svg class="map" viewBox="0 0 ${W} ${H}" role="img" aria-label="Piscine map">`;
    DATA.checkpoints.forEach((cp, ai) => {
      const arm = arms[ai % 4];
      const quests = DATA.quests.slice(ai * 3, ai * 3 + 3);
      const P = (d) => [cx + arm.dx * d, cy + arm.dy * d];
      const [x0, y0] = P(52);
      const [x1, y1] = P(300);
      svg += `<path class="arm" d="M${x0},${y0}L${x1},${y1}"/>`;
      const left = arm.dx < 0;
      quests.forEach((q, qi) => {
        const [x, y] = P(78 + qi * 55);
        const p = questProgress(q);
        const lx = left ? x - 24 : x + 24;
        let mark;
        if (p.done === p.total) mark = `<path class="star" d="${starPath(x, y, 8.5, 3.6)}"/>`;
        else if (p.done > 0) mark = `<path class="star-outline" d="${starPath(x, y, 8.5, 3.6)}"/>`;
        else mark = `<circle class="dot" cx="${x}" cy="${y}" r="4.5"/>`;
        const pulse = current === q ? `<circle class="pulse" cx="${x}" cy="${y}" r="9"/>` : '';
        svg += `<g class="node" data-href="#/quest/${q.id}" data-tip="${esc(`QUEST ${questNumber(q)} — ${q.title}`)}" data-sub="${p.done} / ${p.total} exercises">
          <circle class="hit" cx="${x}" cy="${y}" r="22"/>${pulse}${mark}
          <text x="${lx}" y="${y + 4.5}" text-anchor="${left ? 'end' : 'start'}">QUEST ${questNumber(q)}</text></g>`;
      });
      // checkpoint
      const [x, y] = P(250);
      const best = bestScore(cp.id);
      const color = scoreColor(best);
      const label = cp.title.toUpperCase();
      const bw = label.length * 8.6 + 26;
      const by = arm.dy < 0 ? y - 66 : y + 34;
      const bx = x - bw / 2 + (left ? -18 : 18);
      svg += `<g class="node" data-href="#/checkpoint/${cp.id}" data-tip="${esc(cp.title)}" data-sub="${best === null ? 'not attempted yet' : 'best score ' + fmtPct(best)}">
        <circle class="hit" cx="${x}" cy="${y}" r="34"/>
        <g class="ring-spin"><path class="ray" d="${rays(x, y, 17, 25, 72)}"/></g>
        <circle cx="${x}" cy="${y}" r="11.5" fill="${color}"/>
        <rect class="cp-box" x="${bx}" y="${by}" width="${bw}" height="34"/>
        <text x="${bx + bw / 2}" y="${by + 21.5}" text-anchor="middle">${esc(label)}</text></g>`;
    });
    // center diamond
    svg += `<g class="node" data-href="#/quest/${(current || DATA.quests[0]).id}" data-tip="Continue" data-sub="${esc(current ? 'QUEST ' + questNumber(current) + ' — ' + current.title : 'All quests completed!')}">
      <circle class="hit" cx="${cx}" cy="${cy}" r="30"/>
      <path d="M${cx},${cy - 22}L${cx + 22},${cy}L${cx},${cy + 22}L${cx - 22},${cy}Z" fill="none" stroke="var(--white)" stroke-width="1.2"/>
      <path class="center-d" d="M${cx},${cy - 16}L${cx + 16},${cy}L${cx},${cy + 16}L${cx - 16},${cy}Z"/></g>`;
    svg += '</svg>';

    const t = totals();
    app.innerHTML = `<div class="map-page">
      <p class="map-intro" style="font-family:var(--sans);font-size:15px">
        The C piscine: <b>12 quests</b>, each with a lesson and exercises, and a <b>Checkpoint</b> (a levelled exam) after every 3 quests.
        Click any star to start. You have solved <b>${t.done}</b> of <b>${t.total}</b> exercises.
      </p>
      ${svg}
      <div class="legend">
        <span><i style="background:#6a6a72"></i>not started</span>
        <span><svg width="14" height="14"><path class="star-outline" d="${starPath(7, 7, 6.5, 2.8)}" style="fill:none;stroke:var(--teal);stroke-width:1.3"/></svg>in progress</span>
        <span><svg width="14" height="14"><path d="${starPath(7, 7, 6.5, 2.8)}" fill="var(--teal)"/></svg>quest complete</span>
        <span><i style="background:var(--teal)"></i>checkpoint 100%</span>
        <span><i style="background:var(--yellow)"></i>≥ 50%</span>
        <span><i style="background:var(--pink)"></i>&lt; 50%</span>
      </div>
    </div>`;
    const tip = $('#tip');
    app.querySelectorAll('.node').forEach((n) => {
      n.addEventListener('click', () => (location.hash = n.dataset.href));
      n.addEventListener('mousemove', (e) => {
        tip.style.display = 'block';
        tip.innerHTML = `${esc(n.dataset.tip)}<div class="t-sub">${esc(n.dataset.sub)}</div>`;
        tip.style.left = e.clientX + 14 + 'px';
        tip.style.top = e.clientY + 14 + 'px';
      });
      n.addEventListener('mouseleave', () => (tip.style.display = 'none'));
    });
  }

  // ================= quest =================
  function exRows(unit, list, opts = {}) {
    return list
      .map((e, i) => {
        const k = exKey(unit, e.id);
        const done = isPassed(k);
        const tries = store.tries[k] || 0;
        const href = `#/ex/${unit}/${e.id}${opts.from ? '?from=' + opts.from : ''}`;
        return `<a class="ex-row ${done ? 'done' : ''}" href="${href}">
          <span class="num">${opts.noNum ? '' : String(i + 1).padStart(2, '0')}</span>
          <span class="name">${esc(e.id)}</span>
          <span class="kind">${e.type === 'program' ? 'program' : 'function'}</span>
          <span class="tries">${tries ? tries + (tries > 1 ? ' tries' : ' try') : ''}</span>
          <span class="st">${done ? '★' : '☆'}</span></a>`;
      })
      .join('');
  }

  function viewQuest(id, tab) {
    const q = DATA.quests.find((x) => x.id === id);
    if (!q) return notFound();
    const p = questProgress(q);
    tab = tab || (p.done === 0 ? 'lesson' : 'exercises');
    setCrumbs([{ label: 'Map', href: '#/' }, { label: `Quest ${questNumber(q)}` }]);
    const qi = DATA.quests.indexOf(q);
    const prev = DATA.quests[qi - 1];
    const next = DATA.quests[qi + 1];
    app.innerHTML = `<div class="page">
      <h1>Quest ${questNumber(q)} — ${esc(q.title)}</h1>
      <p class="sub">${esc(q.summary || '')}</p>
      <div class="bar"><i style="width:${(p.done / p.total) * 100}%"></i></div>
      <div class="tabs">
        <button data-tab="lesson" class="${tab === 'lesson' ? 'on' : ''}">Lesson</button>
        <button data-tab="exercises" class="${tab === 'exercises' ? 'on' : ''}">Exercises ${p.done}/${p.total}</button>
      </div>
      <div id="tab-body"></div>
      <div style="display:flex;justify-content:space-between;margin-top:34px">
        ${prev ? `<a class="btn ghost small" href="#/quest/${prev.id}">← Quest ${questNumber(prev)}</a>` : '<span></span>'}
        ${next ? `<a class="btn ghost small" href="#/quest/${next.id}">Quest ${questNumber(next)} →</a>` : '<span></span>'}
      </div>
    </div>`;
    const body = $('#tab-body');
    const show = (t) => {
      app.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
      if (t === 'lesson') {
        body.innerHTML = `<article class="prose lesson">${window.MD.render(q.lesson || 'No lesson.')}</article>
          <div style="margin-top:30px;text-align:center"><a class="btn" href="#/ex/${q.id}/${q.exercises[0].id}">Start the exercises →</a></div>`;
      } else body.innerHTML = `<div class="ex-list">${exRows(q.id, q.exercises)}</div>`;
      history.replaceState(null, '', `#/quest/${q.id}/${t}`);
    };
    app.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
    show(tab);
  }

  // ================= exercise workspace =================
  function findExercise(unit, id) {
    return DATA.ex.get(exKey(unit, id));
  }

  // opts: { exam: {cp, level, onPass} }
  function workspace(container, ex, opts = {}) {
    const k = exKey(ex.unit, ex.id);
    const draftKey = opts.exam ? `exam:${opts.exam.cp}:${k}` : k;
    const passed = isPassed(k) && !opts.exam;
    const file = `${ex.id}.c`;
    const metaRows = [
      ['Type', ex.type === 'program' ? 'program (with a <code>main</code>)' : 'function (no <code>main</code>)'],
      ['Turn in', `<code>${esc(file)}</code>`],
      ['Allowed', ex.allowed.length ? ex.allowed.map((f) => `<code>${esc(f)}</code>`).join(' ') : '<span style="color:var(--text-faint)">no library function</span>'],
    ];
    if (ex.headers.length) metaRows.push(['Given', ex.headers.map((h) => `<code>${esc(h)}</code>`).join(' ')]);
    if (ex.leaks) metaRows.push(['Leaks', '<span style="color:var(--yellow)">checked: free everything</span>']);

    container.innerHTML = `
      <div class="left">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
          <span class="status-chip ${passed ? 'ok' : ''}" id="chip">${passed ? '★ passed' : '☆ not passed'}</span>
          ${opts.exam ? `<span class="status-chip">level ${opts.exam.level + 1}</span>` : ''}
        </div>
        <dl class="meta">${metaRows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
        <article class="prose">${window.MD.render(ex.subject)}</article>
        ${ex.headers
          .map((h) => `<details class="files-box"><summary>${esc(h)} (given)</summary><div class="prose"><pre class="code"><code>${window.MD.highlightC(ex.files[h])}</code></pre></div></details>`)
          .join('')}
        <div id="after"></div>
      </div>
      <div class="right">
        <div class="ed-tabs">
          <button class="ft on" data-f="src">${esc(file)}</button>
          ${ex.type === 'program' ? '' : '<button class="ft" data-f="main">main.c <span style="color:var(--text-faint)">(your test)</span></button>'}
          <span class="grow"></span>
          <span class="hint">Ctrl+Enter = submit</span>
        </div>
        <div class="ed-wrap"><div id="ed"></div></div>
        <div class="actions">
          ${ex.type === 'program' ? `<input class="args" id="args" placeholder='arguments, e.g.  "hello world" 42' value="${esc(store.mains[k + ':args'] || '')}">` : ''}
          ${ex.type === 'program' && /standard input|stdin/i.test(ex.subject) ? `<textarea class="args stdin" id="stdin" rows="2" placeholder="standard input (what the program reads)">${esc(store.mains[k + ':stdin'] || '')}</textarea>` : ''}
          <button class="btn ghost" id="run" title="Compile and run with your main.c">▶ Run</button>
          <button class="btn" id="submit">Submit</button>
          <span class="grow"></span>
          <button class="btn ghost small" id="reset" title="Start again from the template">Reset</button>
        </div>
        <div class="console" id="console"><div class="dim">${
          ex.type === 'program'
            ? 'Run = try your program with the arguments (and the standard input) above. Submit = grade it.'
            : 'Run = compile your file with main.c and show the output. Submit = grade it with the hidden tests.'
        }</div></div>
      </div>`;

    let current = 'src';
    const code = { src: store.drafts[draftKey] ?? starter(ex), main: store.mains[k] ?? starterMain(ex) };
    const ed = new window.Editor($('#ed', container), {
      value: code.src,
      onChange: (v) => {
        code[current] = v;
        if (current === 'src') store.drafts[draftKey] = v;
        else store.mains[k] = v;
        save();
      },
      onSubmit: () => submit(),
    });
    container.querySelectorAll('.ft').forEach((b) =>
      b.addEventListener('click', () => {
        current = b.dataset.f;
        container.querySelectorAll('.ft').forEach((x) => x.classList.toggle('on', x === b));
        ed.value = code[current];
        ed.focus();
      }),
    );
    const out = $('#console', container);
    const argsInput = $('#args', container);
    if (argsInput)
      argsInput.addEventListener('input', () => {
        store.mains[k + ':args'] = argsInput.value;
        save();
      });
    const stdinInput = $('#stdin', container);
    if (stdinInput)
      stdinInput.addEventListener('input', () => {
        store.mains[k + ':stdin'] = stdinInput.value;
        save();
      });

    $('#reset', container).addEventListener('click', () => {
      if (!confirm(current === 'src' ? `Replace ${file} with the empty template?` : 'Rebuild main.c from the subject?')) return;
      code[current] = current === 'src' ? starter(ex) : starterMain(ex);
      ed.value = code[current];
      if (current === 'src') store.drafts[draftKey] = code.src;
      else store.mains[k] = code.main;
      save();
    });

    const STAGE = {
      compile: ['Compilation error', 'bad', 'Your code did not compile. Read the first error from the top: it gives the file name and line number.'],
      forbidden: ['Forbidden function', 'bad', 'You used a function that is not allowed in this exercise.'],
      test: ['Test failed', 'bad', 'Your function returned a wrong result for this case. Try it in main.c with the same values.'],
      crash: ['Crash / memory error', 'bad', 'The program crashed, or has a memory error (out-of-bounds read, use after free, leak...).'],
      timeout: ['Timeout', 'warn', 'Your code took too long: maybe an infinite loop, or the algorithm is too slow.'],
    };

    async function submit() {
      const btn = $('#submit', container);
      btn.disabled = true;
      out.innerHTML = '<div class="dim">Compiling and testing…</div>';
      try {
        const r = await api('/api/grade', { unit: ex.unit, id: ex.id, code: code.src });
        store.tries[k] = (store.tries[k] || 0) + 1;
        if (opts.exam) {
          const a = store.active;
          if (a) a.tries[a.level] = (a.tries[a.level] || 0) + 1;
        }
        if (r.ok) {
          if (!store.passed[k]) store.passed[k] = Date.now();
          save();
          out.innerHTML = `<div class="c-title ok">✓ Passed <span class="ms">${r.ms} ms</span></div><pre class="ok">All tests passed. Good job!</pre>`;
          $('#chip', container).className = 'status-chip ok';
          $('#chip', container).textContent = '★ passed';
          refreshHeader();
          if (opts.exam) opts.exam.onPass();
          else showAfter();
        } else {
          save();
          const [title, cls, hint] = STAGE[r.stage] || ['Failed', 'bad', ''];
          out.innerHTML = `<div class="c-title ${cls}">✗ ${title} <span class="ms">${r.ms || ''} ms · try ${store.tries[k]}</span></div><pre>${esc(r.message || '')}</pre><div class="hint-msg">${hint}</div>`;
        }
      } catch (err) {
        out.innerHTML = `<div class="c-title bad">Server error</div><pre>${esc(err.message)}</pre><div class="dim">Is the server still running? (node server.js)</div>`;
      } finally {
        btn.disabled = false;
      }
    }

    async function runIt() {
      const btn = $('#run', container);
      btn.disabled = true;
      out.innerHTML = '<div class="dim">Compiling…</div>';
      try {
        const r = await api('/api/run', {
          unit: ex.unit,
          id: ex.id,
          code: code.src,
          main: code.main,
          args: argsInput ? parseArgs(argsInput.value) : [],
          stdin: stdinInput ? stdinInput.value : '',
        });
        if (!r.ok) {
          out.innerHTML = `<pre class="dim">${esc(r.cmd)}</pre><div class="c-title bad" style="margin-top:8px">Compilation error</div><pre>${esc(r.compile)}</pre>`;
        } else {
          const shown = r.stdout ? esc(r.stdout).replace(/\n/g, '<span class="eol">$</span>\n') : '<span class="dim">(no output)</span>';
          const input = stdinInput && stdinInput.value ? `(standard input: ${stdinInput.value.split('\n').length} line(s)) ` : '';
          out.innerHTML = `<pre class="dim">${esc(input + r.cmd)} | cat -e</pre><pre style="margin-top:6px">${shown}</pre>${
            r.stderr ? `<pre class="warn" style="margin-top:8px">${esc(r.stderr)}</pre>` : ''
          }${r.note ? `<div class="warn">${esc(r.note)}</div>` : ''}<div class="dim" style="margin-top:8px">exit status ${r.code}</div>`;
        }
      } catch (err) {
        out.innerHTML = `<div class="c-title bad">Server error</div><pre>${esc(err.message)}</pre>`;
      } finally {
        btn.disabled = false;
      }
    }

    function showAfter() {
      const nx = nextExercise(ex.unit, ex.id);
      const from = new URLSearchParams(location.hash.split('?')[1] || '').get('from');
      $('#after', container).innerHTML = `<div class="next-box">
        <span class="msg">★ Exercise passed</span>
        <button class="btn ghost small" id="sol">Show a reference solution</button>
        ${nx ? `<a class="btn small" href="#/ex/${nx.unit}/${nx.id}">Next: ${esc(nx.id)} →</a>` : ''}
        ${from ? `<a class="btn small" href="#/checkpoint/${from}">Back to ${esc(from)}</a>` : ''}
      </div><div id="sol-box"></div>`;
      $('#sol', container).addEventListener('click', async () => {
        const r = await api(`/api/solution/${encodeURIComponent(k)}`);
        $('#sol-box', container).innerHTML = `<div class="prose"><h3>One possible solution</h3><pre class="code"><code>${window.MD.highlightC(r.solution)}</code></pre>
          <p style="color:var(--text-dim)">There are many correct solutions: compare the ideas, not the exact code.</p></div>`;
      });
    }

    $('#submit', container).addEventListener('click', submit);
    $('#run', container).addEventListener('click', runIt);
    if (passed) showAfter();
    return { editor: ed };
  }

  function viewExercise(unit, id) {
    const ex = findExercise(unit, id);
    if (!ex) return notFound();
    const from = new URLSearchParams(location.hash.split('?')[1] || '').get('from');
    if (unit === 'exam') {
      const cp = DATA.checkpoints.find((c) => c.id === from);
      setCrumbs([{ label: 'Map', href: '#/' }, cp ? { label: cp.title, href: `#/checkpoint/${cp.id}/training` } : { label: 'Training' }, { label: id }]);
    } else {
      const q = DATA.quests.find((x) => x.id === unit);
      setCrumbs([{ label: 'Map', href: '#/' }, { label: `Quest ${questNumber(q)}`, href: `#/quest/${q.id}/exercises` }, { label: id }]);
    }
    app.innerHTML = '<div class="work" id="work"></div>';
    workspace($('#work'), ex).editor.focus();
  }

  // ================= checkpoint =================
  function viewCheckpoint(id, tab) {
    const cp = DATA.checkpoints.find((c) => c.id === id);
    if (!cp) return notFound();
    setCrumbs([{ label: 'Map', href: '#/' }, { label: cp.title }]);
    const L = cp.levels.length;
    const w = levelWeights(L);
    const best = bestScore(cp.id);
    const hist = (store.exams[cp.id] && store.exams[cp.id].history) || [];
    const active = store.active && store.active.cp === cp.id && Date.now() < store.active.ends;
    const otherActive = store.active && store.active.cp !== cp.id && Date.now() < store.active.ends;
    const R = 62;
    const C = 2 * Math.PI * R;
    const pct = best || 0;
    tab = tab || 'exam';

    app.innerHTML = `<div class="page">
      <div class="cp-hero">
        <div>
          <h1>${esc(cp.title)}</h1>
          <p class="sub">${esc(cp.summary)}<br>${L} levels · ${cp.minutes} minutes · recommended after Quest ${esc(cp.after.replace('q', ''))}</p>
          <ul class="rules">
            <li>Each level gives you a <b>random</b> exercise from a pool.</li>
            <li>You must pass a level to move on to the next one. You can resubmit as many times as you like until time runs out.</li>
            <li>Each level has a weight, and higher levels weigh more. Your score = the sum of the weights of the levels you passed.</li>
            <li>The exam has no solutions and no lessons. Test your code with <b>Run</b> before you submit.</li>
          </ul>
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            ${
              otherActive
                ? `<span class="status-chip">another checkpoint is running</span><a class="btn ghost" href="#/exam/${store.active.cp}">Go to it</a>`
                : `<button class="btn" id="start">${active ? 'Resume exam' : 'Start exam'}</button>`
            }
          </div>
        </div>
        <svg class="score-ring" viewBox="0 0 150 150">
          <circle cx="75" cy="75" r="${R}" fill="none" stroke="var(--line)" stroke-width="6"/>
          <circle cx="75" cy="75" r="${R}" fill="none" stroke="${scoreColor(best)}" stroke-width="6" stroke-dasharray="${(C * pct) / 100} ${C}" transform="rotate(-90 75 75)"/>
          <text x="75" y="76" text-anchor="middle" fill="var(--white)" font-family="var(--mono)" font-size="22">${best === null ? '—' : fmtPct(best)}</text>
          <text x="75" y="98" text-anchor="middle" fill="var(--text-faint)" font-family="var(--mono)" font-size="10" letter-spacing="1.5">BEST SCORE</text>
        </svg>
      </div>
      <div class="tabs" style="margin-top:30px">
        <button data-tab="exam" class="${tab === 'exam' ? 'on' : ''}">History</button>
        <button data-tab="training" class="${tab === 'training' ? 'on' : ''}">Training · all levels</button>
      </div>
      <div id="tab-body"></div>
    </div>`;

    const body = $('#tab-body');
    const show = (t) => {
      app.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
      if (t === 'training') {
        body.innerHTML = `<p class="sub" style="font-family:var(--sans);font-size:14px">Practice every exercise of this checkpoint with no time limit. Exercises you solve here do not count toward your exam score.</p>
          <div class="ex-list">${cp.levels
            .map((lv, i) => {
              const exs = lv.pool.map((ref) => DATA.ex.get(ref));
              const done = exs.filter((e) => isPassed(exKey(e.unit, e.id))).length;
              let cum = 0;
              for (let j = 0; j <= i; j++) cum += w[j];
              return `<div class="level-head"><span>⌄ Level ${i + 1}</span><span class="pct">${fmtPct(w[i])}</span><span class="cnt">${done}/${exs.length}</span></div>
                <div class="indent">${exRows('exam', exs, { noNum: true, from: cp.id })}</div>`;
            })
            .join('')}</div>`;
      } else {
        body.innerHTML = hist.length
          ? `<div class="history"><table><tr><th>Date</th><th>Score</th><th>Levels passed</th><th>Time used</th></tr>${hist
              .slice()
              .reverse()
              .map(
                (h) => `<tr><td>${new Date(h.date).toLocaleString()}</td><td style="color:${scoreColor(h.score)}">${fmtPct(h.score)}</td>
                  <td>${h.passed} / ${L}</td><td>${fmtTime(h.used)}</td></tr>`,
              )
              .join('')}</table></div>`
          : '<div class="empty">No attempt yet. Do the quests first, then start the exam when you feel ready.</div>';
      }
      history.replaceState(null, '', `#/checkpoint/${cp.id}/${t}`);
    };
    app.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
    show(tab);

    const start = $('#start');
    if (start)
      start.addEventListener('click', () => {
        if (!active) {
          if (!confirm(`Start ${cp.title}? You will have ${cp.minutes} minutes.`)) return;
          store.active = { cp: cp.id, started: Date.now(), ends: Date.now() + cp.minutes * 60000, level: 0, picks: [], tries: {} };
          save();
        }
        location.hash = `#/exam/${cp.id}`;
      });
  }

  function finishExam(reason) {
    const a = store.active;
    if (!a) return;
    const cp = DATA.checkpoints.find((c) => c.id === a.cp);
    const w = levelWeights(cp.levels.length);
    let score = 0;
    for (let i = 0; i < a.level; i++) score += w[i];
    const rec = { date: Date.now(), score: Math.min(100, score), passed: a.level, used: Math.min(Date.now(), a.ends) - a.started, reason };
    store.exams[a.cp] = store.exams[a.cp] || { history: [] };
    store.exams[a.cp].history.push(rec);
    store.active = null;
    save();
    return { cp, rec };
  }

  let examTimer = null;
  function viewExam(id) {
    const cp = DATA.checkpoints.find((c) => c.id === id);
    if (!cp) return notFound();
    const a = store.active;
    if (!a || a.cp !== id) {
      location.hash = `#/checkpoint/${id}`;
      return;
    }
    if (Date.now() >= a.ends) return showResult(finishExam('time'));
    const L = cp.levels.length;
    if (a.level >= L) return showResult(finishExam('done'));
    setCrumbs([{ label: 'Map', href: '#/' }, { label: cp.title, href: `#/checkpoint/${cp.id}` }, { label: 'Exam' }]);
    if (!a.picks[a.level]) {
      const pool = cp.levels[a.level].pool;
      a.picks[a.level] = pool[Math.floor(Math.random() * pool.length)];
      save();
    }
    const ex = DATA.ex.get(a.picks[a.level]);
    const w = levelWeights(L);
    let got = 0;
    for (let i = 0; i < a.level; i++) got += w[i];
    app.innerHTML = `<div class="exam-bar">
        <span style="color:var(--white)">${esc(cp.title.toUpperCase())}</span>
        <span>LEVEL ${a.level + 1} / ${L}</span>
        <span class="levels">${cp.levels.map((_, i) => `<i class="${i < a.level ? 'done' : i === a.level ? 'cur' : ''}"></i>`).join('')}</span>
        <span>SCORE ${fmtPct(got)}</span>
        <span class="grow"></span>
        <span class="timer" id="timer">${fmtTime(a.ends - Date.now())}</span>
        <button class="btn danger small" id="finish">Finish exam</button>
      </div>
      <div class="work exam-work" id="work"></div>`;
    workspace($('#work'), ex, {
      exam: {
        cp: cp.id,
        level: a.level,
        onPass: () => {
          store.active.level++;
          save();
          const last = store.active.level >= L;
          $('#console').insertAdjacentHTML(
            'beforeend',
            `<div style="margin-top:12px"><button class="btn" id="next-level">${last ? 'See my result →' : `Next level (${store.active.level + 1}/${L}) →`}</button></div>`,
          );
          $('#next-level').addEventListener('click', () => viewExam(id));
        },
      },
    }).editor.focus();
    $('#finish').addEventListener('click', () => {
      if (confirm('Finish the exam now? Your score is the levels you have passed.')) showResult(finishExam('stopped'));
    });
    clearInterval(examTimer);
    examTimer = setInterval(() => {
      const t = $('#timer');
      if (!t || !store.active) return clearInterval(examTimer);
      const left = store.active.ends - Date.now();
      t.textContent = fmtTime(left);
      t.classList.toggle('low', left < 10 * 60000);
      if (left <= 0) {
        clearInterval(examTimer);
        showResult(finishExam('time'));
      }
    }, 1000);
  }

  function showResult(res) {
    if (!res) return route();
    const { cp, rec } = res;
    setCrumbs([{ label: 'Map', href: '#/' }, { label: cp.title, href: `#/checkpoint/${cp.id}` }, { label: 'Result' }]);
    const msg =
      rec.score >= 99.9 ? 'Excellent! You passed every level.' : rec.score >= 50 ? 'Good work. Review the levels you did not reach and try again.' : 'Don\'t give up: checkpoints are learned through repetition. Practice the exercises and come back.';
    app.innerHTML = `<div class="page result-page">
      <div style="color:var(--text-dim);letter-spacing:.12em">${esc(cp.title.toUpperCase())} — ${rec.reason === 'time' ? 'TIME IS UP' : 'FINISHED'}</div>
      <div class="big" style="color:${scoreColor(rec.score)}">${fmtPct(rec.score)}</div>
      <div style="color:var(--text-dim)">${rec.passed} / ${cp.levels.length} levels · ${fmtTime(rec.used)}</div>
      <p style="font-family:var(--sans);font-size:16px;margin:26px 0">${msg}</p>
      <a class="btn" href="#/checkpoint/${cp.id}/training">Train on this checkpoint</a>
      <a class="btn ghost" href="#/">Back to the map</a>
    </div>`;
    refreshHeader();
  }

  function notFound() {
    setCrumbs([{ label: 'Map', href: '#/' }]);
    app.innerHTML = '<div class="empty">Nothing here. <a href="#/">Back to the map</a></div>';
  }

  // ================= router =================
  function route() {
    clearInterval(examTimer);
    $('#tip').style.display = 'none';
    const hash = location.hash.replace(/^#\/?/, '');
    const [path] = hash.split('?');
    const parts = path.split('/').filter(Boolean);
    window.scrollTo(0, 0);
    if (!parts.length) viewMap();
    else if (parts[0] === 'quest') viewQuest(parts[1], parts[2]);
    else if (parts[0] === 'ex') viewExercise(parts[1], parts[2]);
    else if (parts[0] === 'checkpoint') viewCheckpoint(parts[1], parts[2]);
    else if (parts[0] === 'exam') viewExam(parts[1]);
    else notFound();
    refreshHeader();
  }

  async function init() {
    try {
      const d = await api('/api/curriculum');
      DATA.quests = d.quests;
      DATA.pools = d.pools;
      DATA.checkpoints = d.checkpoints;
      for (const u of [...d.quests, ...d.pools]) for (const e of u.exercises) DATA.ex.set(exKey(u.id, e.id), e);
      window.addEventListener('hashchange', route);
      setInterval(refreshHeader, 1000);
      route();
    } catch (err) {
      app.innerHTML = `<div class="empty">Cannot reach the server.<br><br>Start it with <code>node server.js</code> in the c-piscine folder.<br><br><span style="color:var(--pink)">${esc(err.message)}</span></div>`;
    }
  }
  window.__piscine = { starter, starterMain, parseArgs }; // used by the self-check
  init();
})();
