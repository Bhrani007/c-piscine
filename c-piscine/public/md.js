// Tiny markdown renderer + C/console highlighter (no dependencies).
(function () {
  const esc = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- syntax highlighting ----------
  const C_RE = new RegExp(
    [
      /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)/, // 1 comment
      /("(?:\\.|[^"\\\n])*")/, // 2 string
      /('(?:\\.|[^'\\\n])*')/, // 3 char
      /(^[ \t]*#[ \t]*\w+(?:[^\n]*?)(?=\n|$))/, // 4 preprocessor
      /(\b0x[0-9a-fA-F]+[uUlL]*\b|\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?[uUlLfF]*\b)/, // 5 number
      /(\b(?:if|else|while|for|do|return|break|continue|switch|case|default|sizeof|typedef|struct|enum|union|static|const|extern|goto|volatile|inline|NULL)\b)/, // 6 keyword
      /(\b(?:void|char|int|long|short|unsigned|signed|float|double|size_t|ssize_t|bool|t_[a-z_0-9]+|s_[a-z_0-9]+|e_[a-z_0-9]+)\b)/, // 7 type
      /(\b[A-Za-z_]\w*(?=\s*\())/, // 8 function call/def
    ]
      .map((r) => r.source)
      .join('|'),
    'gm',
  );
  const C_CLASS = [null, 'cm', 'st', 'st', 'pp', 'nu', 'kw', 'ty', 'fn'];

  function highlightC(code) {
    let out = '';
    let last = 0;
    C_RE.lastIndex = 0;
    let m;
    while ((m = C_RE.exec(code))) {
      if (m[0] === '') {
        C_RE.lastIndex++;
        continue;
      }
      out += esc(code.slice(last, m.index));
      let k = 1;
      while (m[k] === undefined) k++;
      if (k === 4) {
        // #include <x.h> : color the <...> part as a string
        const pp = esc(m[0]).replace(/(&lt;[^&]*&gt;|&quot;[^&]*&quot;)/, '<span class="st">$1</span>');
        out += `<span class="pp">${pp}</span>`;
      } else out += `<span class="${C_CLASS[k]}">${esc(m[0])}</span>`;
      last = m.index + m[0].length;
    }
    return out + esc(code.slice(last));
  }

  function highlightConsole(code) {
    return code
      .split('\n')
      .map((line) => {
        if (/^\$ /.test(line)) return `<span class="prompt">$</span> <span class="cmd">${esc(line.slice(2))}</span>`;
        // cat -e end-of-line markers
        return esc(line).replace(/\$$/, '<span class="eol">$</span>');
      })
      .join('\n');
  }

  function highlight(code, lang) {
    if (lang === 'c' || lang === 'h') return highlightC(code);
    if (lang === 'console' || lang === 'sh' || lang === 'bash') return highlightConsole(code);
    return esc(code);
  }

  // ---------- inline ----------
  function inline(text) {
    // split on code spans first so that ** inside code is left alone
    const parts = text.split(/(`[^`]+`)/g);
    return parts
      .map((p, i) => {
        if (i % 2 === 1) return `<code>${esc(p.slice(1, -1))}</code>`;
        let s = esc(p);
        s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        s = s.replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,:;!?]|$)/g, '$1<em>$2</em>');
        s = s.replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s).,:;!?]|$)/g, '$1<em>$2</em>');
        s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) =>
          /^(https?:|#|\.)/.test(u) ? `<a href="${u}" target="_blank" rel="noopener">${t}</a>` : t,
        );
        return s;
      })
      .join('');
  }

  function splitRow(line) {
    let l = line.trim();
    if (l.startsWith('|')) l = l.slice(1);
    if (l.endsWith('|') && !l.endsWith('\\|')) l = l.slice(0, -1);
    const cells = [];
    let cur = '';
    let inCode = false;
    for (let i = 0; i < l.length; i++) {
      const ch = l[i];
      if (ch === '\\' && l[i + 1] === '|') {
        cur += '|';
        i++;
      } else if (ch === '`') {
        inCode = !inCode;
        cur += ch;
      } else if (ch === '|' && !inCode) {
        cells.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }

  // ---------- blocks ----------
  function render(md) {
    const lines = md.replace(/\r\n/g, '\n').split('\n');
    let html = '';
    let i = 0;
    const isBlockStart = (l) =>
      /^(#{1,6}\s|```|>\s?|\s*[-*]\s|\s*\d+\.\s|\|)/.test(l) || /^---+\s*$/.test(l);

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      // fenced code
      let m = line.match(/^```(\w*)\s*$/);
      if (m) {
        const lang = m[1] || '';
        const buf = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) buf.push(lines[i++]);
        i++;
        const code = buf.join('\n');
        html += `<pre class="code lang-${lang || 'text'}" dir="ltr"><code>${highlight(code, lang)}</code></pre>`;
        continue;
      }
      // heading
      m = line.match(/^(#{1,6})\s+(.*)$/);
      if (m) {
        const lv = m[1].length;
        html += `<h${lv}>${inline(m[2])}</h${lv}>`;
        i++;
        continue;
      }
      if (/^---+\s*$/.test(line)) {
        html += '<hr>';
        i++;
        continue;
      }
      // table
      if (/^\|/.test(line) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1])) {
        const head = splitRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && /^\|/.test(lines[i])) rows.push(splitRow(lines[i++]));
        html += '<div class="table-wrap"><table><thead><tr>';
        html += head.map((c) => `<th>${inline(c)}</th>`).join('');
        html += '</tr></thead><tbody>';
        html += rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('');
        html += '</tbody></table></div>';
        continue;
      }
      // blockquote
      if (/^>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        html += `<blockquote>${render(buf.join('\n'))}</blockquote>`;
        continue;
      }
      // lists (one nesting level by indentation)
      if (/^\s*([-*]|\d+\.)\s/.test(line)) {
        const ordered = /^\s*\d+\./.test(line);
        const items = [];
        while (i < lines.length && (/^\s*([-*]|\d+\.)\s/.test(lines[i]) || /^\s{2,}\S/.test(lines[i]))) {
          const l = lines[i];
          const indent = l.match(/^\s*/)[0].length;
          const text = l.replace(/^\s*([-*]|\d+\.)\s+/, '');
          if (indent >= 2 && items.length) {
            const last = items[items.length - 1];
            if (/^\s*([-*]|\d+\.)\s/.test(l)) last.sub.push(text);
            else last.text += ' ' + l.trim();
          } else items.push({ text, sub: [] });
          i++;
        }
        const tag = ordered ? 'ol' : 'ul';
        html += `<${tag}>${items
          .map(
            (it) =>
              `<li>${inline(it.text)}${it.sub.length ? `<ul>${it.sub.map((s) => `<li>${inline(s)}</li>`).join('')}</ul>` : ''}</li>`,
          )
          .join('')}</${tag}>`;
        continue;
      }
      // paragraph
      const buf = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++].trim());
      if (!buf.length) buf.push(lines[i++].trim());
      html += `<p>${inline(buf.join(' '))}</p>`;
    }
    return html;
  }

  window.MD = { render, highlight, highlightC, esc };
})();
