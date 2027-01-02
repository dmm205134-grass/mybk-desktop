/**
 * MyBK Desktop v5.0 Study Tools:
 * - Wall-clock Pomodoro Focus Timer (customizable Focus/Break + daily count + zero-leak Web Audio chime)
 * - In-App Downloads Manager Popover (XSS-safe + WebContentsView overlay awareness)
 * - Split View (Per-Subject Markdown/KaTeX Notes + Second MyBK Portal + rAF Draggable Divider)
 * - CSP-Safe Recursive-Descent Scientific Calculator & Exam Scratchpad
 * - Auto-Updater UI Pill
 */
window.evaluateMathExpression = function evaluateMathExpression(rawExpr) {
  const input = String(rawExpr || '').trim();
  if (!input) return '';

  const CONSTANTS = {
    pi: Math.PI,
    e: Math.E,
  };

  const FUNCTIONS = {
    sqrt: (a) => Math.sqrt(a),
    abs: (a) => Math.abs(a),
    ln: (a) => Math.log(a),
    log: (a) => Math.log10(a),
    sin: (a) => Math.sin(a),
    cos: (a) => Math.cos(a),
    tan: (a) => Math.tan(a),
    asin: (a) => Math.asin(a),
    acos: (a) => Math.acos(a),
    atan: (a) => Math.atan(a),
    exp: (a) => Math.exp(a),
    floor: (a) => Math.floor(a),
    ceil: (a) => Math.ceil(a),
    round: (a) => Math.round(a),
    pow: (a, b) => Math.pow(a, b),
    min: (...args) => Math.min(...args),
    max: (...args) => Math.max(...args),
  };

  // Tokenize
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let hasDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === '.' && !hasDot))) {
        if (input[i] === '.') hasDot = true;
        i += 1;
      }
      // Scientific notation e.g. 1e-3 or 2.5E+4
      if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
        const next = input[i + 1];
        const next2 = input[i + 2];
        if (/[0-9]/.test(next || '') || ((next === '+' || next === '-') && /[0-9]/.test(next2 || ''))) {
          i += 1;
          if (input[i] === '+' || input[i] === '-') i += 1;
          while (i < input.length && /[0-9]/.test(input[i])) i += 1;
        }
      }
      const numStr = input.slice(start, i);
      const num = Number(numStr);
      if (!Number.isFinite(num)) throw new Error('Số không hợp lệ');
      tokens.push({ type: 'num', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i += 1;
      tokens.push({ type: 'ident', value: input.slice(start, i).toLowerCase() });
      continue;
    }
    if (ch === '*' && input[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^' });
      i += 2;
      continue;
    }
    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: ch === '(' || ch === ')' || ch === ',' ? ch : 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error('Ký tự không hợp lệ');
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpression() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '*' || t.value === '/' || t.value === '%')) {
        const op = consume().value;
        const right = parsePower();
        if (op === '*') left *= right;
        else if (op === '/') {
          if (right === 0) throw new Error('Chia cho 0');
          left /= right;
        } else {
          if (right === 0) throw new Error('Chia cho 0');
          left %= right;
        }
      } else if (t && (t.type === '(' || t.type === 'ident')) {
        // Implicit multiplication: e.g. 2pi, 2(3+1)
        left *= parsePower();
      } else {
        break;
      }
    }
    return left;
  }

  function parsePower() {
    let base = parseUnary();
    if (peek() && peek().type === 'op' && peek().value === '^') {
      consume();
      const exp = parsePower(); // right-associative
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary() {
    const t = peek();
    if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
      consume();
      const val = parseUnary();
      return t.value === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Thiếu toán hạng');

    if (t.type === 'num') {
      consume();
      return t.value;
    }

    if (t.type === '(') {
      consume();
      const val = parseExpression();
      if (!peek() || peek().type !== ')') throw new Error('Thiếu dấu ngoặc đóng');
      consume();
      return val;
    }

    if (t.type === 'ident') {
      consume();
      const name = t.value;
      if (peek() && peek().type === '(') {
        const fn = FUNCTIONS[name];
        if (!fn) throw new Error(`Hàm không hỗ trợ: ${name}`);
        consume(); // '('
        const args = [];
        if (!peek() || peek().type !== ')') {
          args.push(parseExpression());
          while (peek() && peek().type === ',') {
            consume();
            args.push(parseExpression());
          }
        }
        if (!peek() || peek().type !== ')') throw new Error('Thiếu dấu ngoặc đóng');
        consume();
        if (args.length === 0) throw new Error(`Hàm ${name} cần tham số`);
        return fn(...args);
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return CONSTANTS[name];
      }
      throw new Error(`Biến không hợp lệ: ${name}`);
    }

    throw new Error('Lỗi cú pháp');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Lỗi cú pháp');
  }
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Không xác định');
  }
  const normalized = Object.is(result, -0) ? 0 : result;
  return Number(normalized.toPrecision(10)).toString();
};

// CSP-safe Programmer / Bitwise & IEEE-754 32-bit float utilities (v5.1.0)
window.parseFlexibleInteger = function parseFlexibleInteger(raw, defaultBase = 10) {
  const s = String(raw ?? '').trim().replace(/_/g, '').replace(/\s+/g, '');
  if (!s) throw new Error('Rỗng');
  let sign = 1;
  let body = s;
  if (body.startsWith('-')) {
    sign = -1;
    body = body.slice(1);
  } else if (body.startsWith('+')) {
    body = body.slice(1);
  }
  let base = Number(defaultBase) || 10;
  if (/^0x/i.test(body)) {
    base = 16;
    body = body.slice(2);
  } else if (/^0b/i.test(body)) {
    base = 2;
    body = body.slice(2);
  } else if (/^0o/i.test(body)) {
    base = 8;
    body = body.slice(2);
  }
  const patterns = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^[0-9]+$/, 16: /^[0-9a-f]+$/i };
  if (!patterns[base] || !patterns[base].test(body)) {
    throw new Error('Số không hợp lệ cho hệ cơ số đã chọn');
  }
  const val = parseInt(body, base) * sign;
  if (!Number.isSafeInteger(val)) throw new Error('Tràn số nguyên');
  return val;
};

window.convertBaseInteger = function convertBaseInteger(rawValue, fromBase = 10) {
  const n = window.parseFlexibleInteger(rawValue, fromBase);
  const u32 = n >>> 0;
  const s32 = n | 0;
  return {
    signed32: s32,
    unsigned32: u32,
    dec: String(s32),
    hex: '0x' + u32.toString(16).toUpperCase(),
    oct: '0o' + u32.toString(8),
    bin: u32.toString(2).padStart(8, '0'),
  };
};

window.computeBitwiseOp = function computeBitwiseOp(aStr, op, bStr = '0', base = 10) {
  const a = window.parseFlexibleInteger(aStr, base) | 0;
  const normalizedOp = String(op || '').trim().toUpperCase();
  let res;
  if (normalizedOp === 'NOT' || normalizedOp === '~') {
    res = ~a;
  } else {
    const b = window.parseFlexibleInteger(bStr, base) | 0;
    if (normalizedOp === 'AND' || normalizedOp === '&') res = a & b;
    else if (normalizedOp === 'OR' || normalizedOp === '|') res = a | b;
    else if (normalizedOp === 'XOR' || normalizedOp === '^') res = a ^ b;
    else if (normalizedOp === '<<') res = a << (b & 31);
    else if (normalizedOp === '>>') res = a >> (b & 31);
    else throw new Error(`Phép toán bitwise không hỗ trợ: ${op}`);
  }
  const u32 = res >>> 0;
  return {
    signed32: res | 0,
    unsigned32: u32,
    dec: String(res | 0),
    hex: '0x' + u32.toString(16).toUpperCase(),
    bin: u32.toString(2).padStart(8, '0'),
  };
};

window.float32ToIeee754 = function float32ToIeee754(rawNum) {
  const num = Number(rawNum);
  if (Number.isNaN(num) && String(rawNum).trim().toLowerCase() !== 'nan') {
    throw new Error('Số thực không hợp lệ');
  }
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setFloat32(0, num, false);
  const bits = view.getUint32(0, false);
  const bin = bits.toString(2).padStart(32, '0');
  const hex = bits.toString(16).toUpperCase().padStart(8, '0');
  const sign = bin[0];
  const exponentBits = bin.slice(1, 9);
  const mantissaBits = bin.slice(9);
  const exponentRaw = parseInt(exponentBits, 2);
  return {
    value: view.getFloat32(0, false),
    hex,
    bin,
    sign,
    exponentBits,
    exponentUnbiased: exponentRaw === 0 ? -126 : exponentRaw === 255 ? null : exponentRaw - 127,
    mantissaBits,
  };
};

window.ieee754HexToFloat32 = function ieee754HexToFloat32(rawHex) {
  const cleaned = String(rawHex ?? '').trim().replace(/^0x/i, '').replace(/\s+/g, '');
  if (!/^[0-9a-f]{1,8}$/i.test(cleaned)) {
    throw new Error('Mã Hex 32-bit không hợp lệ (tối đa 8 ký tự hex)');
  }
  const padded = cleaned.padStart(8, '0').toUpperCase();
  const bits = parseInt(padded, 16) >>> 0;
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setUint32(0, bits, false);
  const val = view.getFloat32(0, false);
  const bin = bits.toString(2).padStart(32, '0');
  const exponentBits = bin.slice(1, 9);
  const exponentRaw = parseInt(exponentBits, 2);
  return {
    value: val,
    hex: padded,
    bin,
    sign: bin[0],
    exponentBits,
    exponentUnbiased: exponentRaw === 0 ? -126 : exponentRaw === 255 ? null : exponentRaw - 127,
    mantissaBits: bin.slice(9),
  };
};

// --- Stage 6: CSP-Safe Multi-Language Code Highlighting, Strict Mermaid SVG & SM-2 Helpers ---
function escapeHtmlPure(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

window.normalizeHighlightLang = function normalizeHighlightLang(rawLang) {
  const token = String(rawLang || '').trim().toLowerCase();
  if (!token) return '';
  const aliases = {
    c: 'c',
    h: 'c',
    cpp: 'cpp',
    'c++': 'cpp',
    cc: 'cpp',
    v: 'verilog',
    sv: 'verilog',
    svh: 'verilog',
    verilog: 'verilog',
    systemverilog: 'verilog',
    py: 'python',
    python: 'python',
    r: 'r',
    rlang: 'r',
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    javascript: 'javascript',
    ts: 'typescript',
    typescript: 'typescript',
  };
  return aliases[token] || token;
};

function toAlphaTokenId(num) {
  let n = Number(num) + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function fromAlphaTokenId(alpha) {
  let n = 0;
  for (let i = 0; i < alpha.length; i += 1) {
    n = n * 26 + (alpha.charCodeAt(i) - 64);
  }
  return n - 1;
}

function fallbackHighlightMultiLang(rawCode, normLang = '') {
  // Escape &, <, >, " (keep ' literal inside <code> so single-quoted strings & Verilog 4'b1010 tokenize cleanly without &#39;)
  let html = String(rawCode ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const tokens = [];
  const stash = (cls, match) => {
    const alpha = toAlphaTokenId(tokens.length);
    tokens.push(`<span class="vsc-${cls}">${match}</span>`);
    return `\u0002${alpha}\u0003`;
  };

  // Verilog sized base literals first (e.g. 4'b1010, 8'hFF, 1'b1) so the apostrophe isn't mistaken for a string quote
  if (!normLang || normLang === 'verilog') {
    html = html.replace(/\b(\d+'[sS]?[bBhHdDoO][0-9a-fA-FxXzZ_]+)\b/g, (m) => stash('number', m));
  }

  // Single-pass comments & string literals (# comments apply to Python/R or non-C-family)
  const useHashComment = !normLang || normLang === 'python' || normLang === 'r';
  const commentAndStrRe = useHashComment
    ? /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|(?<!&)#(?!(?:include|define|ifdef|ifndef|endif)\b)[^\n]*|&quot;(?:\\.|[^&\n]|&(?!quot;))*?&quot;|'(?:\\.|[^'\\\n])*')/g
    : /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|&quot;(?:\\.|[^&\n]|&(?!quot;))*?&quot;|'(?:\\.|[^'\\\n])*')/g;

  html = html.replace(commentAndStrRe, (m) => {
    const isStr = m.startsWith('&quot;') || m.startsWith("'");
    return stash(isStr ? 'string' : 'comment', m);
  });

  // C / Verilog preprocessor directives (#include, `define, `timescale)
  html = html.replace(/(#[a-zA-Z_]+|`[a-zA-Z_]+)/g, (m) => stash('control', m));

  // R assignment arrow & pipe operators
  if (!normLang || normLang === 'r') {
    html = html.replace(/(&lt;-|-&gt;|%&gt;%)/g, (m) => stash('control', m));
  }

  // Control flow & hardware procedural blocks (C, Verilog/SystemVerilog, Python, R, JS)
  html = html.replace(
    /\b(return|if|else|elif|for|while|do|repeat|in|next|switch|case|casex|casez|endcase|default|break|continue|goto|try|catch|finally|throw|raise|with|as|yield|import|from|export|include|define|ifdef|ifndef|endif|begin|end|always_ff|always_comb|always_latch|always|initial|assign|posedge|negedge|forever|fork|join)\b/g,
    (m) => stash('control', m)
  );

  // Types, declarations & constants across C, Verilog/SV, Python, R, JS
  html = html.replace(
    /\b(void|int|char|float|double|long|short|unsigned|signed|size_t|uint8_t|uint16_t|uint32_t|int32_t|bool|boolean|const|let|var|static|extern|volatile|register|struct|union|enum|typedef|sizeof|class|interface|package|public|private|protected|virtual|auto|nullptr|NULL|null|undefined|true|false|True|False|None|TRUE|FALSE|NA|NaN|Inf|def|lambda|async|await|self|function|library|require|data\.frame|ggplot|aes|module|endmodule|macromodule|wire|tri|reg|logic|bit|byte|shortint|longint|integer|time|real|input|output|inout|parameter|localparam|genvar|generate|endgenerate|task|endtask|clocking|property|assert)\b/g,
    (m) => stash('keyword', m)
  );

  // Function / system task invocations
  html = html.replace(/(\$?[A-Za-z_][A-Za-z0-9_]*)(?=\s*\()/g, (m) => stash('func', m));

  // Numeric literals (hex, binary, floats, integers)
  html = html.replace(/\b(0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/g, (m) => stash('number', m));

  return html.replace(/\u0002([A-Z]+)\u0003/g, (_m, alpha) => tokens[fromAlphaTokenId(alpha)] || '');
}

window.highlightNoteCode = function highlightNoteCode(rawCode, lang = '') {
  const code = String(rawCode ?? '');
  const normLang = window.normalizeHighlightLang(lang);
  if (window.hljs && typeof window.hljs.highlight === 'function') {
    try {
      if (normLang && typeof window.hljs.getLanguage === 'function' && window.hljs.getLanguage(normLang)) {
        return window.hljs.highlight(code, { language: normLang, ignoreIllegals: true }).value;
      }
      if (!normLang && typeof window.hljs.highlightAuto === 'function') {
        return window.hljs.highlightAuto(code).value;
      }
    } catch {
      // Fall through to CSP-safe offline multi-language tokenizer
    }
  }
  return fallbackHighlightMultiLang(code, normLang);
};

window.renderNoteCodeBlock = function renderNoteCodeBlock(rawCode, lang = '') {
  const trimmed = String(rawCode ?? '').replace(/^\n+|\n+$/g, '');
  const rawLabel = String(lang || '').trim();
  const normLang = window.normalizeHighlightLang(rawLabel);
  const displayLabels = {
    c: 'C',
    cpp: 'C++',
    verilog: /^(sv|systemverilog)$/i.test(rawLabel) ? 'SYSTEMVERILOG' : 'VERILOG',
    python: 'PYTHON',
    r: 'R',
    javascript: 'JAVASCRIPT',
    typescript: 'TYPESCRIPT',
  };
  const badgeText = displayLabels[normLang] || (rawLabel ? rawLabel.toUpperCase() : 'CODE');
  const lines = trimmed ? trimmed.split('\n') : [''];
  const gutterHtml = lines.map((_l, i) => `<span>${i + 1}</span>`).join('');
  const highlighted = window.highlightNoteCode(trimmed, rawLabel);
  const encodedRaw = encodeURIComponent(trimmed);

  return (
    `<div class="vscode-block note-vscode-block" data-raw-code="${encodedRaw}">` +
      `<div class="vscode-header">` +
        `<div class="vscode-dots" aria-hidden="true"><span class="dot-red"></span><span class="dot-yellow"></span><span class="dot-green"></span></div>` +
        `<span class="vscode-lang">${escapeHtmlPure(badgeText)}</span>` +
        `<button type="button" class="vscode-copy-btn note-code-copy-btn" title="Sao chép code">📋 Copy</button>` +
      `</div>` +
      `<div class="vscode-body">` +
        `<div class="vscode-gutter" aria-hidden="true">${gutterHtml}</div>` +
        `<pre class="vscode-pre"><code class="hljs language-${escapeHtmlPure(normLang || 'plaintext')}">${highlighted}</code></pre>` +
      `</div>` +
    `</div>`
  );
};

window.sanitizeMermaidSvg = function sanitizeMermaidSvg(rawSvg) {
  const input = String(rawSvg ?? '').trim();
  if (!input || !/<svg[\s>]/i.test(input)) return '';
  let clean = input;
  // Strip dangerous embedded elements completely
  clean = clean.replace(/<script[\s\S]*?<\/script>/gi, '');
  clean = clean.replace(/<(iframe|object|embed|applet|meta|link|base)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, '');
  // Strip all inline event handlers (onload, onclick, onerror, etc.)
  clean = clean.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Neutralize javascript: or data:text/html URIs in href / xlink:href / src
  clean = clean.replace(
    /\s+(href|xlink:href|src)\s*=\s*(?:"\s*(?:javascript:|data:text\/html)[^"]*"|'\s*(?:javascript:|data:text\/html)[^']*')/gi,
    ''
  );
  return clean;
};

window.renderMermaidFallbackSvg = function renderMermaidFallbackSvg(rawDiagram) {
  const src = String(rawDiagram ?? '').trim();
  if (!src) return '';

  const lines = src
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));
  if (lines.length === 0) return '';

  const header = lines[0];
  const isState = /^stateDiagram(?:-v2)?\b/i.test(header);
  const dirMatch = header.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b/i);
  const direction = dirMatch ? dirMatch[1].toUpperCase() : 'TD';
  const horizontal = direction === 'LR' || direction === 'RL';

  const nodesMap = new Map();
  const edges = [];

  const ensureNode = (rawToken) => {
    const tok = String(rawToken || '').trim();
    if (!tok) return null;
    if (tok === '[*]') {
      const specialId = '__START_END__';
      if (!nodesMap.has(specialId)) {
        nodesMap.set(specialId, { id: specialId, label: '●', shape: 'circle' });
      }
      return specialId;
    }
    // Parse ID + shape: A[Label], B(Label), C{Label}, D((Label)), E([Label])
    const m =
      tok.match(/^([A-Za-z0-9_.-]+)\s*\(\((.+)\)\)$/) ||
      tok.match(/^([A-Za-z0-9_.-]+)\s*\(\[(.+)\]\)$/) ||
      tok.match(/^([A-Za-z0-9_.-]+)\s*\[(.+)\]$/) ||
      tok.match(/^([A-Za-z0-9_.-]+)\s*\((.+)\)$/) ||
      tok.match(/^([A-Za-z0-9_.-]+)\s*\{(.+)\}$/);
    if (m) {
      const id = m[1];
      const rawLbl = m[2].replace(/^["']|["']$/g, '').trim();
      let shape = 'rect';
      if (tok.includes('((')) shape = 'circle';
      else if (tok.includes('{')) shape = 'diamond';
      else if (tok.includes('(')) shape = 'round';
      nodesMap.set(id, { id, label: rawLbl || id, shape });
      return id;
    }
    const cleanId = tok.replace(/^["']|["']$/g, '').trim();
    if (!cleanId) return null;
    if (!nodesMap.has(cleanId)) {
      nodesMap.set(cleanId, {
        id: cleanId,
        label: cleanId,
        shape: isState ? 'round' : 'rect',
      });
    }
    return cleanId;
  };

  for (let idx = 1; idx < lines.length; idx += 1) {
    const line = lines[idx].replace(/;$/, '').trim();
    if (!line || /^(subgraph|end|direction|classDef|class|style|linkStyle)\b/i.test(line)) continue;

    // State alias: state "Idle State" as S0
    const stateAlias = line.match(/^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_.-]+)$/i);
    if (stateAlias) {
      nodesMap.set(stateAlias[2], { id: stateAlias[2], label: stateAlias[1], shape: 'round' });
      continue;
    }

    // Edge syntax:
    // 1) A -->|label| B   or A -.->|label| B   or A ==>|label| B
    // 2) A -- label --> B
    // 3) StateA --> StateB : event
    let edgeMatch = line.match(/^(.+?)\s*(-->|-.->|==>|--o|--x|---)\s*(?:\|([^|]+)\|)?\s*(.+?)(?:\s*:\s*(.+))?$/);
    let inlineLabel = '';
    let arrowOp = '-->';
    let leftRaw = '';
    let rightRaw = '';

    const midLabelMatch = line.match(/^(.+?)\s*--\s+([^-]+?)\s*(-->|---)\s*(.+)$/);
    if (midLabelMatch) {
      leftRaw = midLabelMatch[1];
      inlineLabel = midLabelMatch[2].trim();
      arrowOp = midLabelMatch[3];
      rightRaw = midLabelMatch[4];
    } else if (edgeMatch) {
      leftRaw = edgeMatch[1];
      arrowOp = edgeMatch[2];
      inlineLabel = (edgeMatch[3] || edgeMatch[5] || '').trim();
      rightRaw = edgeMatch[4];
    }

    if (leftRaw && rightRaw) {
      const fromId = ensureNode(leftRaw);
      const toId = ensureNode(rightRaw);
      if (fromId && toId) {
        edges.push({
          from: fromId,
          to: toId,
          label: inlineLabel,
          dashed: arrowOp.includes('.'),
          directed: arrowOp.includes('>') || arrowOp.includes('o') || arrowOp.includes('x'),
        });
      }
      continue;
    }

    // Standalone node definition
    ensureNode(line);
  }

  if (nodesMap.size === 0) {
    ensureNode(lines[0]);
  }

  const nodeList = Array.from(nodesMap.values());
  const indegree = new Map(nodeList.map((n) => [n.id, 0]));
  const adj = new Map(nodeList.map((n) => [n.id, []]));
  for (const e of edges) {
    if (e.from !== e.to && adj.has(e.from) && indegree.has(e.to)) {
      adj.get(e.from).push(e.to);
      indegree.set(e.to, (indegree.get(e.to) || 0) + 1);
    }
  }

  // Assign layered ranks via topological BFS (cycle-safe)
  const rankMap = new Map();
  const queue = [];
  for (const n of nodeList) {
    if ((indegree.get(n.id) || 0) === 0) {
      rankMap.set(n.id, 0);
      queue.push(n.id);
    }
  }
  if (queue.length === 0 && nodeList[0]) {
    rankMap.set(nodeList[0].id, 0);
    queue.push(nodeList[0].id);
  }
  while (queue.length > 0) {
    const cur = queue.shift();
    const curRank = rankMap.get(cur) || 0;
    for (const nxt of adj.get(cur) || []) {
      if (!rankMap.has(nxt)) {
        rankMap.set(nxt, curRank + 1);
        queue.push(nxt);
      }
    }
  }
  for (const n of nodeList) {
    if (!rankMap.has(n.id)) rankMap.set(n.id, 0);
  }

  const layers = new Map();
  for (const n of nodeList) {
    const r = rankMap.get(n.id) || 0;
    if (!layers.has(r)) layers.set(r, []);
    layers.get(r).push(n);
  }

  const sortedRanks = Array.from(layers.keys()).sort((a, b) => a - b);
  if (direction === 'RL' || direction === 'BT') sortedRanks.reverse();

  const NODE_W = 148;
  const NODE_H = 44;
  const GAP_MAIN = 88;
  const GAP_CROSS = 34;
  const PAD = 28;

  const maxPerLayer = Math.max(1, ...Array.from(layers.values()).map((arr) => arr.length));
  const posById = new Map();

  sortedRanks.forEach((rk, layerIdx) => {
    const group = layers.get(rk) || [];
    group.forEach((n, idxInLayer) => {
      const spanCount = group.length;
      if (horizontal) {
        const totalCross = maxPerLayer * NODE_H + (maxPerLayer - 1) * GAP_CROSS;
        const groupCross = spanCount * NODE_H + (spanCount - 1) * GAP_CROSS;
        const startY = PAD + (totalCross - groupCross) / 2;
        const cx = PAD + layerIdx * (NODE_W + GAP_MAIN) + NODE_W / 2;
        const cy = startY + idxInLayer * (NODE_H + GAP_CROSS) + NODE_H / 2;
        posById.set(n.id, { cx, cy, w: n.shape === 'circle' ? 42 : NODE_W, h: n.shape === 'circle' ? 42 : NODE_H });
      } else {
        const totalCross = maxPerLayer * NODE_W + (maxPerLayer - 1) * GAP_CROSS;
        const groupCross = spanCount * NODE_W + (spanCount - 1) * GAP_CROSS;
        const startX = PAD + (totalCross - groupCross) / 2;
        const cx = startX + idxInLayer * (NODE_W + GAP_CROSS) + NODE_W / 2;
        const cy = PAD + layerIdx * (NODE_H + GAP_MAIN) + NODE_H / 2;
        posById.set(n.id, { cx, cy, w: n.shape === 'circle' ? 42 : NODE_W, h: n.shape === 'circle' ? 42 : NODE_H });
      }
    });
  });

  const width = horizontal
    ? PAD * 2 + sortedRanks.length * NODE_W + Math.max(0, sortedRanks.length - 1) * GAP_MAIN
    : PAD * 2 + maxPerLayer * NODE_W + Math.max(0, maxPerLayer - 1) * GAP_CROSS;
  const height = horizontal
    ? PAD * 2 + maxPerLayer * NODE_H + Math.max(0, maxPerLayer - 1) * GAP_CROSS
    : PAD * 2 + sortedRanks.length * NODE_H + Math.max(0, sortedRanks.length - 1) * GAP_MAIN;

  const edgeSvgs = edges
    .map((e) => {
      const a = posById.get(e.from);
      const b = posById.get(e.to);
      if (!a || !b) return '';
      let x1 = a.cx;
      let y1 = a.cy;
      let x2 = b.cx;
      let y2 = b.cy;
      if (horizontal) {
        const sign = x2 >= x1 ? 1 : -1;
        x1 = a.cx + sign * (a.w / 2);
        x2 = b.cx - sign * (b.w / 2 + 4);
      } else {
        const sign = y2 >= y1 ? 1 : -1;
        y1 = a.cy + sign * (a.h / 2);
        y2 = b.cy - sign * (b.h / 2 + 4);
      }
      const mx = Math.round((x1 + x2) / 2);
      const my = Math.round((y1 + y2) / 2);
      const d = horizontal
        ? `M ${Math.round(x1)} ${Math.round(y1)} C ${mx} ${Math.round(y1)}, ${mx} ${Math.round(y2)}, ${Math.round(x2)} ${Math.round(y2)}`
        : `M ${Math.round(x1)} ${Math.round(y1)} C ${Math.round(x1)} ${my}, ${Math.round(x2)} ${my}, ${Math.round(x2)} ${Math.round(y2)}`;
      const dashAttr = e.dashed ? ' stroke-dasharray="6 4"' : '';
      const markerAttr = e.directed ? ' marker-end="url(#mybk-mm-arrow)"' : '';
      const labelHtml = e.label
        ? `<g transform="translate(${mx}, ${my - 6})">` +
            `<rect x="${-Math.min(70, e.label.length * 3.8 + 8)}" y="-10" width="${Math.min(140, e.label.length * 7.6 + 16)}" height="18" rx="6" fill="rgba(15,23,42,0.88)" stroke="rgba(148,163,184,0.35)" />` +
            `<text x="0" y="3" text-anchor="middle" fill="#cbd5e1" font-size="10.5" font-family="system-ui, sans-serif">${escapeHtmlPure(e.label.slice(0, 26))}</text>` +
          `</g>`
        : '';
      return `<path d="${d}" fill="none" stroke="#38bdf8" stroke-width="1.9"${dashAttr}${markerAttr} />${labelHtml}`;
    })
    .join('');

  const nodeSvgs = nodeList
    .map((n) => {
      const p = posById.get(n.id);
      if (!p) return '';
      const lbl = escapeHtmlPure(n.label.length > 22 ? `${n.label.slice(0, 20)}…` : n.label);
      let shapeSvg = '';
      if (n.shape === 'circle') {
        shapeSvg = `<circle cx="${p.cx}" cy="${p.cy}" r="${Math.round(p.w / 2)}" fill="rgba(30,41,59,0.92)" stroke="#38bdf8" stroke-width="1.8" />`;
      } else if (n.shape === 'diamond') {
        const pts = `${p.cx},${p.cy - p.h / 2 - 4} ${p.cx + p.w / 2 + 6},${p.cy} ${p.cx},${p.cy + p.h / 2 + 4} ${p.cx - p.w / 2 - 6},${p.cy}`;
        shapeSvg = `<polygon points="${pts}" fill="rgba(30,41,59,0.92)" stroke="#c084fc" stroke-width="1.8" />`;
      } else {
        const rx = n.shape === 'round' ? 18 : 8;
        shapeSvg = `<rect x="${Math.round(p.cx - p.w / 2)}" y="${Math.round(p.cy - p.h / 2)}" width="${p.w}" height="${p.h}" rx="${rx}" fill="rgba(30,41,59,0.92)" stroke="#38bdf8" stroke-width="1.8" />`;
      }
      return (
        `<g class="mm-node">` +
          shapeSvg +
          `<text x="${p.cx}" y="${p.cy + 4}" text-anchor="middle" fill="#f8fafc" font-size="12" font-weight="600" font-family="system-ui, sans-serif">${lbl}</text>` +
        `</g>`
      );
    })
    .join('');

  const rawSvg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.max(240, Math.round(width))} ${Math.max(110, Math.round(height))}" class="mybk-mermaid-svg" role="img" aria-label="Mermaid diagram">` +
      `<defs>` +
        `<marker id="mybk-mm-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">` +
          `<path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />` +
        `</marker>` +
      `</defs>` +
      edgeSvgs +
      nodeSvgs +
    `</svg>`;

  return window.sanitizeMermaidSvg(rawSvg);
};

window.extractFlashcardFromNoteText = function extractFlashcardFromNoteText(rawText, courseCode = 'GENERAL') {
  const text = String(rawText ?? '').trim();
  if (!text) return { front: '', back: '', complete: false };

  // 1. Explicit Q: ... / A: ... or Hỏi: ... / Đáp: ...
  const qaMatch = text.match(/^(?:Q|Hỏi|Câu hỏi)\s*[:.-]\s*([\s\S]+?)\n+(?:A|Đáp|Đáp án|Trả lời)\s*[:.-]\s*([\s\S]+)$/i);
  if (qaMatch) {
    return { front: qaMatch[1].trim(), back: qaMatch[2].trim(), complete: true };
  }

  // 2. Double-colon separator: Front :: Back
  const colonIdx = text.indexOf('::');
  if (colonIdx > 0) {
    const f = text.slice(0, colonIdx).trim();
    const b = text.slice(colonIdx + 2).trim();
    if (f && b) return { front: f, back: b, complete: true };
  }

  // 3. Multi-line block (Heading or first line -> Front, rest -> Back)
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const first = lines[0].replace(/^#+\s*/, '').replace(/^\*\*(.+)\*\*$/, '$1').trim();
    const rest = text.slice(text.indexOf(lines[0]) + lines[0].length).trim();
    if (first && rest) {
      return { front: first, back: rest, complete: true };
    }
  }

  // 4. Single line -> prefill Front so student can confirm/add Back
  return {
    front: text.replace(/^#+\s*/, '').trim(),
    back: '',
    complete: false,
    courseCode,
  };
};

window.previewSm2Intervals = function previewSm2Intervals(sm2 = {}) {
  const prevReps = Math.max(0, Math.floor(Number(sm2.repetitions) || 0));
  const prevInt = Math.max(0, Number(sm2.intervalDays) || 0);
  const prevEase = Math.max(1.3, Number.isFinite(Number(sm2.easeFactor)) ? Number(sm2.easeFactor) : 2.5);
  const calcDays = (q) => {
    if (q < 3) return 1;
    if (prevReps === 0) return 1;
    if (prevReps === 1) return 6;
    return Math.max(1, Math.round((prevInt > 0 ? prevInt : 6) * prevEase));
  };
  return {
    again: `${calcDays(1)}d`,
    hard: `${calcDays(3)}d`,
    good: `${calcDays(4)}d`,
    easy: `${calcDays(5)}d`,
  };
};

window.createStudyTools = function createStudyTools({ showToast, getPortals, onOverlayChange }) {
  // --- 1. WALL-CLOCK POMODORO FOCUS TIMER ---
  const POMO_COUNT_PREFIX = 'mybk:pomo-count:';
  function getTodayKey() {
    const d = new Date();
    return `${POMO_COUNT_PREFIX}${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function loadTodaySessions() {
    try {
      return Math.max(0, Number(localStorage.getItem(getTodayKey())) || 0);
    } catch {
      return 0;
    }
  }
  function incrementTodaySessions() {
    const next = loadTodaySessions() + 1;
    try {
      localStorage.setItem(getTodayKey(), String(next));
    } catch {
      // Ignore storage errors
    }
    return next;
  }

  const pomo = {
    mode: 'focus', // 'focus' | 'break'
    focusSec: 25 * 60,
    breakSec: 5 * 60,
    remaining: 25 * 60,
    endAt: 0,
    running: false,
    timer: null,
    todayCount: loadTodaySessions(),
    courseCode: 'GENERAL',
    courseName: 'Tự học chung',
  };

  let chimeCtx = null;
  let mermaidTheme = '';
  let mermaidRenderSeq = 0;

  const fcState = {
    open: false,
    tab: 'cards', // 'cards' | 'pomo'
    mode: 'due', // 'due' | 'all'
    courseFilter: 'ALL',
    cards: [],
    summary: { totalCards: 0, dueCount: 0, courses: [] },
    activeIndex: 0,
    flipped: false,
    editingId: '',
    pomoStats: null,
  };

  const dom = {
    btnPomo: document.getElementById('btn-pomo-toggle'),
    pomoLabel: document.getElementById('pomo-label'),
    btnPomoReset: document.getElementById('btn-pomo-reset'),
    pomoPopover: document.getElementById('pomo-popover'),
    pomoCourseSelect: document.getElementById('pomo-course-select'),
    pomoFocusInput: document.getElementById('pomo-focus-min'),
    pomoBreakInput: document.getElementById('pomo-break-min'),
    pomoTodayCount: document.getElementById('pomo-today-count'),
    btnPomoSwitchMode: document.getElementById('btn-pomo-switch-mode'),
    btnPomoSave: document.getElementById('btn-pomo-save'),
    btnPomoOpenStats: document.getElementById('btn-pomo-open-stats'),
    btnClosePomo: document.getElementById('btn-close-pomo'),

    btnFlashcardsOpen: document.getElementById('btn-flashcards-open'),
    flashcardsDueBadge: document.getElementById('flashcards-due-badge'),
    flashcardsModal: document.getElementById('flashcards-modal'),
    btnCloseFlashcards: document.getElementById('btn-close-flashcards'),
    btnFcTabCards: document.getElementById('btn-fc-tab-cards'),
    btnFcTabPomo: document.getElementById('btn-fc-tab-pomo'),
    fcPaneCards: document.getElementById('fc-pane-cards'),
    fcPanePomo: document.getElementById('fc-pane-pomo'),
    fcCourseFilter: document.getElementById('fc-course-filter'),
    btnFcModeDue: document.getElementById('btn-fc-mode-due'),
    btnFcModeAll: document.getElementById('btn-fc-mode-all'),
    btnFcToggleCreate: document.getElementById('btn-fc-toggle-create'),
    fcCreateForm: document.getElementById('fc-create-form'),
    fcInputCourse: document.getElementById('fc-input-course'),
    fcInputCourseName: document.getElementById('fc-input-course-name'),
    fcInputFront: document.getElementById('fc-input-front'),
    fcInputBack: document.getElementById('fc-input-back'),
    btnFcCancelCard: document.getElementById('btn-fc-cancel-card'),
    fcReviewStage: document.getElementById('fc-review-stage'),
    fcManageList: document.getElementById('fc-manage-list'),
    pomoStatsSummary: document.getElementById('pomo-stats-summary'),
    pomoWeeklyChart: document.getElementById('pomo-weekly-chart'),
    pomoCourseBreakdown: document.getElementById('pomo-course-breakdown'),

    btnDownloads: document.getElementById('btn-downloads'),
    downloadsDot: document.getElementById('downloads-dot'),
    downloadsPopover: document.getElementById('downloads-popover'),
    downloadsList: document.getElementById('downloads-list'),
    btnClearDownloads: document.getElementById('btn-clear-downloads'),
    btnCloseDownloads: document.getElementById('btn-close-downloads'),

    btnSplitToggle: document.getElementById('btn-split-toggle'),
    splitPane: document.getElementById('split-pane'),
    splitResizer: document.getElementById('split-resizer'),
    splitTypeSelect: document.getElementById('split-type-select'),
    splitPortalSelect: document.getElementById('split-portal-select'),
    splitSubjectSelect: document.getElementById('split-subject-select'),
    btnNoteToFlashcard: document.getElementById('btn-note-to-flashcard'),
    btnNoteModeToggle: document.getElementById('btn-note-mode-toggle'),
    btnCloseSplit: document.getElementById('btn-close-split'),
    notesEditorWrap: document.getElementById('notes-editor-wrap'),
    notesSnippetBar: document.getElementById('notes-snippet-bar'),
    notesTextarea: document.getElementById('notes-textarea'),
    notesPreview: document.getElementById('notes-preview'),
    notesSavedStatus: document.getElementById('notes-saved-status'),

    btnUpdatePill: document.getElementById('btn-update-pill'),
    updatePillText: document.getElementById('update-pill-text'),
    btnCheckUpdates: document.getElementById('btn-check-updates'),

    btnToolboxToggle: document.getElementById('btn-toolbox-toggle'),
    toolboxPopover: document.getElementById('toolbox-popover'),
    btnCloseToolbox: document.getElementById('btn-close-toolbox'),
    toolboxLivePomo: document.getElementById('toolbox-live-pomo'),
    toolboxLivePomoTime: document.getElementById('toolbox-live-pomo-time'),
    toolboxBadgeDot: document.getElementById('toolbox-badge-dot'),
    btnToolboxPomoCfg: document.getElementById('btn-toolbox-pomo-cfg'),
    btnToolboxCalc: document.getElementById('btn-toolbox-calc'),

    calcPanel: document.getElementById('exam-calc-panel'),
    btnCloseCalc: document.getElementById('btn-close-calc'),
    calcInput: document.getElementById('calc-expr-input'),
    calcResult: document.getElementById('calc-result-out'),
    calcGrid: document.getElementById('calc-btn-grid'),
    scratchpadInput: document.getElementById('exam-scratchpad-input'),
  };

  function syncToolboxBadge() {
    if (!dom.toolboxBadgeDot) return;
    const dueHidden = !dom.flashcardsDueBadge || dom.flashcardsDueBadge.classList.contains('hidden');
    const dlHidden = !dom.downloadsDot || dom.downloadsDot.classList.contains('hidden');
    dom.toolboxBadgeDot.classList.toggle('hidden', dueHidden && dlHidden);
  }

  function notifyOverlayState() {
    const tbOpen = Boolean(dom.toolboxPopover && !dom.toolboxPopover.classList.contains('hidden'));
    const dlOpen = Boolean(dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden'));
    const pomoOpen = Boolean(dom.pomoPopover && !dom.pomoPopover.classList.contains('hidden'));
    const calcOpen = Boolean(dom.calcPanel && !dom.calcPanel.classList.contains('hidden'));
    const fcOpen = Boolean(dom.flashcardsModal && !dom.flashcardsModal.classList.contains('hidden'));
    const anyOpen = tbOpen || dlOpen || pomoOpen || calcOpen || fcOpen;
    if (typeof onOverlayChange === 'function') {
      onOverlayChange(anyOpen);
    } else if (window.mybk && typeof window.mybk.setModalOpen === 'function') {
      window.mybk.setModalOpen(anyOpen);
    }
  }

  function setToolboxOpen(open) {
    if (!dom.toolboxPopover) return;
    if (open) {
      if (dom.downloadsPopover) dom.downloadsPopover.classList.add('hidden');
      if (dom.pomoPopover) dom.pomoPopover.classList.add('hidden');
    }
    dom.toolboxPopover.classList.toggle('hidden', !open);
    if (dom.btnToolboxToggle) {
      dom.btnToolboxToggle.classList.toggle('active', Boolean(open));
      dom.btnToolboxToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    notifyOverlayState();
  }

  function setDownloadsOpen(open) {
    if (!dom.downloadsPopover) return;
    if (open) {
      if (dom.pomoPopover) dom.pomoPopover.classList.add('hidden');
      if (dom.toolboxPopover) dom.toolboxPopover.classList.add('hidden');
      if (dom.btnToolboxToggle) {
        dom.btnToolboxToggle.classList.remove('active');
        dom.btnToolboxToggle.setAttribute('aria-expanded', 'false');
      }
    }
    dom.downloadsPopover.classList.toggle('hidden', !open);
    notifyOverlayState();
  }

  async function populatePomoCourseSelect() {
    if (!dom.pomoCourseSelect || !window.mybk || typeof window.mybk.getExamState !== 'function') return;
    try {
      const examState = await window.mybk.getExamState();
      const subjects = (examState && examState.subjects) || [];
      let html = '<option value="GENERAL" data-cname="Tự học chung">📌 Tự học chung</option>';
      const seen = new Set(['GENERAL']);
      for (const s of subjects) {
        const code = String(s.code || s.id || '').trim().toUpperCase();
        if (!code || seen.has(code)) continue;
        seen.add(code);
        const name = String(s.name || code).trim();
        html += `<option value="${escapeHtml(code)}" data-cname="${escapeHtml(name)}">${escapeHtml(code)} · ${escapeHtml(name)}</option>`;
      }
      if (pomo.courseCode && !seen.has(pomo.courseCode)) {
        html += `<option value="${escapeHtml(pomo.courseCode)}" data-cname="${escapeHtml(pomo.courseName || pomo.courseCode)}">${escapeHtml(pomo.courseCode)}</option>`;
      }
      dom.pomoCourseSelect.innerHTML = html;
      dom.pomoCourseSelect.value = pomo.courseCode || 'GENERAL';
    } catch {
      // Ignore
    }
  }

  function setPomoPopoverOpen(open) {
    if (!dom.pomoPopover) return;
    if (open) {
      if (dom.downloadsPopover) dom.downloadsPopover.classList.add('hidden');
      if (dom.toolboxPopover) dom.toolboxPopover.classList.add('hidden');
      if (dom.btnToolboxToggle) {
        dom.btnToolboxToggle.classList.remove('active');
        dom.btnToolboxToggle.setAttribute('aria-expanded', 'false');
      }
    }
    if (open) {
      populatePomoCourseSelect();
      if (dom.pomoFocusInput) dom.pomoFocusInput.value = String(Math.round(pomo.focusSec / 60));
      if (dom.pomoBreakInput) dom.pomoBreakInput.value = String(Math.round(pomo.breakSec / 60));
      if (dom.pomoTodayCount) dom.pomoTodayCount.textContent = String(pomo.todayCount);
      if (dom.btnPomoSwitchMode) {
        dom.btnPomoSwitchMode.textContent = pomo.mode === 'focus'
          ? '☕ Chuyển sang Nghỉ'
          : '🔥 Chuyển sang Học';
      }
    }
    dom.pomoPopover.classList.toggle('hidden', !open);
    notifyOverlayState();
  }

  function closePopovers() {
    let closed = false;
    if (dom.toolboxPopover && !dom.toolboxPopover.classList.contains('hidden')) {
      dom.toolboxPopover.classList.add('hidden');
      if (dom.btnToolboxToggle) {
        dom.btnToolboxToggle.classList.remove('active');
        dom.btnToolboxToggle.setAttribute('aria-expanded', 'false');
      }
      closed = true;
    }
    if (dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden')) {
      dom.downloadsPopover.classList.add('hidden');
      closed = true;
    }
    if (dom.pomoPopover && !dom.pomoPopover.classList.contains('hidden')) {
      dom.pomoPopover.classList.add('hidden');
      closed = true;
    }
    if (dom.calcPanel && !dom.calcPanel.classList.contains('hidden')) {
      dom.calcPanel.classList.add('hidden');
      closed = true;
    }
    if (dom.flashcardsModal && !dom.flashcardsModal.classList.contains('hidden')) {
      dom.flashcardsModal.classList.add('hidden');
      fcState.open = false;
      closed = true;
    }
    if (closed) notifyOverlayState();
    return closed;
  }

  function playGentleChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!chimeCtx || chimeCtx.state === 'closed') {
        chimeCtx = new AudioCtx();
      }
      if (chimeCtx.state === 'suspended') {
        chimeCtx.resume().catch(() => {});
      }
      const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5
      notes.forEach((freq, i) => {
        const osc = chimeCtx.createOscillator();
        const gain = chimeCtx.createGain();
        const t = chimeCtx.currentTime + i * 0.16;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
        osc.connect(gain);
        gain.connect(chimeCtx.destination);
        osc.start(t);
        osc.stop(t + 0.7);
      });
    } catch {
      // Ignore audio errors
    }
  }

  function formatMinSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function renderPomo() {
    const fMin = Math.round(pomo.focusSec / 60);
    const bMin = Math.round(pomo.breakSec / 60);
    const courseTag = pomo.courseCode && pomo.courseCode !== 'GENERAL' ? ` [${pomo.courseCode}]` : '';
    const timeText = formatMinSec(pomo.remaining);
    if (dom.pomoLabel) {
      dom.pomoLabel.textContent = timeText;
    }
    if (dom.btnPomo) {
      dom.btnPomo.classList.toggle('running', pomo.running);
      dom.btnPomo.classList.toggle('break-mode', pomo.mode === 'break');
      dom.btnPomo.title = pomo.mode === 'focus'
        ? `Pomodoro Học${courseTag} (${fMin}p · hôm nay ${pomo.todayCount} phiên) — Bấm chạy/dừng, chuột phải tuỳ chỉnh`
        : `Pomodoro Nghỉ (${bMin}p · hôm nay ${pomo.todayCount} phiên) — Bấm chạy/dừng, chuột phải tuỳ chỉnh`;
    }
    if (dom.toolboxLivePomo) {
      dom.toolboxLivePomo.classList.toggle('hidden', !pomo.running);
      dom.toolboxLivePomo.classList.toggle('break-mode', pomo.mode === 'break');
      if (dom.toolboxLivePomoTime) dom.toolboxLivePomoTime.textContent = timeText;
    }
  }

  function stopPomoTimer() {
    if (pomo.timer) {
      clearInterval(pomo.timer);
      pomo.timer = null;
    }
    if (pomo.running && pomo.endAt > 0) {
      pomo.remaining = Math.max(0, Math.ceil((pomo.endAt - Date.now()) / 1000));
    }
    pomo.running = false;
    pomo.endAt = 0;
  }

  async function logCompletedFocusSession(durationMin) {
    if (!window.mybk || typeof window.mybk.recordPomodoroSession !== 'function') return;
    try {
      const res = await window.mybk.recordPomodoroSession({
        courseCode: pomo.courseCode || 'GENERAL',
        courseName: pomo.courseName || 'Tự học chung',
        durationMin,
      });
      if (res && res.ok && res.stats) {
        fcState.pomoStats = res.stats;
        if (typeof res.stats.todaySessions === 'number') {
          pomo.todayCount = Math.max(pomo.todayCount, res.stats.todaySessions);
        }
        if (fcState.open && fcState.tab === 'pomo') {
          renderPomodoroStatsPane();
        }
      }
    } catch {
      // Non-fatal
    }
  }

  function togglePomo() {
    if (pomo.running) {
      stopPomoTimer();
      renderPomo();
      return;
    }
    if (pomo.remaining <= 0) {
      pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    }
    pomo.running = true;
    pomo.endAt = Date.now() + pomo.remaining * 1000;
    renderPomo();
    pomo.timer = setInterval(() => {
      const left = Math.ceil((pomo.endAt - Date.now()) / 1000);
      pomo.remaining = Math.max(0, left);
      if (pomo.remaining <= 0) {
        stopPomoTimer();
        playGentleChime();
        const fMin = Math.round(pomo.focusSec / 60);
        const bMin = Math.round(pomo.breakSec / 60);
        if (pomo.mode === 'focus') {
          pomo.todayCount = incrementTodaySessions();
          logCompletedFocusSession(fMin);
          pomo.mode = 'break';
          pomo.remaining = pomo.breakSec;
          const tag = pomo.courseCode !== 'GENERAL' ? ` (${pomo.courseCode})` : '';
          showToast(`Hoàn thành phiên ${fMin}p${tag} · Hôm nay: ${pomo.todayCount} phiên! Nghỉ ${bMin}p nhé.`, 'success');
        } else {
          pomo.mode = 'focus';
          pomo.remaining = pomo.focusSec;
          showToast(`Hết ${bMin}p nghỉ — Sẵn sàng phiên tập trung ${fMin}p mới!`, 'info');
        }
      }
      renderPomo();
    }, 500);
  }

  function switchPomoMode() {
    stopPomoTimer();
    pomo.mode = pomo.mode === 'focus' ? 'break' : 'focus';
    pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    renderPomo();
  }

  function resetPomo() {
    stopPomoTimer();
    pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    renderPomo();
  }

  async function savePomoSettings(focusMin, breakMin) {
    const f = Math.min(120, Math.max(5, Math.round(Number(focusMin) || 25)));
    const b = Math.min(60, Math.max(1, Math.round(Number(breakMin) || 5)));
    pomo.focusSec = f * 60;
    pomo.breakSec = b * 60;
    if (!pomo.running) {
      pomo.remaining = pomo.mode === 'focus' ? pomo.focusSec : pomo.breakSec;
    }
    renderPomo();
    if (window.mybk && typeof window.mybk.setPomodoro === 'function') {
      try {
        await window.mybk.setPomodoro({ focusMin: f, breakMin: b });
      } catch {
        // Non-fatal
      }
    }
    showToast(`Đã lưu Pomodoro ${f}p học / ${b}p nghỉ.`, 'success');
  }

  // --- 2. DOWNLOADS MANAGER ---
  let downloadsItems = [];

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderDownloads(list) {
    downloadsItems = Array.isArray(list) ? list : [];
    const hasActive = downloadsItems.some((d) => d.state === 'progressing');
    if (dom.downloadsDot) {
      dom.downloadsDot.classList.toggle('hidden', downloadsItems.length === 0);
      dom.downloadsDot.classList.toggle('active', hasActive);
    }
    syncToolboxBadge();
    if (!dom.downloadsList) return;
    if (downloadsItems.length === 0) {
      dom.downloadsList.innerHTML = '<div class="dl-empty">Chưa có file tải xuống nào</div>';
      return;
    }
    dom.downloadsList.innerHTML = '';
    for (const item of downloadsItems) {
      const pct = item.totalBytes > 0 ? Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)) : 0;
      const safeName = escapeHtml(item.filename || 'file');
      const row = document.createElement('div');
      row.className = 'dl-item';
      const metaText = item.state === 'progressing'
        ? `${pct}% · ${formatBytes(item.receivedBytes)}`
        : item.state === 'completed'
          ? `Hoàn tất · ${formatBytes(item.totalBytes || item.receivedBytes)}`
          : 'Đã hủy';
      row.innerHTML = `
        <div class="dl-info">
          <div class="dl-name" title="${safeName}">${safeName}</div>
          <div class="dl-meta">${metaText}</div>
          ${item.state === 'progressing' ? `<div class="dl-bar"><span style="width:${pct}%"></span></div>` : ''}
        </div>
        <div class="dl-actions">
          ${item.state === 'completed' ? '<button class="ghost-btn small-btn btn-dl-open">Mở</button><button class="ghost-btn small-btn btn-dl-folder" title="Mở thư mục">📂</button>' : ''}
        </div>
      `;
      const openBtn = row.querySelector('.btn-dl-open');
      if (openBtn) {
        openBtn.addEventListener('click', async () => {
          const res = await window.mybk.openDownload(item.savePath);
          if (res && !res.ok) showToast(res.error || 'Không thể mở file.', 'error');
        });
      }
      const folderBtn = row.querySelector('.btn-dl-folder');
      if (folderBtn) {
        folderBtn.addEventListener('click', async () => {
          const res = await window.mybk.showDownloadInFolder(item.savePath);
          if (res && !res.ok) showToast(res.error || 'Không tìm thấy file trong thư mục.', 'error');
        });
      }
      dom.downloadsList.appendChild(row);
    }
  }

  // --- 3. SPLIT VIEW & PER-SUBJECT NOTES (Markdown + KaTeX + highlight.js + Strict Mermaid) ---
  const split = {
    active: false,
    type: 'notes', // 'notes' | 'portal'
    portalId: 'stinfo',
    ratio: 0.52,
    subjectId: 'GENERAL',
    previewMode: false,
    notesMap: {},
    saveTimer: null,
    dirty: false,
  };

  function resolveCurrentSplitCourseMeta() {
    let code = String(split.subjectId || 'GENERAL').trim().toUpperCase() || 'GENERAL';
    let name = code === 'GENERAL' ? 'Ghi chú chung' : code;
    if (dom.splitSubjectSelect && dom.splitSubjectSelect.selectedOptions && dom.splitSubjectSelect.selectedOptions[0]) {
      const lbl = String(dom.splitSubjectSelect.selectedOptions[0].textContent || '').trim();
      const m = lbl.match(/^([A-Z]{2}\d{4})\s*·\s*(.+)$/i);
      if (m) {
        code = m[1].toUpperCase();
        name = m[2].trim();
      } else if (code !== 'GENERAL') {
        name = lbl.replace(/^📌\s*/, '') || code;
      }
    }
    return { courseCode: code, courseName: name };
  }

  async function flushPendingNoteSave() {
    if (split.saveTimer) {
      clearTimeout(split.saveTimer);
      split.saveTimer = null;
    }
    if (!split.dirty || !dom.notesTextarea) return;
    split.dirty = false;
    const subj = split.subjectId;
    const text = dom.notesTextarea.value;
    try {
      const res = await window.mybk.saveNote(subj, text);
      if (res && res.ok) {
        split.notesMap = res.notes;
        if (dom.notesSavedStatus && split.subjectId === subj) {
          dom.notesSavedStatus.textContent = 'Đã lưu';
        }
      }
    } catch {
      // Ignore flush errors
    }
  }

  function renderRichMarkdownHtml(rawInput, { allowMermaid = true } = {}) {
    const raw = String(rawInput ?? '');
    if (!raw.trim()) return '';

    const stashed = [];
    const stash = (htmlFragment) => {
      const idx = stashed.length;
      stashed.push(htmlFragment);
      return `@@NOTE_STASH_${idx}@@`;
    };

    // 1. Extract fenced code & Mermaid blocks BEFORE HTML-escaping so code/arrows stay intact
    const withFencesStashed = raw.replace(/```([a-zA-Z0-9_+#-]*)\n([\s\S]*?)```/g, (_m, langRaw, body) => {
      const lang = String(langRaw || '').trim().toLowerCase();
      if (allowMermaid && (lang === 'mermaid' || lang === 'mmd')) {
        const cleanDiagram = String(body || '').trim();
        const fallbackSvg = window.renderMermaidFallbackSvg(cleanDiagram);
        const encodedSrc = encodeURIComponent(cleanDiagram);
        return stash(
          `<div class="note-mermaid-card" data-mermaid-src="${encodedSrc}">` +
            `<div class="note-mermaid-head"><span>🔀 Sơ đồ Mermaid</span><span class="note-mermaid-badge">Strict SVG</span></div>` +
            `<div class="note-mermaid-stage">${fallbackSvg || '<span class="muted">Sơ đồ trống</span>'}</div>` +
          `</div>`
        );
      }
      return stash(window.renderNoteCodeBlock(body, langRaw));
    });

    // 2. Escape surrounding Markdown text against XSS
    let html = escapeHtml(withFencesStashed);

    // 3. Protect multiline display math $$...$$ and \[...\]
    html = html.replace(/\$\$([\s\S]*?)\$\$/g, (m) => stash(m));
    html = html.replace(/\\\[([\s\S]*?)\\\]/g, (m) => stash(m));

    // 4. Inline code
    html = html.replace(/`([^`\n]+)`/g, (_m, code) => stash(`<code class="inline-code">${code}</code>`));

    // 5. Headings, blockquotes, lists & bold
    html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^## (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^# (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^&gt;\s?(.+)$/gm, '<blockquote class="note-quote">$1</blockquote>');
    html = html.replace(/^[-*]\s+(.+)$/gm, '<div class="note-bullet-item">• $1</div>');
    html = html.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\n/g, '<br />');

    // 6. Restore stashed code/Mermaid/math fragments
    return html.replace(/@@NOTE_STASH_(\d+)@@/g, (_m, idx) => stashed[Number(idx)] || '');
  }

  function applyKatexIn(container) {
    if (!container || typeof window.renderMathInElement !== 'function') return;
    try {
      window.renderMathInElement(container, {
        delimiters: [
          { left: '$$', right: '$$', display: true },
          { left: '\\[', right: '\\]', display: true },
          { left: '$', right: '$', display: false },
          { left: '\\(', right: '\\)', display: false },
        ],
        throwOnError: false,
      });
    } catch {
      // Ignore KaTeX errors
    }
  }

  async function upgradeMermaidBlocksIn(container) {
    if (!container || !window.mermaid || typeof window.mermaid.render !== 'function') return;
    const cards = container.querySelectorAll('.note-mermaid-card[data-mermaid-src]');
    if (!cards.length) return;

    const docTheme = document.documentElement.getAttribute('data-theme') || 'dark';
    const desiredTheme = docTheme === 'light' || docTheme === 'original' ? 'default' : 'dark';
    if (mermaidTheme !== desiredTheme && typeof window.mermaid.initialize === 'function') {
      try {
        window.mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: desiredTheme,
          flowchart: { htmlLabels: false, curve: 'basis' },
        });
        mermaidTheme = desiredTheme;
      } catch {
        return;
      }
    }

    for (const card of cards) {
      const stage = card.querySelector('.note-mermaid-stage');
      const src = decodeURIComponent(card.dataset.mermaidSrc || '');
      if (!stage || !src) continue;
      try {
        mermaidRenderSeq += 1;
        const out = await window.mermaid.render(`mybk-mm-${mermaidRenderSeq}`, src);
        const svgStr = typeof out === 'string' ? out : (out && out.svg) || '';
        const safeSvg = window.sanitizeMermaidSvg(svgStr);
        if (safeSvg) {
          stage.innerHTML = safeSvg;
        }
      } catch {
        // Keep CSP-safe offline fallback SVG already rendered in stage
      }
    }
  }

  function renderNotePreview() {
    if (!dom.notesPreview || !dom.notesTextarea) return;
    const raw = dom.notesTextarea.value || '';
    if (!raw.trim()) {
      dom.notesPreview.innerHTML = '<p class="muted">Chưa có nội dung ghi chú...</p>';
      return;
    }

    dom.notesPreview.innerHTML = renderRichMarkdownHtml(raw, { allowMermaid: true });
    applyKatexIn(dom.notesPreview);
    upgradeMermaidBlocksIn(dom.notesPreview);
  }

  function insertNoteSnippet(kind) {
    if (!dom.notesTextarea) return;
    const snippets = {
      verilog:
        '```systemverilog\nmodule counter #(parameter WIDTH = 8) (\n  input  logic             clk,\n  input  logic             rst_n,\n  output logic [WIDTH-1:0] count\n);\n  always_ff @(posedge clk or negedge rst_n) begin\n    if (!rst_n) count <= \'0;\n    else        count <= count + 1\'b1;\n  end\nendmodule\n```\n',
      c:
        '```c\n#include <stdio.h>\n\nint main(void) {\n  int mask = 0xFF;\n  printf("mask = %d\\n", mask);\n  return 0;\n}\n```\n',
      mermaid:
        '```mermaid\nflowchart LR\n  A[Ngõ vào clk & rst_n] --> B{rst_n == 0?}\n  B -->|Đúng| C[Reset Thanh ghi]\n  B -->|Sai| D[Cập nhật Trạng thái kế]\n```\n',
      math: '$$\nH(j\\omega) = \\frac{V_{out}(j\\omega)}{V_{in}(j\\omega)} = \\frac{1}{1 + j\\omega RC}\n$$\n',
      qa: 'Hỏi: Điều kiện Nyquist để lấy mẫu không chồng phổ là gì?\nĐáp: Tần số lấy mẫu phải thỏa mãn $f_s \\ge 2 f_{max}$.\n',
    };
    const textToInsert = snippets[kind] || '';
    if (!textToInsert) return;

    if (split.previewMode) {
      split.previewMode = false;
      dom.notesTextarea.classList.remove('hidden');
      if (dom.notesPreview) dom.notesPreview.classList.add('hidden');
      if (dom.btnNoteModeToggle) dom.btnNoteModeToggle.textContent = '👁️ Xem';
    }

    const ta = dom.notesTextarea;
    const start = ta.selectionStart || 0;
    const end = ta.selectionEnd || 0;
    const before = ta.value.slice(0, start);
    const after = ta.value.slice(end);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    ta.value = `${before}${prefix}${textToInsert}${after}`;
    const cursor = (before + prefix + textToInsert).length;
    ta.focus();
    ta.setSelectionRange(cursor, cursor);
    ta.dispatchEvent(new Event('input'));
  }

  async function handleCreateFlashcardFromNotes() {
    let rawSelection = '';
    if (!split.previewMode && dom.notesTextarea) {
      const start = dom.notesTextarea.selectionStart || 0;
      const end = dom.notesTextarea.selectionEnd || 0;
      rawSelection = end > start ? dom.notesTextarea.value.slice(start, end) : dom.notesTextarea.value;
    } else if (window.getSelection) {
      rawSelection = String(window.getSelection() || '').trim();
      if (!rawSelection && dom.notesTextarea) rawSelection = dom.notesTextarea.value;
    }

    const { courseCode, courseName } = resolveCurrentSplitCourseMeta();
    const parsed = window.extractFlashcardFromNoteText(rawSelection, courseCode);

    if (parsed.complete && window.mybk && typeof window.mybk.upsertFlashcard === 'function') {
      const res = await window.mybk.upsertFlashcard({
        courseCode,
        courseName,
        front: parsed.front,
        back: parsed.back,
        source: 'notes',
      });
      if (res && res.ok) {
        applyFlashcardsState(res);
        showToast(
          res.isNew
            ? `Đã tạo Flashcard SM-2 mới cho ${courseCode}!`
            : `Đã cập nhật Flashcard SM-2 cho ${courseCode}!`,
          'success'
        );
        return;
      }
    }

    // Open Flashcards Modal with form pre-filled so student can complete/edit
    await openFlashcardsModal('cards', {
      courseCode,
      courseName,
      front: parsed.front,
      back: parsed.back,
    });
  }

  function loadNoteForSubject(subjectId) {
    split.subjectId = subjectId || 'GENERAL';
    split.dirty = false;
    const entry = split.notesMap[split.subjectId];
    if (dom.notesTextarea) {
      dom.notesTextarea.value = entry ? entry.content : '';
    }
    // Sync default Pomodoro course if user hasn't picked another active course
    const meta = resolveCurrentSplitCourseMeta();
    if (meta.courseCode && meta.courseCode !== 'GENERAL' && !pomo.running) {
      pomo.courseCode = meta.courseCode;
      pomo.courseName = meta.courseName;
      renderPomo();
    }
    if (split.previewMode) renderNotePreview();
    if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = entry ? 'Đã lưu' : '';
  }

  function syncSplitCssVars() {
    const rightPct = Math.round((1 - split.ratio) * 100);
    document.body.classList.toggle('split-active', split.active);
    document.documentElement.style.setProperty('--split-pane-width', split.active ? `${rightPct}%` : '0px');
    if (dom.splitPane) {
      dom.splitPane.classList.toggle('hidden', !split.active);
      dom.splitPane.style.width = `${rightPct}%`;
    }
    if (dom.splitResizer) {
      dom.splitResizer.classList.toggle('hidden', !split.active);
      dom.splitResizer.style.left = `${Math.round(split.ratio * 100)}%`;
    }
  }

  async function applySplitLayout() {
    if (dom.btnSplitToggle) dom.btnSplitToggle.classList.toggle('active', split.active);
    syncSplitCssVars();
    const isNotes = split.type === 'notes';
    if (dom.splitTypeSelect) dom.splitTypeSelect.value = split.type;
    if (dom.splitPortalSelect) dom.splitPortalSelect.classList.toggle('hidden', isNotes);
    if (dom.splitSubjectSelect) dom.splitSubjectSelect.classList.toggle('hidden', !isNotes);
    if (dom.btnNoteToFlashcard) dom.btnNoteToFlashcard.classList.toggle('hidden', !isNotes);
    if (dom.btnNoteModeToggle) dom.btnNoteModeToggle.classList.toggle('hidden', !isNotes);
    if (dom.notesEditorWrap) dom.notesEditorWrap.classList.toggle('hidden', !isNotes);

    await window.mybk.setSplitState({
      active: split.active,
      type: split.type,
      portalId: split.portalId,
      ratio: split.ratio,
    });
  }

  async function toggleSplit(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !split.active;
    if (!next && split.active) {
      await flushPendingNoteSave();
    }
    split.active = next;
    if (split.active) {
      await populateSplitSelectors();
      split.notesMap = await window.mybk.getNotes();
      loadNoteForSubject(split.subjectId);
    }
    await applySplitLayout();
  }

  async function populateSplitSelectors() {
    if (dom.splitPortalSelect && typeof getPortals === 'function') {
      const portals = getPortals() || [];
      dom.splitPortalSelect.innerHTML = portals
        .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === split.portalId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
        .join('');
    }
    if (dom.splitSubjectSelect) {
      try {
        const examState = await window.mybk.getExamState();
        const subjects = (examState && examState.subjects) || [];
        dom.splitSubjectSelect.innerHTML =
          '<option value="GENERAL">📌 Ghi chú chung</option>' +
          subjects
            .map((s) => `<option value="${escapeHtml(s.id)}">${s.code ? `${escapeHtml(s.code)} · ` : ''}${escapeHtml(s.name)}</option>`)
            .join('');
        dom.splitSubjectSelect.value = split.subjectId;
      } catch {
        // Ignore
      }
    }
  }

  // --- 4. SCIENTIFIC / PROGRAMMER CALCULATOR & SCRATCHPAD ---
  function runCalc() {
    if (!dom.calcInput || !dom.calcResult) return;
    try {
      const out = window.evaluateMathExpression(dom.calcInput.value);
      dom.calcResult.textContent = out ? `= ${out}` : '';
      dom.calcResult.classList.remove('error');
    } catch (err) {
      dom.calcResult.textContent = err.message || 'Lỗi cú pháp';
      dom.calcResult.classList.add('error');
    }
  }

  function toggleCalcPanel(force) {
    if (!dom.calcPanel) return;
    const show = typeof force === 'boolean' ? force : dom.calcPanel.classList.contains('hidden');
    if (show && dom.toolboxPopover) {
      dom.toolboxPopover.classList.add('hidden');
      if (dom.btnToolboxToggle) {
        dom.btnToolboxToggle.classList.remove('active');
        dom.btnToolboxToggle.setAttribute('aria-expanded', 'false');
      }
    }
    dom.calcPanel.classList.toggle('hidden', !show);
    notifyOverlayState();
    if (show && dom.calcInput) dom.calcInput.focus();
  }

  // --- 5. SPACED REPETITION FLASHCARDS (SM-2) & POMODORO WEEKLY STATS ---
  function updateFlashcardsDueBadge() {
    const due = (fcState.summary && Number(fcState.summary.dueCount)) || 0;
    if (dom.flashcardsDueBadge) {
      dom.flashcardsDueBadge.textContent = String(due);
      dom.flashcardsDueBadge.classList.toggle('hidden', due <= 0);
    }
    if (dom.btnFlashcardsOpen) {
      dom.btnFlashcardsOpen.classList.toggle('has-due', due > 0);
    }
    syncToolboxBadge();
  }

  function applyFlashcardsState(payload) {
    if (!payload) return;
    if (Array.isArray(payload.cards)) fcState.cards = payload.cards;
    if (payload.summary && typeof payload.summary === 'object') fcState.summary = payload.summary;
    updateFlashcardsDueBadge();
    if (fcState.open && fcState.tab === 'cards') {
      renderFlashcardsPane();
    }
  }

  function getFilteredFlashcards() {
    const nowMs = Date.now();
    return fcState.cards.filter((c) => {
      if (fcState.courseFilter !== 'ALL' && c.courseCode !== fcState.courseFilter) return false;
      if (fcState.mode === 'due') {
        const dueMs = new Date(c.sm2 && c.sm2.dueAt).getTime();
        return Number.isNaN(dueMs) || dueMs <= nowMs;
      }
      return true;
    });
  }

  function renderFlashcardsPane() {
    if (!dom.fcReviewStage) return;
    const totalCount = fcState.cards.length;
    const dueCount = (fcState.summary && Number(fcState.summary.dueCount)) || 0;

    if (dom.btnFcModeDue) {
      dom.btnFcModeDue.textContent = `🔥 Đến hạn (${dueCount})`;
      dom.btnFcModeDue.classList.toggle('active', fcState.mode === 'due');
    }
    if (dom.btnFcModeAll) {
      dom.btnFcModeAll.textContent = `🗂️ Kho thẻ (${totalCount})`;
      dom.btnFcModeAll.classList.toggle('active', fcState.mode === 'all');
    }

    if (dom.fcCourseFilter) {
      const courses = (fcState.summary && Array.isArray(fcState.summary.courses)) ? fcState.summary.courses : [];
      let opts = `<option value="ALL">📚 Tất cả môn (${totalCount})</option>`;
      for (const c of courses) {
        opts += `<option value="${escapeHtml(c.courseCode)}">${escapeHtml(c.courseCode)} · ${escapeHtml(c.courseName)} (${c.dueCount}/${c.totalCount})</option>`;
      }
      dom.fcCourseFilter.innerHTML = opts;
      if (fcState.courseFilter !== 'ALL' && !courses.some((c) => c.courseCode === fcState.courseFilter)) {
        fcState.courseFilter = 'ALL';
      }
      dom.fcCourseFilter.value = fcState.courseFilter;
    }

    const deck = getFilteredFlashcards();
    if (fcState.activeIndex >= deck.length) fcState.activeIndex = 0;
    const activeCard = deck[fcState.activeIndex] || null;

    if (!activeCard) {
      dom.fcReviewStage.innerHTML = `
        <div class="fc-empty-state">
          <div class="fc-empty-icon">${fcState.mode === 'due' && totalCount > 0 ? '🎉' : '🃏'}</div>
          <h3>${fcState.mode === 'due' && totalCount > 0 ? 'Tuyệt vời! Bạn đã ôn hết thẻ đến hạn hôm nay' : 'Chưa có thẻ Flashcard nào trong mục này'}</h3>
          <p class="muted">
            ${fcState.mode === 'due' && totalCount > 0
              ? 'Bạn có thể chuyển sang tab "🗂️ Kho thẻ" để xem lại toàn bộ thẻ hoặc tạo thẻ mới từ Phòng Thi Thử AI &amp; Split Notes.'
              : 'Bấm "🃏 +Thẻ" trong Split Notes, lưu câu sai từ Phòng Thi Thử AI, hoặc bấm "+ Tạo thẻ mới" ở góc phải.'}
          </p>
        </div>
      `;
    } else {
      const intervals = window.previewSm2Intervals(activeCard.sm2 || {});
      const sourceLabels = { exam: '✨ Từ Thi thử AI', notes: '📝 Từ Split Notes', manual: '✍️ Tự tạo' };
      const sm2 = activeCard.sm2 || {};
      dom.fcReviewStage.innerHTML = `
        <div class="fc-card-meta-bar">
          <div class="fc-card-meta-left">
            <span class="course-code-badge">${escapeHtml(activeCard.courseCode)}</span>
            <span class="muted">${escapeHtml(activeCard.courseName || '')}</span>
            <span class="planner-pill">${sourceLabels[activeCard.source] || 'Flashcard'}</span>
          </div>
          <div class="fc-card-meta-right">
            <span class="muted">Thẻ ${fcState.activeIndex + 1} / ${deck.length} · Chu kỳ: ${sm2.intervalDays || 0}d · EF ${(sm2.easeFactor || 2.5).toFixed(2)}</span>
            <button type="button" class="ghost-btn small-btn" id="btn-fc-edit-current" title="Sửa thẻ này">✏️</button>
            <button type="button" class="ghost-btn small-btn" id="btn-fc-delete-current" title="Xóa thẻ này">🗑️</button>
          </div>
        </div>

        <div class="fc-flip-card${fcState.flipped ? ' flipped' : ''}" id="fc-flip-card" tabindex="0" role="button" aria-label="Bấm hoặc nhấn Space để lật thẻ">
          <div class="fc-face fc-face-front">
            <div class="fc-face-label">CÂU HỎI / MẶT TRƯỚC <span>Bấm hoặc nhấn Space để lật ↻</span></div>
            <div class="fc-face-content" id="fc-front-content">${renderRichMarkdownHtml(activeCard.front, { allowMermaid: false })}</div>
          </div>
          <div class="fc-face fc-face-back hidden">
            <div class="fc-face-label">ĐÁP ÁN &amp; GIẢI THÍCH <span>Bấm để xem lại câu hỏi ↺</span></div>
            <div class="fc-face-content" id="fc-back-content">${renderRichMarkdownHtml(activeCard.back, { allowMermaid: false })}</div>
          </div>
        </div>

        <div class="fc-review-controls">
          ${deck.length > 1 ? `<button type="button" class="ghost-btn small-btn" id="btn-fc-prev">← Trước</button>` : ''}
          ${!fcState.flipped
            ? `<button type="button" class="primary-btn" id="btn-fc-flip-reveal">👁️ Lật xem đáp án (Space)</button>`
            : `<div class="fc-sm2-buttons" id="fc-sm2-buttons">
                 <button type="button" class="fc-rate-btn rate-again" data-sm2-q="1"><strong>1 · Quên</strong><small>Ôn lại ${intervals.again}</small></button>
                 <button type="button" class="fc-rate-btn rate-hard" data-sm2-q="3"><strong>2 · Khó</strong><small>${intervals.hard}</small></button>
                 <button type="button" class="fc-rate-btn rate-good" data-sm2-q="4"><strong>3 · Tốt</strong><small>${intervals.good}</small></button>
                 <button type="button" class="fc-rate-btn rate-easy" data-sm2-q="5"><strong>4 · Dễ</strong><small>${intervals.easy}</small></button>
               </div>`
          }
          ${deck.length > 1 ? `<button type="button" class="ghost-btn small-btn" id="btn-fc-next">Tiếp →</button>` : ''}
        </div>
      `;

      const frontFace = dom.fcReviewStage.querySelector('.fc-face-front');
      const backFace = dom.fcReviewStage.querySelector('.fc-face-back');
      if (frontFace && backFace) {
        frontFace.classList.toggle('hidden', fcState.flipped);
        backFace.classList.toggle('hidden', !fcState.flipped);
      }
      applyKatexIn(dom.fcReviewStage);
    }

    if (dom.fcManageList) {
      const showManage = fcState.mode === 'all' && deck.length > 0;
      dom.fcManageList.classList.toggle('hidden', !showManage);
      if (showManage) {
        dom.fcManageList.innerHTML = deck
          .map((c, idx) => {
            const dueDate = new Date(c.sm2 && c.sm2.dueAt);
            const isDue = Number.isNaN(dueDate.getTime()) || dueDate.getTime() <= Date.now();
            const snippet = c.front.replace(/\s+/g, ' ').slice(0, 90);
            return `
              <button type="button" class="fc-manage-row${idx === fcState.activeIndex ? ' active' : ''}" data-fc-jump="${idx}">
                <span class="course-code-badge">${escapeHtml(c.courseCode)}</span>
                <span class="fc-manage-front">${escapeHtml(snippet)}</span>
                <span class="planner-pill">${isDue ? '🔥 Đến hạn' : `${c.sm2.intervalDays || 0}d`}</span>
              </button>
            `;
          })
          .join('');
      }
    }
  }

  function renderPomodoroStatsPane() {
    const st = fcState.pomoStats || {
      todayMinutes: 0,
      todaySessions: 0,
      weekMinutes: 0,
      weekSessions: 0,
      streakDays: 0,
      totalMinutesAllTime: 0,
      totalSessionsAllTime: 0,
      maxDailyMinutes: 25,
      dailySeries: [],
      byCourse: [],
    };

    if (dom.pomoStatsSummary) {
      dom.pomoStatsSummary.innerHTML = `
        <div class="pomo-stat-box">
          <span class="pomo-stat-label">Hôm nay</span>
          <strong>${st.todayMinutes} phút</strong>
          <small>${st.todaySessions} phiên hoàn thành</small>
        </div>
        <div class="pomo-stat-box">
          <span class="pomo-stat-label">7 ngày qua</span>
          <strong>${st.weekMinutes} phút</strong>
          <small>${st.weekSessions} phiên tập trung</small>
        </div>
        <div class="pomo-stat-box">
          <span class="pomo-stat-label">Chuỗi duy trì</span>
          <strong>🔥 ${st.streakDays} ngày</strong>
          <small>Liên tiếp có Pomodoro</small>
        </div>
        <div class="pomo-stat-box">
          <span class="pomo-stat-label">Tổng tích lũy</span>
          <strong>${Math.round((st.totalMinutesAllTime / 60) * 10) / 10} giờ</strong>
          <small>${st.totalSessionsAllTime} phiên</small>
        </div>
      `;
    }

    if (dom.pomoWeeklyChart) {
      const series = Array.isArray(st.dailySeries) ? st.dailySeries : [];
      const maxM = Math.max(25, Number(st.maxDailyMinutes) || 25);
      dom.pomoWeeklyChart.innerHTML = series.length
        ? `<div class="pomo-bars-wrap">
             ${series
               .map((d) => {
                 const pct = d.minutes > 0 ? Math.max(8, Math.round((d.minutes / maxM) * 100)) : 3;
                 return `
                   <div class="pomo-bar-col${d.isToday ? ' today' : ''}" title="${escapeHtml(d.dayLabel)} (${escapeHtml(d.shortDate)}): ${d.minutes} phút (${d.sessions} phiên)">
                     <span class="pomo-bar-val">${d.minutes > 0 ? `${d.minutes}p` : ''}</span>
                     <div class="pomo-bar-track"><div class="pomo-bar-fill" style="height:${pct}%"></div></div>
                     <span class="pomo-bar-day">${escapeHtml(d.dayLabel)}</span>
                     <small class="pomo-bar-date">${escapeHtml(d.shortDate)}</small>
                   </div>
                 `;
               })
               .join('')}
           </div>`
        : '<p class="muted">Chưa có dữ liệu phiên tập trung trong 7 ngày gần nhất.</p>';
    }

    if (dom.pomoCourseBreakdown) {
      const courses = Array.isArray(st.byCourse) ? st.byCourse : [];
      dom.pomoCourseBreakdown.innerHTML = courses.length
        ? courses
            .map(
              (c) => `
                <div class="pomo-course-row">
                  <div class="pomo-course-row-head">
                    <span><strong class="course-code-badge">${escapeHtml(c.courseCode)}</strong> ${escapeHtml(c.courseName || '')}</span>
                    <span><strong>${c.minutes} phút</strong> · ${c.sessions} phiên (${c.percent}%)</span>
                  </div>
                  <div class="stat-bar"><span style="width:${c.percent}%"></span></div>
                </div>
              `
            )
            .join('')
        : '<p class="muted">Chưa có phiên Pomodoro nào trong tuần. Chuột phải vào nút 🍅 Pomodoro trên thanh tiêu đề để chọn môn và bắt đầu tập trung!</p>';
    }
  }

  function switchFlashcardsModalTab(tab) {
    fcState.tab = tab === 'pomo' ? 'pomo' : 'cards';
    const isPomo = fcState.tab === 'pomo';
    if (dom.btnFcTabCards) {
      dom.btnFcTabCards.classList.toggle('active', !isPomo);
      dom.btnFcTabCards.setAttribute('aria-selected', String(!isPomo));
    }
    if (dom.btnFcTabPomo) {
      dom.btnFcTabPomo.classList.toggle('active', isPomo);
      dom.btnFcTabPomo.setAttribute('aria-selected', String(isPomo));
    }
    if (dom.fcPaneCards) dom.fcPaneCards.classList.toggle('hidden', isPomo);
    if (dom.fcPanePomo) dom.fcPanePomo.classList.toggle('hidden', !isPomo);
    if (isPomo) renderPomodoroStatsPane();
    else renderFlashcardsPane();
  }

  async function refreshStudyHubData() {
    if (window.mybk && typeof window.mybk.getFlashcards === 'function') {
      try {
        const fcRes = await window.mybk.getFlashcards();
        if (fcRes && fcRes.ok) {
          fcState.cards = fcRes.cards || [];
          fcState.summary = fcRes.summary || { totalCards: 0, dueCount: 0, courses: [] };
          updateFlashcardsDueBadge();
        }
      } catch {
        // Ignore
      }
    }
    if (window.mybk && typeof window.mybk.getPomodoroStats === 'function') {
      try {
        const pRes = await window.mybk.getPomodoroStats();
        if (pRes && pRes.ok && pRes.stats) {
          fcState.pomoStats = pRes.stats;
        }
      } catch {
        // Ignore
      }
    }
  }

  async function openFlashcardsModal(initialTab = 'cards', prefillCard = null) {
    if (!dom.flashcardsModal) return;
    if (dom.toolboxPopover) {
      dom.toolboxPopover.classList.add('hidden');
      if (dom.btnToolboxToggle) {
        dom.btnToolboxToggle.classList.remove('active');
        dom.btnToolboxToggle.setAttribute('aria-expanded', 'false');
      }
    }
    if (dom.downloadsPopover) dom.downloadsPopover.classList.add('hidden');
    if (dom.pomoPopover) dom.pomoPopover.classList.add('hidden');

    await refreshStudyHubData();
    fcState.open = true;
    fcState.flipped = false;
    dom.flashcardsModal.classList.remove('hidden');
    notifyOverlayState();

    if (prefillCard && dom.fcCreateForm) {
      fcState.editingId = prefillCard.id || '';
      dom.fcCreateForm.classList.remove('hidden');
      if (dom.fcInputCourse) dom.fcInputCourse.value = prefillCard.courseCode || 'GENERAL';
      if (dom.fcInputCourseName) dom.fcInputCourseName.value = prefillCard.courseName || '';
      if (dom.fcInputFront) dom.fcInputFront.value = prefillCard.front || '';
      if (dom.fcInputBack) dom.fcInputBack.value = prefillCard.back || '';
      switchFlashcardsModalTab('cards');
      requestAnimationFrame(() => {
        if (prefillCard.front && !prefillCard.back && dom.fcInputBack) dom.fcInputBack.focus();
        else if (dom.fcInputFront) dom.fcInputFront.focus();
      });
      return;
    }

    if (dom.fcCreateForm) dom.fcCreateForm.classList.add('hidden');
    if (initialTab === 'cards' && fcState.summary.dueCount === 0 && fcState.cards.length > 0) {
      fcState.mode = 'all';
    } else if (initialTab === 'cards' && fcState.summary.dueCount > 0) {
      fcState.mode = 'due';
    }
    switchFlashcardsModalTab(initialTab);
  }

  function closeFlashcardsModal() {
    if (!dom.flashcardsModal) return;
    fcState.open = false;
    fcState.editingId = '';
    dom.flashcardsModal.classList.add('hidden');
    notifyOverlayState();
  }

  function toggleFlashcardsModal(initialTab = 'cards') {
    if (fcState.open) closeFlashcardsModal();
    else openFlashcardsModal(initialTab);
  }

  async function submitFlashcardReview(quality) {
    const deck = getFilteredFlashcards();
    const card = deck[fcState.activeIndex];
    if (!card || !window.mybk || typeof window.mybk.reviewFlashcard !== 'function') return;
    const res = await window.mybk.reviewFlashcard(card.id, Number(quality));
    if (res && res.ok) {
      fcState.flipped = false;
      applyFlashcardsState(res);
      showToast(`Đã ghi nhận ôn tập (${card.courseCode}) — hẹn ôn lại sau ${res.card.sm2.intervalDays} ngày!`, 'success');
    } else {
      showToast((res && res.error) || 'Không thể lưu kết quả ôn tập.', 'error');
    }
  }

  // --- 6. BIND EVENTS ---
  function bindEvents() {
    if (dom.btnPomo) {
      dom.btnPomo.addEventListener('click', togglePomo);
      dom.btnPomo.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (dom.pomoPopover) {
          const isHidden = dom.pomoPopover.classList.contains('hidden');
          setPomoPopoverOpen(isHidden);
        } else {
          switchPomoMode();
        }
      });
    }
    if (dom.btnPomoReset) {
      dom.btnPomoReset.addEventListener('click', resetPomo);
    }
    if (dom.btnClosePomo) {
      dom.btnClosePomo.addEventListener('click', () => setPomoPopoverOpen(false));
    }
    if (dom.pomoCourseSelect) {
      dom.pomoCourseSelect.addEventListener('change', () => {
        const opt = dom.pomoCourseSelect.selectedOptions && dom.pomoCourseSelect.selectedOptions[0];
        pomo.courseCode = dom.pomoCourseSelect.value || 'GENERAL';
        pomo.courseName = (opt && opt.dataset.cname) || pomo.courseCode;
        renderPomo();
      });
    }
    if (dom.btnPomoOpenStats) {
      dom.btnPomoOpenStats.addEventListener('click', () => {
        setPomoPopoverOpen(false);
        openFlashcardsModal('pomo');
      });
    }
    if (dom.btnPomoSwitchMode) {
      dom.btnPomoSwitchMode.addEventListener('click', () => {
        switchPomoMode();
        setPomoPopoverOpen(false);
      });
    }
    if (dom.btnPomoSave) {
      dom.btnPomoSave.addEventListener('click', async () => {
        await savePomoSettings(
          dom.pomoFocusInput ? dom.pomoFocusInput.value : 25,
          dom.pomoBreakInput ? dom.pomoBreakInput.value : 5
        );
        setPomoPopoverOpen(false);
      });
    }
    if (dom.pomoPopover) {
      dom.pomoPopover.addEventListener('click', async (e) => {
        const presetBtn = e.target.closest('button[data-pomo-preset]');
        if (!presetBtn) return;
        const [f, b] = String(presetBtn.dataset.pomoPreset || '25-5').split('-').map(Number);
        if (dom.pomoFocusInput) dom.pomoFocusInput.value = String(f);
        if (dom.pomoBreakInput) dom.pomoBreakInput.value = String(b);
        await savePomoSettings(f, b);
        setPomoPopoverOpen(false);
      });
    }

    // Flashcards & Pomodoro Study Hub Modal Events
    if (dom.btnFlashcardsOpen) {
      dom.btnFlashcardsOpen.addEventListener('click', () => toggleFlashcardsModal('cards'));
    }
    if (dom.btnCloseFlashcards) {
      dom.btnCloseFlashcards.addEventListener('click', closeFlashcardsModal);
    }
    if (dom.flashcardsModal) {
      dom.flashcardsModal.addEventListener('click', (e) => {
        if (e.target === dom.flashcardsModal) closeFlashcardsModal();
      });
    }
    if (dom.btnFcTabCards) {
      dom.btnFcTabCards.addEventListener('click', () => switchFlashcardsModalTab('cards'));
    }
    if (dom.btnFcTabPomo) {
      dom.btnFcTabPomo.addEventListener('click', () => switchFlashcardsModalTab('pomo'));
    }
    if (dom.fcCourseFilter) {
      dom.fcCourseFilter.addEventListener('change', () => {
        fcState.courseFilter = dom.fcCourseFilter.value || 'ALL';
        fcState.activeIndex = 0;
        fcState.flipped = false;
        renderFlashcardsPane();
      });
    }
    if (dom.btnFcModeDue) {
      dom.btnFcModeDue.addEventListener('click', () => {
        fcState.mode = 'due';
        fcState.activeIndex = 0;
        fcState.flipped = false;
        renderFlashcardsPane();
      });
    }
    if (dom.btnFcModeAll) {
      dom.btnFcModeAll.addEventListener('click', () => {
        fcState.mode = 'all';
        fcState.activeIndex = 0;
        fcState.flipped = false;
        renderFlashcardsPane();
      });
    }
    if (dom.btnFcToggleCreate && dom.fcCreateForm) {
      dom.btnFcToggleCreate.addEventListener('click', () => {
        const willOpen = dom.fcCreateForm.classList.contains('hidden');
        fcState.editingId = '';
        dom.fcCreateForm.classList.toggle('hidden', !willOpen);
        if (willOpen) {
          const defCourse = fcState.courseFilter !== 'ALL' ? fcState.courseFilter : (pomo.courseCode || 'GENERAL');
          if (dom.fcInputCourse) dom.fcInputCourse.value = defCourse;
          if (dom.fcInputCourseName) dom.fcInputCourseName.value = '';
          if (dom.fcInputFront) dom.fcInputFront.value = '';
          if (dom.fcInputBack) dom.fcInputBack.value = '';
          if (dom.fcInputFront) dom.fcInputFront.focus();
        }
      });
    }
    if (dom.btnFcCancelCard && dom.fcCreateForm) {
      dom.btnFcCancelCard.addEventListener('click', () => {
        fcState.editingId = '';
        dom.fcCreateForm.classList.add('hidden');
      });
    }
    if (dom.fcCreateForm) {
      dom.fcCreateForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const courseCode = (dom.fcInputCourse && dom.fcInputCourse.value.trim().toUpperCase()) || 'GENERAL';
        const courseName = (dom.fcInputCourseName && dom.fcInputCourseName.value.trim()) || courseCode;
        const front = (dom.fcInputFront && dom.fcInputFront.value.trim()) || '';
        const back = (dom.fcInputBack && dom.fcInputBack.value.trim()) || '';
        if (!front || !back) {
          showToast('Vui lòng nhập đầy đủ Mặt trước và Mặt sau cho thẻ Flashcard.', 'warning');
          return;
        }
        const res = await window.mybk.upsertFlashcard({
          id: fcState.editingId || undefined,
          courseCode,
          courseName,
          front,
          back,
          source: 'manual',
        });
        if (res && res.ok) {
          fcState.editingId = '';
          dom.fcCreateForm.classList.add('hidden');
          applyFlashcardsState(res);
          showToast(res.isNew ? `Đã thêm thẻ mới vào môn ${courseCode}!` : `Đã cập nhật thẻ ${courseCode}!`, 'success');
        } else {
          showToast((res && res.error) || 'Không thể lưu thẻ Flashcard.', 'error');
        }
      });
    }
    if (dom.fcReviewStage) {
      dom.fcReviewStage.addEventListener('click', async (e) => {
        const copyBtn = e.target.closest('.vscode-copy-btn');
        if (copyBtn) {
          e.stopPropagation();
          const block = copyBtn.closest('.vscode-block');
          if (block && navigator.clipboard) {
            try {
              await navigator.clipboard.writeText(decodeURIComponent(block.dataset.rawCode || ''));
              copyBtn.textContent = '✓ Đã copy';
              setTimeout(() => { copyBtn.textContent = '📋 Copy'; }, 1400);
            } catch {}
          }
          return;
        }

        const rateBtn = e.target.closest('button[data-sm2-q]');
        if (rateBtn) {
          await submitFlashcardReview(Number(rateBtn.dataset.sm2Q));
          return;
        }

        if (e.target.closest('#btn-fc-flip-reveal') || e.target.closest('#fc-flip-card')) {
          fcState.flipped = !fcState.flipped;
          renderFlashcardsPane();
          return;
        }

        if (e.target.closest('#btn-fc-prev')) {
          const deck = getFilteredFlashcards();
          if (deck.length > 0) {
            fcState.activeIndex = (fcState.activeIndex - 1 + deck.length) % deck.length;
            fcState.flipped = false;
            renderFlashcardsPane();
          }
          return;
        }

        if (e.target.closest('#btn-fc-next')) {
          const deck = getFilteredFlashcards();
          if (deck.length > 0) {
            fcState.activeIndex = (fcState.activeIndex + 1) % deck.length;
            fcState.flipped = false;
            renderFlashcardsPane();
          }
          return;
        }

        if (e.target.closest('#btn-fc-edit-current')) {
          const deck = getFilteredFlashcards();
          const card = deck[fcState.activeIndex];
          if (card && dom.fcCreateForm) {
            fcState.editingId = card.id;
            dom.fcCreateForm.classList.remove('hidden');
            if (dom.fcInputCourse) dom.fcInputCourse.value = card.courseCode;
            if (dom.fcInputCourseName) dom.fcInputCourseName.value = card.courseName || '';
            if (dom.fcInputFront) dom.fcInputFront.value = card.front;
            if (dom.fcInputBack) dom.fcInputBack.value = card.back;
            if (dom.fcInputFront) dom.fcInputFront.focus();
          }
          return;
        }

        if (e.target.closest('#btn-fc-delete-current')) {
          const deck = getFilteredFlashcards();
          const card = deck[fcState.activeIndex];
          if (!card) return;
          const res = await window.mybk.deleteFlashcard(card.id);
          if (res && res.ok) {
            fcState.flipped = false;
            applyFlashcardsState(res);
            showToast('Đã xóa thẻ Flashcard.', 'info');
          }
        }
      });
    }
    if (dom.fcManageList) {
      dom.fcManageList.addEventListener('click', (e) => {
        const row = e.target.closest('button[data-fc-jump]');
        if (!row) return;
        fcState.activeIndex = Number(row.dataset.fcJump) || 0;
        fcState.flipped = false;
        renderFlashcardsPane();
      });
    }

    // Keyboard review shortcuts inside Flashcards modal (Space flips, 1-4 rates SM-2, Esc closes)
    window.addEventListener('keydown', (e) => {
      if (!fcState.open || fcState.tab !== 'cards') return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeFlashcardsModal();
      } else if (e.key === ' ') {
        e.preventDefault();
        fcState.flipped = !fcState.flipped;
        renderFlashcardsPane();
      } else if (fcState.flipped && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        const qMap = { '1': 1, '2': 3, '3': 4, '4': 5 };
        submitFlashcardReview(qMap[e.key]);
      }
    });

    if (dom.btnDownloads) {
      dom.btnDownloads.addEventListener('click', async (e) => {
        e.stopPropagation();
        const isCurrentlyOpen = dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden');
        if (isCurrentlyOpen) {
          setDownloadsOpen(false);
          return;
        }
        const list = await window.mybk.getDownloads();
        renderDownloads(list);
        setDownloadsOpen(true);
      });
    }
    if (dom.btnCloseDownloads) {
      dom.btnCloseDownloads.addEventListener('click', () => setDownloadsOpen(false));
    }
    if (dom.btnClearDownloads) {
      dom.btnClearDownloads.addEventListener('click', async () => {
        const list = await window.mybk.clearDownloads();
        renderDownloads(list);
      });
    }

    if (dom.btnToolboxToggle) {
      dom.btnToolboxToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = dom.toolboxPopover && !dom.toolboxPopover.classList.contains('hidden');
        setToolboxOpen(!isOpen);
      });
    }
    if (dom.btnCloseToolbox) {
      dom.btnCloseToolbox.addEventListener('click', () => setToolboxOpen(false));
    }
    if (dom.toolboxLivePomo) {
      dom.toolboxLivePomo.addEventListener('click', (e) => {
        e.stopPropagation();
        setToolboxOpen(true);
      });
    }
    if (dom.btnToolboxPomoCfg) {
      dom.btnToolboxPomoCfg.addEventListener('click', (e) => {
        e.stopPropagation();
        setPomoPopoverOpen(true);
      });
    }
    if (dom.btnToolboxCalc) {
      dom.btnToolboxCalc.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleCalcPanel(true);
      });
    }

    // Close popovers when clicking outside
    document.addEventListener('pointerdown', (e) => {
      if (dom.toolboxPopover && !dom.toolboxPopover.classList.contains('hidden')) {
        if (
          !dom.toolboxPopover.contains(e.target) &&
          (!dom.btnToolboxToggle || !dom.btnToolboxToggle.contains(e.target)) &&
          (!dom.toolboxLivePomo || !dom.toolboxLivePomo.contains(e.target))
        ) {
          const liveMusic = document.getElementById('toolbox-live-music');
          if (!liveMusic || !liveMusic.contains(e.target)) {
            setToolboxOpen(false);
          }
        }
      }
      if (dom.downloadsPopover && !dom.downloadsPopover.classList.contains('hidden')) {
        if (!dom.downloadsPopover.contains(e.target) && (!dom.btnDownloads || !dom.btnDownloads.contains(e.target))) {
          setDownloadsOpen(false);
        }
      }
      if (dom.pomoPopover && !dom.pomoPopover.classList.contains('hidden')) {
        if (
          !dom.pomoPopover.contains(e.target) &&
          (!dom.btnPomo || !dom.btnPomo.contains(e.target)) &&
          (!dom.btnToolboxPomoCfg || !dom.btnToolboxPomoCfg.contains(e.target))
        ) {
          setPomoPopoverOpen(false);
        }
      }
    });

    if (dom.btnSplitToggle) {
      dom.btnSplitToggle.addEventListener('click', () => {
        setToolboxOpen(false);
        toggleSplit();
      });
    }
    if (dom.btnCloseSplit) {
      dom.btnCloseSplit.addEventListener('click', () => toggleSplit(false));
    }
    if (dom.splitTypeSelect) {
      dom.splitTypeSelect.addEventListener('change', async () => {
        if (split.type === 'notes') await flushPendingNoteSave();
        split.type = dom.splitTypeSelect.value === 'portal' ? 'portal' : 'notes';
        await applySplitLayout();
      });
    }
    if (dom.splitPortalSelect) {
      dom.splitPortalSelect.addEventListener('change', async () => {
        split.portalId = dom.splitPortalSelect.value;
        await applySplitLayout();
      });
    }
    if (dom.splitSubjectSelect) {
      dom.splitSubjectSelect.addEventListener('change', async () => {
        await flushPendingNoteSave();
        loadNoteForSubject(dom.splitSubjectSelect.value);
      });
    }
    if (dom.btnNoteToFlashcard) {
      dom.btnNoteToFlashcard.addEventListener('click', () => handleCreateFlashcardFromNotes());
    }
    if (dom.notesSnippetBar) {
      dom.notesSnippetBar.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-note-snippet]');
        if (!btn) return;
        insertNoteSnippet(btn.dataset.noteSnippet);
      });
    }
    if (dom.notesPreview) {
      dom.notesPreview.addEventListener('click', async (e) => {
        const copyBtn = e.target.closest('.vscode-copy-btn');
        if (!copyBtn) return;
        const block = copyBtn.closest('.vscode-block');
        if (!block || !navigator.clipboard) return;
        try {
          await navigator.clipboard.writeText(decodeURIComponent(block.dataset.rawCode || ''));
          copyBtn.textContent = '✓ Đã copy';
          setTimeout(() => { copyBtn.textContent = '📋 Copy'; }, 1500);
        } catch {
          showToast('Không thể sao chép code.', 'warning');
        }
      });
    }
    if (dom.btnNoteModeToggle) {
      dom.btnNoteModeToggle.addEventListener('click', () => {
        split.previewMode = !split.previewMode;
        if (dom.notesTextarea) dom.notesTextarea.classList.toggle('hidden', split.previewMode);
        if (dom.notesPreview) dom.notesPreview.classList.toggle('hidden', !split.previewMode);
        dom.btnNoteModeToggle.textContent = split.previewMode ? '✏️ Viết' : '👁️ Xem';
        if (split.previewMode) renderNotePreview();
      });
    }
    if (dom.notesTextarea) {
      dom.notesTextarea.addEventListener('input', () => {
        split.dirty = true;
        if (dom.notesSavedStatus) dom.notesSavedStatus.textContent = 'Đang lưu...';
        if (split.saveTimer) clearTimeout(split.saveTimer);
        split.saveTimer = setTimeout(() => {
          flushPendingNoteSave();
        }, 450);
      });
    }

    // Draggable Split Resizer (rAF-throttled)
    if (dom.splitResizer) {
      let dragging = false;
      let dragRaf = 0;
      let pendingRatio = split.ratio;

      dom.splitResizer.addEventListener('pointerdown', (e) => {
        dragging = true;
        dom.splitResizer.setPointerCapture(e.pointerId);
        dom.splitResizer.classList.add('dragging');
      });
      dom.splitResizer.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const host = document.getElementById('content-host');
        if (!host) return;
        const rect = host.getBoundingClientRect();
        const nextRatio = Math.min(0.7, Math.max(0.3, (e.clientX - rect.left) / Math.max(1, rect.width)));
        pendingRatio = Math.round(nextRatio * 100) / 100;
        if (!dragRaf) {
          dragRaf = requestAnimationFrame(() => {
            dragRaf = 0;
            split.ratio = pendingRatio;
            syncSplitCssVars();
          });
        }
      });
      const finishResize = async () => {
        if (!dragging) return;
        dragging = false;
        if (dragRaf) {
          cancelAnimationFrame(dragRaf);
          dragRaf = 0;
          split.ratio = pendingRatio;
        }
        dom.splitResizer.classList.remove('dragging');
        await applySplitLayout();
      };
      dom.splitResizer.addEventListener('pointerup', finishResize);
      dom.splitResizer.addEventListener('pointercancel', finishResize);
    }

    // Auto-Updater Controls
    if (dom.btnUpdatePill) {
      dom.btnUpdatePill.addEventListener('click', async () => {
        dom.btnUpdatePill.disabled = true;
        if (dom.updatePillText) dom.updatePillText.textContent = 'Đang tải...';
        const res = await window.mybk.downloadAndInstallUpdate();
        if (!res.ok) {
          dom.btnUpdatePill.disabled = false;
          if (dom.updatePillText) dom.updatePillText.textContent = 'Cập nhật';
          showToast(res.error || 'Không thể tải bản cập nhật.', 'error');
        }
      });
    }
    if (dom.btnCheckUpdates) {
      dom.btnCheckUpdates.addEventListener('click', async () => {
        dom.btnCheckUpdates.disabled = true;
        const res = await window.mybk.checkForUpdates();
        dom.btnCheckUpdates.disabled = false;
        if (!res.ok) {
          showToast(res.error || 'Không kiểm tra được cập nhật.', 'error');
        } else if (res.hasUpdate) {
          showToast(`Có bản mới v${res.latestVersion}! Bấm nút Cập nhật trên thanh tiêu đề.`, 'success');
        } else {
          showToast(`Bạn đang dùng bản mới nhất (v${res.currentVersion}).`, 'info');
        }
      });
    }

    // Calculator Controls
    if (dom.btnCloseCalc) {
      dom.btnCloseCalc.addEventListener('click', () => toggleCalcPanel(false));
    }
    const btnCalcSci = document.getElementById('btn-calc-tab-sci');
    const btnCalcProg = document.getElementById('btn-calc-tab-prog');
    const paneCalcSci = document.getElementById('calc-mode-sci');
    const paneCalcProg = document.getElementById('calc-mode-prog');
    const switchCalcMode = (mode) => {
      const isProg = mode === 'prog';
      if (paneCalcSci) paneCalcSci.classList.toggle('hidden', isProg);
      if (paneCalcProg) paneCalcProg.classList.toggle('hidden', !isProg);
      if (btnCalcSci) {
        btnCalcSci.classList.toggle('active', !isProg);
        btnCalcSci.setAttribute('aria-selected', String(!isProg));
      }
      if (btnCalcProg) {
        btnCalcProg.classList.toggle('active', isProg);
        btnCalcProg.setAttribute('aria-selected', String(isProg));
      }
    };
    if (btnCalcSci) btnCalcSci.addEventListener('click', () => switchCalcMode('sci'));
    if (btnCalcProg) btnCalcProg.addEventListener('click', () => switchCalcMode('prog'));

    const progBaseSelect = document.getElementById('prog-base-select');
    const progBaseInput = document.getElementById('prog-base-input');
    const updateBaseOutputs = () => {
      const hexEl = document.getElementById('prog-out-hex');
      const decEl = document.getElementById('prog-out-dec');
      const octEl = document.getElementById('prog-out-oct');
      const binEl = document.getElementById('prog-out-bin');
      if (!progBaseInput) return;
      const raw = progBaseInput.value.trim();
      if (!raw) {
        if (hexEl) hexEl.textContent = '0';
        if (decEl) decEl.textContent = '0';
        if (octEl) octEl.textContent = '0';
        if (binEl) binEl.textContent = '0';
        return;
      }
      try {
        const r = window.convertBaseInteger(raw, progBaseSelect ? Number(progBaseSelect.value) : 10);
        if (hexEl) hexEl.textContent = r.hex;
        if (decEl) decEl.textContent = r.dec;
        if (octEl) octEl.textContent = r.oct;
        if (binEl) binEl.textContent = r.bin;
      } catch (err) {
        if (decEl) decEl.textContent = err.message;
      }
    };
    if (progBaseInput) progBaseInput.addEventListener('input', updateBaseOutputs);
    if (progBaseSelect) progBaseSelect.addEventListener('change', updateBaseOutputs);

    const progBitA = document.getElementById('prog-bit-a');
    const progBitOp = document.getElementById('prog-bit-op');
    const progBitB = document.getElementById('prog-bit-b');
    const progBitRes = document.getElementById('prog-bit-res');
    const updateBitwise = () => {
      if (!progBitA || !progBitOp || !progBitRes) return;
      const a = progBitA.value.trim();
      const op = progBitOp.value;
      const b = progBitB ? progBitB.value.trim() : '0';
      if (progBitB) progBitB.disabled = op === 'NOT';
      if (!a || (op !== 'NOT' && !b)) {
        progBitRes.textContent = 'Kết quả: —';
        return;
      }
      try {
        const r = window.computeBitwiseOp(a, op, b, 10);
        progBitRes.textContent = `${r.dec} | ${r.hex} | 0b${r.bin}`;
      } catch (err) {
        progBitRes.textContent = `Lỗi: ${err.message}`;
      }
    };
    if (progBitA) progBitA.addEventListener('input', updateBitwise);
    if (progBitOp) progBitOp.addEventListener('change', updateBitwise);
    if (progBitB) progBitB.addEventListener('input', updateBitwise);

    const progF32Dec = document.getElementById('prog-f32-dec');
    const progF32Hex = document.getElementById('prog-f32-hex');
    const progF32Bits = document.getElementById('prog-f32-bits');
    const renderF32Bits = (r) => {
      if (!progF32Bits) return;
      const expStr = r.exponentUnbiased === null ? 'special' : `2^${r.exponentUnbiased}`;
      progF32Bits.textContent = `S:${r.sign} | E:${r.exponentBits} (${expStr}) | M:${r.mantissaBits}`;
    };
    if (progF32Dec) {
      progF32Dec.addEventListener('input', () => {
        const v = progF32Dec.value.trim();
        if (!v) return;
        try {
          const r = window.float32ToIeee754(v);
          if (progF32Hex) progF32Hex.value = r.hex;
          renderF32Bits(r);
        } catch (err) {
          if (progF32Bits) progF32Bits.textContent = `Lỗi: ${err.message}`;
        }
      });
    }
    if (progF32Hex) {
      progF32Hex.addEventListener('input', () => {
        const v = progF32Hex.value.trim();
        if (!v) return;
        try {
          const r = window.ieee754HexToFloat32(v);
          if (progF32Dec) progF32Dec.value = String(r.value);
          renderF32Bits(r);
        } catch (err) {
          if (progF32Bits) progF32Bits.textContent = `Lỗi: ${err.message}`;
        }
      });
    }
    if (dom.calcInput) {
      dom.calcInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runCalc();
        }
      });
    }
    if (dom.calcGrid) {
      dom.calcGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-calc]');
        if (!btn || !dom.calcInput) return;
        const val = btn.dataset.calc;
        if (val === 'C') {
          dom.calcInput.value = '';
          if (dom.calcResult) dom.calcResult.textContent = '';
        } else if (val === '=') {
          runCalc();
        } else if (val === 'BACK') {
          dom.calcInput.value = dom.calcInput.value.slice(0, -1);
        } else {
          dom.calcInput.value += val;
        }
        dom.calcInput.focus();
      });
    }

    // Main Process Event Subscriptions
    if (window.mybk && typeof window.mybk.onDownloadsUpdated === 'function') {
      window.mybk.onDownloadsUpdated((list) => renderDownloads(list));
    }
    if (window.mybk && typeof window.mybk.onFlashcardsUpdated === 'function') {
      window.mybk.onFlashcardsUpdated((payload) => applyFlashcardsState(payload));
    }
    if (window.mybk && typeof window.mybk.onPomodoroUpdated === 'function') {
      window.mybk.onPomodoroUpdated((stats) => {
        if (stats && typeof stats === 'object') {
          fcState.pomoStats = stats;
          if (fcState.open && fcState.tab === 'pomo') renderPomodoroStatsPane();
        }
      });
    }
    if (window.mybk && typeof window.mybk.onUpdateStatus === 'function') {
      window.mybk.onUpdateStatus((payload) => {
        if (!dom.btnUpdatePill || !payload) return;
        if (payload.state === 'available' && payload.info) {
          dom.btnUpdatePill.classList.remove('hidden');
          dom.btnUpdatePill.disabled = false;
          if (dom.updatePillText) dom.updatePillText.textContent = `Cập nhật v${payload.info.latestVersion}`;
        } else if (payload.state === 'downloading') {
          dom.btnUpdatePill.classList.remove('hidden');
          dom.btnUpdatePill.disabled = true;
          if (dom.updatePillText) dom.updatePillText.textContent = `Đang tải ${payload.percent || 0}%`;
        } else if (payload.state === 'ready') {
          if (dom.updatePillText) dom.updatePillText.textContent = 'Đang cài đặt...';
        } else if (payload.state === 'error') {
          dom.btnUpdatePill.disabled = false;
          if (dom.updatePillText) dom.updatePillText.textContent = 'Thử cập nhật lại';
        }
      });
    }
  }

  function init(settings) {
    if (settings && settings.splitRatio) {
      split.ratio = settings.splitRatio;
    }
    if (settings && settings.pomodoro) {
      pomo.focusSec = (settings.pomodoro.focusMin || 25) * 60;
      pomo.breakSec = (settings.pomodoro.breakMin || 5) * 60;
      pomo.remaining = pomo.focusSec;
    }
    bindEvents();
    renderPomo();
    refreshStudyHubData();
  }

  return {
    init,
    toggleCalcPanel,
    toggleSplit,
    togglePomo,
    resetPomo,
    savePomoSettings,
    closePopovers,
    openFlashcardsModal,
    closeFlashcardsModal,
    toggleFlashcardsModal,
    refreshStudyHubData,
    reloadNotes: async () => {
      if (split.active && split.type === 'notes') {
        split.notesMap = await window.mybk.getNotes();
        loadNoteForSubject(split.subjectId);
      }
    },
    openNotesForSubject: async (subjectCode, subjectName = '') => {
      const targetId = String(subjectCode || 'GENERAL').trim().toUpperCase() || 'GENERAL';
      if (split.active && split.type === 'notes') {
        await flushPendingNoteSave();
      }
      split.type = 'notes';
      split.subjectId = targetId;
      split.active = true;
      await populateSplitSelectors();
      if (dom.splitSubjectSelect && !Array.from(dom.splitSubjectSelect.options).some((o) => o.value === targetId)) {
        const opt = document.createElement('option');
        opt.value = targetId;
        opt.textContent = subjectName ? `${targetId} · ${subjectName}` : targetId;
        dom.splitSubjectSelect.appendChild(opt);
      }
      if (dom.splitSubjectSelect) dom.splitSubjectSelect.value = targetId;
      split.notesMap = await window.mybk.getNotes();
      loadNoteForSubject(targetId);
      await applySplitLayout();
      if (dom.notesTextarea && !split.previewMode) {
        dom.notesTextarea.focus();
      }
    },
    closeSplit: async () => {
      if (split.active) {
        await toggleSplit(false);
      }
    },
  };
};

