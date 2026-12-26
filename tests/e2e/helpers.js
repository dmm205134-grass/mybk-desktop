'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

/**
 * Load a project module strictly without catching errors.
 * Call inside each `test(...)` block so missing modules fail individual tests cleanly.
 */
function loadModule(relPath) {
  return require(path.resolve(ROOT_DIR, relPath));
}

/**
 * Read a project file as UTF-8 text.
 */
function readProjectFile(relPath) {
  return fs.readFileSync(path.resolve(ROOT_DIR, relPath), 'utf8');
}

/**
 * Create an isolated temporary directory and clean it up after the test finishes.
 */
function makeTempDir(t, prefix = 'mybk-e2e-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (t && typeof t.after === 'function') {
    t.after(() => {
      fs.rmSync(dir, { recursive: true, force: true });
    });
  }
  return dir;
}

/**
 * Mock Electron safeStorage (DPAPI) matching existing project conventions.
 */
function createMockSafeStorage(enabled = true) {
  if (!enabled) {
    return {
      isEncryptionAvailable: () => false,
      encryptString: () => {
        throw new Error('safeStorage encryption unavailable');
      },
      decryptString: () => {
        throw new Error('safeStorage decryption unavailable');
      },
    };
  }
  return {
    isEncryptionAvailable: () => true,
    encryptString: (plain) =>
      Buffer.from(`ENC::${Buffer.from(String(plain), 'utf8').toString('hex')}`, 'utf8'),
    decryptString: (buf) => {
      const str = Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf);
      if (!str.startsWith('ENC::')) {
        throw new Error('Invalid encrypted payload');
      }
      return Buffer.from(str.slice(5), 'hex').toString('utf8');
    },
  };
}

/**
 * Create a mock fetchImpl for Gemini REST API calls with optional leading HTTP errors
 * (e.g. [429, 503]) to verify model fallback behavior.
 */
function createGeminiMockFetch({ responses = [], failStatuses = [], defaultPayload = {} } = {}) {
  const calls = [];
  let idx = 0;

  const fetchImpl = async (url, opts = {}) => {
    const callIndex = idx++;
    calls.push({ url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body });

    if (callIndex < failStatuses.length) {
      const status = failStatuses[callIndex];
      return {
        ok: false,
        status,
        statusText: `HTTP ${status}`,
        text: async () => JSON.stringify({ error: { code: status, message: `Simulated ${status}` } }),
        json: async () => ({ error: { code: status, message: `Simulated ${status}` } }),
      };
    }

    const payloadIdx = callIndex - failStatuses.length;
    const item = payloadIdx < responses.length ? responses[payloadIdx] : defaultPayload;
    const textBody = typeof item === 'string' ? item : JSON.stringify(item);

    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () =>
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: textBody }] } }],
        }),
      json: async () => ({
        candidates: [{ content: { parts: [{ text: textBody }] } }],
      }),
    };
  };

  return { fetchImpl, calls };
}

/**
 * Normalize CAREER_TRACKS whether exported as an array of objects or a keyed map.
 */
function normalizeCareerTracks(tracks) {
  if (!tracks) return {};
  if (Array.isArray(tracks)) {
    const map = {};
    for (const item of tracks) {
      if (item && typeof item === 'object') {
        const key = item.id || item.key || item.code;
        if (key) map[key] = item;
      } else if (typeof item === 'string') {
        map[item] = { id: item };
      }
    }
    return map;
  }
  if (typeof tracks === 'object') {
    return tracks;
  }
  return {};
}

/**
 * Normalize SEMESTERS whether exported as string[] or object[].
 */
function normalizeSemesters(semesters) {
  if (!Array.isArray(semesters)) return [];
  return semesters.map((s) => (typeof s === 'string' ? s : s.id || s.code || s.key));
}

/**
 * Lightweight simulated DOM environment for running injected portal-sync scripts in vm.
 * Tracks every click/submit/dispatchEvent/fetch/XHR call so read-only safety is provable.
 */
function createMockDomSandbox({ url = 'https://mybk.hcmut.edu.vn/dkmh/home.action', rows = [], bodyText = '' } = {}) {
  const spies = {
    clickCalls: 0,
    submitCalls: 0,
    dispatchEventCalls: 0,
    fetchCalls: 0,
    xhrCalls: 0,
  };

  function camelToKebab(str) {
    return String(str).replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  }

  function kebabToCamel(str) {
    return String(str).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  }

  function makeElement(tagName, { text = '', id = '', className = '', attrs = {} } = {}) {
    const classSet = new Set(className ? className.split(/\s+/).filter(Boolean) : []);
    const children = [];
    const styleObj = {};
    const attributes = { ...attrs };

    const styleProxy = new Proxy(styleObj, {
      get(target, prop) {
        if (prop === 'setProperty') {
          return (name, value) => {
            target[String(name)] = String(value);
          };
        }
        if (prop === 'removeProperty') {
          return (name) => {
            const key = String(name);
            const old = target[key] || '';
            delete target[key];
            delete target[kebabToCamel(key)];
            return old;
          };
        }
        if (prop === 'getPropertyValue') {
          return (name) => target[String(name)] || target[kebabToCamel(String(name))] || '';
        }
        return target[prop];
      },
      set(target, prop, value) {
        if (value === '' || value === null || value === undefined) {
          delete target[prop];
        } else {
          target[prop] = String(value);
        }
        return true;
      },
    });

    const datasetProxy = new Proxy(
      {},
      {
        get(_target, prop) {
          if (typeof prop === 'symbol') return undefined;
          const attrName = `data-${camelToKebab(prop)}`;
          return Object.prototype.hasOwnProperty.call(attributes, attrName) ? attributes[attrName] : undefined;
        },
        set(_target, prop, value) {
          const attrName = `data-${camelToKebab(prop)}`;
          attributes[attrName] = String(value);
          return true;
        },
        deleteProperty(_target, prop) {
          const attrName = `data-${camelToKebab(prop)}`;
          delete attributes[attrName];
          return true;
        },
        has(_target, prop) {
          if (typeof prop === 'symbol') return false;
          return Object.prototype.hasOwnProperty.call(attributes, `data-${camelToKebab(prop)}`);
        },
        ownKeys() {
          return Object.keys(attributes)
            .filter((k) => k.startsWith('data-'))
            .map((k) => kebabToCamel(k.slice(5)));
        },
        getOwnPropertyDescriptor(_target, prop) {
          if (typeof prop === 'symbol') return undefined;
          const attrName = `data-${camelToKebab(prop)}`;
          if (!Object.prototype.hasOwnProperty.call(attributes, attrName)) return undefined;
          return { enumerable: true, configurable: true, value: attributes[attrName] };
        },
      }
    );

    const el = {
      tagName: tagName.toUpperCase(),
      nodeName: tagName.toUpperCase(),
      id,
      get className() {
        return Array.from(classSet).join(' ');
      },
      set className(val) {
        classSet.clear();
        String(val || '')
          .split(/\s+/)
          .filter(Boolean)
          .forEach((c) => classSet.add(c));
      },
      classList: {
        add: (...cls) => cls.forEach((c) => classSet.add(c)),
        remove: (...cls) => cls.forEach((c) => classSet.delete(c)),
        contains: (c) => classSet.has(c),
        toggle: (c) => (classSet.has(c) ? (classSet.delete(c), false) : (classSet.add(c), true)),
      },
      style: styleProxy,
      dataset: datasetProxy,
      children,
      childNodes: children,
      parentNode: null,
      parentElement: null,
      _text: text,
      get textContent() {
        if (children.length === 0) return this._text;
        return [this._text, ...children.map((c) => c.textContent)].filter(Boolean).join(' ');
      },
      set textContent(v) {
        this._text = String(v ?? '');
      },
      get innerText() {
        return this.textContent;
      },
      set innerText(v) {
        this._text = String(v ?? '');
      },
      get innerHTML() {
        return this._innerHTML || this.textContent;
      },
      set innerHTML(v) {
        this._innerHTML = String(v ?? '');
      },
      appendChild(child) {
        child.parentNode = el;
        child.parentElement = el;
        children.push(child);
        return child;
      },
      prepend(child) {
        child.parentNode = el;
        child.parentElement = el;
        children.unshift(child);
        return child;
      },
      insertBefore(child, ref) {
        child.parentNode = el;
        child.parentElement = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, child);
        else children.push(child);
        return child;
      },
      remove() {
        if (el.parentNode) {
          const i = el.parentNode.children.indexOf(el);
          if (i >= 0) el.parentNode.children.splice(i, 1);
          el.parentNode = null;
          el.parentElement = null;
        }
      },
      setAttribute(k, v) {
        attributes[k] = String(v);
        if (k === 'id') el.id = String(v);
        if (k === 'class') el.className = String(v);
      },
      getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(attributes, k) ? attributes[k] : null;
      },
      removeAttribute(k) {
        delete attributes[k];
      },
      hasAttribute(k) {
        return Object.prototype.hasOwnProperty.call(attributes, k);
      },
      click() {
        spies.clickCalls += 1;
      },
      submit() {
        spies.submitCalls += 1;
      },
      dispatchEvent() {
        spies.dispatchEventCalls += 1;
        return true;
      },
      addEventListener() {},
      removeEventListener() {},
      scrollIntoView() {},
      querySelectorAll(sel) {
        return matchAll(el, sel);
      },
      querySelector(sel) {
        return matchAll(el, sel)[0] || null;
      },
      matches(selectorList) {
        return String(selectorList)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .some((sel) => {
            const parts = sel.split(/\s+/).filter(Boolean);
            return matchesSingleSelector(el, parts[parts.length - 1]);
          });
      },
      closest(selectorList) {
        let cur = el;
        while (cur) {
          if (typeof cur.matches === 'function' && cur.matches(selectorList)) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      get cells() {
        return children.filter((c) => c.tagName === 'TD' || c.tagName === 'TH');
      },
      get rows() {
        return matchAll(el, 'tr');
      },
    };
    return el;
  }

  function matchesSingleSelector(el, selector) {
    const s = selector.trim();
    if (!s) return false;
    if (s === '*') return true;
    if (s.startsWith('#')) return el.id === s.slice(1);
    if (s.startsWith('.')) return el.classList.contains(s.slice(1));
    const attrMatch = s.match(/^([a-zA-Z0-9_-]*)\[([a-zA-Z0-9_-]+)(?:=["']?([^"'\]]+)["']?)?\]$/);
    if (attrMatch) {
      const [, tag, attr, val] = attrMatch;
      if (tag && el.tagName !== tag.toUpperCase()) return false;
      if (!el.hasAttribute(attr)) return false;
      return val === undefined ? true : el.getAttribute(attr) === val;
    }
    const tagClass = s.match(/^([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)$/);
    if (tagClass) {
      return el.tagName === tagClass[1].toUpperCase() && el.classList.contains(tagClass[2]);
    }
    return el.tagName === s.toUpperCase();
  }

  function matchAll(root, selectorList) {
    const selectors = String(selectorList)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const results = [];

    function walk(node) {
      for (const child of node.children) {
        for (const sel of selectors) {
          const parts = sel.split(/\s+/).filter(Boolean);
          const leaf = parts[parts.length - 1];
          if (matchesSingleSelector(child, leaf)) {
            if (!results.includes(child)) results.push(child);
            break;
          }
        }
        walk(child);
      }
    }
    walk(root);
    return results;
  }

  const head = makeElement('head');
  const body = makeElement('body', { text: bodyText });
  const table = makeElement('table', { id: 'dkmh-table', className: 'table' });
  const tbody = makeElement('tbody');
  table.appendChild(tbody);
  body.appendChild(table);

  const rowElements = [];
  for (const row of rows) {
    const tr = makeElement('tr');
    for (const cellText of row.cells || []) {
      const td = makeElement('td', { text: cellText });
      tr.appendChild(td);
    }
    const btnTd = makeElement('td');
    const regBtn = makeElement('button', { text: 'Đăng ký', className: 'btn-register' });
    btnTd.appendChild(regBtn);
    tr.appendChild(btnTd);
    tbody.appendChild(tr);
    rowElements.push(tr);
  }

  const form = makeElement('form', { id: 'dkmh-form' });
  body.appendChild(form);

  const root = makeElement('html');
  root.appendChild(head);
  root.appendChild(body);

  const document = {
    head,
    body,
    documentElement: root,
    title: 'MyBK HCMUT',
    location: { href: url },
    createElement: (tag) => makeElement(tag),
    getElementById: (id) => matchAll(root, `#${id}`)[0] || null,
    querySelectorAll: (sel) => matchAll(root, sel),
    querySelector: (sel) => matchAll(root, sel)[0] || null,
  };

  const sandbox = {
    document,
    window: {
      location: { href: url },
      document,
    },
    location: { href: url },
    console,
    fetch: () => {
      spies.fetchCalls += 1;
      throw new Error('Network fetch is forbidden in highlight script');
    },
    XMLHttpRequest: function MockXHR() {
      spies.xhrCalls += 1;
      throw new Error('XMLHttpRequest is forbidden in highlight script');
    },
    setTimeout,
    clearTimeout,
  };
  sandbox.window.window = sandbox.window;
  sandbox.globalThis = sandbox;

  const context = vm.createContext(sandbox);

  function runScript(code) {
    const script = new vm.Script(code);
    return script.runInContext(context);
  }

  return { sandbox, document, rowElements, spies, runScript };
}

/**
 * Reusable TKVM K2024 ĐKMH sections fixture for scheduling & cross-feature E2E tests.
 */
function makeDkmhSectionsFixture() {
  return [
    {
      courseCode: 'EE3201',
      courseName: 'Thiết kế Vi mạch số',
      credits: 3,
      group: 'L01',
      lecturer: 'TS. Nguyễn Văn A',
      campus: 'CS1',
      slots: [{ day: 2, startPeriod: 2, endPeriod: 4, room: 'B1-204', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
    {
      courseCode: 'EE3201',
      courseName: 'Thiết kế Vi mạch số',
      credits: 3,
      group: 'L02',
      lecturer: 'TS. Trần Văn B',
      campus: 'CS2',
      slots: [{ day: 2, startPeriod: 1, endPeriod: 3, room: 'H6-301', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
    {
      courseCode: 'EE3203',
      courseName: 'Thiết kế Vi mạch tương tự',
      credits: 3,
      group: 'L01',
      lecturer: 'PGS. Lê Thị C',
      campus: 'CS1',
      slots: [{ day: 2, startPeriod: 7, endPeriod: 9, room: 'B1-305', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
    {
      courseCode: 'EE3203',
      courseName: 'Thiết kế Vi mạch tương tự',
      credits: 3,
      group: 'L02',
      lecturer: 'TS. Phạm Văn D',
      campus: 'CS2',
      slots: [{ day: 7, startPeriod: 2, endPeriod: 4, room: 'H3-102', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
    {
      courseCode: 'EE3205',
      courseName: 'Kiến trúc máy tính',
      credits: 3,
      group: 'L01',
      lecturer: 'TS. Hoàng Văn E',
      campus: 'CS1',
      slots: [{ day: 4, startPeriod: 2, endPeriod: 4, room: 'B4-101', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
    {
      courseCode: 'EE3205',
      courseName: 'Kiến trúc máy tính',
      credits: 3,
      group: 'L02',
      lecturer: 'TS. Võ Văn F',
      campus: 'CS1',
      slots: [{ day: 2, startPeriod: 2, endPeriod: 4, room: 'B4-202', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
    {
      courseCode: 'EE3211',
      courseName: 'Đồ án 1 (TKVM)',
      credits: 2,
      group: 'L01',
      lecturer: 'TS. Nguyễn Văn A',
      campus: 'CS1',
      slots: [{ day: 4, startPeriod: 7, endPeriod: 9, room: 'B1-401', weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }],
    },
  ];
}

/**
 * Snapshot per-cell child counts on each table row before running a highlight script.
 */
function snapshotRowCellChildCounts(rowElements) {
  return (rowElements || []).map((row) => ({
    rowChildCount: row.children.length,
    cellChildCounts: row.cells.map((td) => td.children.length),
  }));
}

/**
 * Determine whether a simulated DOM table row was visually marked by a highlight script
 * (inline style, added class, data-* / dataset attribute, cell style/class/dataset, or added badge node).
 */
function isRowVisuallyMarked(row, baseline = null) {
  if (!row) return false;
  if (Boolean(row.className)) return true;
  if (Object.keys(row.style || {}).length > 0) return true;
  if (Object.keys(row.dataset || {}).length > 0) return true;

  if (baseline && row.children.length > baseline.rowChildCount) {
    return true;
  }

  const cells = row.cells || [];
  for (let i = 0; i < cells.length; i++) {
    const td = cells[i];
    if (Boolean(td.className)) return true;
    if (Object.keys(td.style || {}).length > 0) return true;
    if (Object.keys(td.dataset || {}).length > 0) return true;
    const baseCount = baseline && Array.isArray(baseline.cellChildCounts) ? baseline.cellChildCounts[i] ?? 0 : 0;
    if (td.children.length > baseCount) return true;
  }
  return false;
}

module.exports = {
  ROOT_DIR,
  loadModule,
  readProjectFile,
  makeTempDir,
  createMockSafeStorage,
  createGeminiMockFetch,
  normalizeCareerTracks,
  normalizeSemesters,
  createMockDomSandbox,
  snapshotRowCellChildCounts,
  isRowVisuallyMarked,
  makeDkmhSectionsFixture,
};
