// A small code editor: a <textarea> over a highlighted <pre>, with line numbers,
// tab indentation, auto-indent and a few shortcuts. No dependencies.
(function () {
  function insert(ta, text) {
    ta.focus();
    // execCommand keeps the browser undo history working
    if (!document.execCommand || !document.execCommand('insertText', false, text)) {
      const { selectionStart: s, selectionEnd: e } = ta;
      ta.setRangeText(text, s, e, 'end');
      ta.dispatchEvent(new Event('input'));
    }
  }

  function lineStart(v, pos) {
    return v.lastIndexOf('\n', pos - 1) + 1;
  }

  class Editor {
    constructor(root, { value = '', lang = 'c', onChange, onSubmit, readOnly = false } = {}) {
      this.lang = lang;
      this.onChange = onChange;
      this.onSubmit = onSubmit;
      root.classList.add('editor');
      root.innerHTML = `
        <div class="ed-gutter" aria-hidden="true"></div>
        <div class="ed-body">
          <pre class="ed-hl" aria-hidden="true"><code></code></pre>
          <textarea class="ed-input" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea>
        </div>`;
      this.root = root;
      this.gutter = root.querySelector('.ed-gutter');
      this.hl = root.querySelector('.ed-hl code');
      this.pre = root.querySelector('.ed-hl');
      this.ta = root.querySelector('.ed-input');
      this.ta.readOnly = readOnly;
      this.ta.value = value;
      this.ta.addEventListener('input', () => {
        this.refresh();
        if (this.onChange) this.onChange(this.ta.value);
      });
      this.ta.addEventListener('scroll', () => this.sync());
      this.ta.addEventListener('keydown', (e) => this.key(e));
      this.refresh();
    }

    get value() {
      return this.ta.value;
    }

    set value(v) {
      this.ta.value = v;
      this.refresh();
    }

    focus() {
      this.ta.focus();
    }

    refresh() {
      const v = this.ta.value;
      this.hl.innerHTML = window.MD.highlight(v, this.lang) + '\n';
      const n = v.split('\n').length;
      if (this.lines !== n) {
        this.lines = n;
        let g = '';
        for (let i = 1; i <= n; i++) g += i + '\n';
        this.gutter.textContent = g;
      }
      this.sync();
    }

    sync() {
      this.pre.style.transform = `translate(${-this.ta.scrollLeft}px, ${-this.ta.scrollTop}px)`;
      this.gutter.style.transform = `translateY(${-this.ta.scrollTop}px)`;
    }

    key(e) {
      const ta = this.ta;
      const v = ta.value;
      const s = ta.selectionStart;
      const en = ta.selectionEnd;

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (this.onSubmit) this.onSubmit();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (this.onChange) this.onChange(v, true);
        return;
      }
      if (ta.readOnly) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        if (s === en && !e.shiftKey) return insert(ta, '\t');
        // indent / dedent every selected line
        const a = lineStart(v, s);
        const block = v.slice(a, en);
        const out = e.shiftKey
          ? block.replace(/^(\t| {1,4})/gm, '')
          : block.replace(/^/gm, '\t');
        ta.setSelectionRange(a, en);
        insert(ta, out);
        ta.setSelectionRange(a, a + out.length);
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        const a = lineStart(v, s);
        const indent = v.slice(a, s).match(/^[\t ]*/)[0];
        const before = v.slice(0, s).trimEnd();
        const after = v.slice(en);
        if (before.endsWith('{') && after.trimStart().startsWith('}') && /^[ \t]*}/.test(after))
          insert(ta, '\n' + indent + '\t\n' + indent), ta.setSelectionRange(s + indent.length + 2, s + indent.length + 2);
        else insert(ta, '\n' + indent + (before.endsWith('{') ? '\t' : ''));
        return;
      }

      if (e.key === '}') {
        const a = lineStart(v, s);
        const line = v.slice(a, s);
        if (/^\t+$/.test(line) && s === en) {
          e.preventDefault();
          ta.setSelectionRange(s - 1, s);
          insert(ta, '}');
        }
        return;
      }

      const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
      if (pairs[e.key] && s === en) {
        const next = v[s] || '';
        if ((e.key === '"' || e.key === "'") && next === e.key) {
          e.preventDefault();
          ta.setSelectionRange(s + 1, s + 1);
          return;
        }
        if (!next || /[\s)\]};,]/.test(next)) {
          e.preventDefault();
          insert(ta, e.key + pairs[e.key]);
          ta.setSelectionRange(s + 1, s + 1);
        }
        return;
      }
      if ((e.key === ')' || e.key === ']') && v[s] === e.key && s === en) {
        e.preventDefault();
        ta.setSelectionRange(s + 1, s + 1);
        return;
      }
      if (e.key === 'Backspace' && s === en && s > 0) {
        const p = v[s - 1];
        if (pairs[p] && v[s] === pairs[p]) {
          e.preventDefault();
          ta.setSelectionRange(s - 1, s + 1);
          insert(ta, '');
        }
      }
    }
  }

  window.Editor = Editor;
})();
