/**
 * Centralized Keybinding Engine for MyBK Desktop v6.0
 * - Canonical accelerator normalization (Ctrl / Alt / Shift + Key or F1-F11)
 * - Conflict detection against other commands & reserved OS/editing shortcuts
 * - Backward-compatible sanitizer with swap-safe two-pass loading
 */

const KEYBINDING_DEFINITIONS = Object.freeze([
  Object.freeze({ id: 'commandPalette', label: 'Mở Bảng lệnh nhanh', group: 'Điều hướng & Cửa sổ', defaultKey: 'Ctrl+K' }),
  Object.freeze({ id: 'portalLms', label: 'Mở cổng BK-LMS', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+1' }),
  Object.freeze({ id: 'portalStinfo', label: 'Mở cổng Thông tin Sinh viên (StInfo)', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+2' }),
  Object.freeze({ id: 'portalDkmh', label: 'Mở cổng Đăng ký Môn học (ĐKMH)', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+3' }),
  Object.freeze({ id: 'portalMybk', label: 'Mở trang chủ MyBK', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+4' }),
  Object.freeze({ id: 'portalBkpay', label: 'Mở cổng BKPay', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+5' }),
  Object.freeze({ id: 'modeExam', label: 'Mở Phòng Thi Thử AI', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+6' }),
  Object.freeze({ id: 'modePlanner', label: 'Mở Lộ trình & ĐKMH', group: 'Cổng MyBK & Không gian', defaultKey: 'Ctrl+7' }),
  Object.freeze({ id: 'toggleSplit', label: 'Bật / Tắt Chia đôi màn hình & Ghi chú', group: 'Học tập & Công cụ', defaultKey: 'Ctrl+\\' }),
  Object.freeze({ id: 'toggleSidebar', label: 'Ẩn / Hiện thanh bên', group: 'Điều hướng & Cửa sổ', defaultKey: 'Ctrl+B' }),
  Object.freeze({ id: 'reloadPortal', label: 'Tải lại cổng web hiện tại', group: 'Điều hướng & Cửa sổ', defaultKey: 'Ctrl+R' }),
  Object.freeze({ id: 'cycleTheme', label: 'Đổi nhanh Giao diện (Tối / Sáng / Gốc)', group: 'Điều hướng & Cửa sổ', defaultKey: 'Ctrl+Shift+T' }),
  Object.freeze({ id: 'toggleCopilot', label: 'Bật / Tắt Trợ lý AI Copilot', group: 'AI & Học tập', defaultKey: 'Alt+A' }),
  Object.freeze({ id: 'askSelection', label: 'Hỏi AI về đoạn văn bản bôi đen', group: 'AI & Học tập', defaultKey: 'Alt+Q' }),
  Object.freeze({ id: 'togglePomodoro', label: 'Bắt đầu / Tạm dừng Pomodoro', group: 'Học tập & Công cụ', defaultKey: 'Alt+T' }),
  Object.freeze({ id: 'toggleCalculator', label: 'Mở / Đóng Máy tính khoa học & Nháp', group: 'Học tập & Công cụ', defaultKey: 'Alt+C' }),
  Object.freeze({ id: 'openFlashcards', label: 'Mở Hộp Flashcards SM-2 & Thống kê Pomodoro', group: 'Học tập & Công cụ', defaultKey: 'Alt+S' }),
  Object.freeze({ id: 'examNextQuestion', label: 'Câu hỏi tiếp theo (Phòng thi)', group: 'Phòng Thi Thử AI', defaultKey: 'Alt+N' }),
  Object.freeze({ id: 'examPrevQuestion', label: 'Câu hỏi trước đó (Phòng thi)', group: 'Phòng Thi Thử AI', defaultKey: 'Alt+P' }),
  Object.freeze({ id: 'examFlagQuestion', label: 'Đánh dấu cờ câu hỏi (Phòng thi)', group: 'Phòng Thi Thử AI', defaultKey: 'Alt+F' }),
]);

const DEFAULT_KEYBINDINGS = Object.freeze(
  KEYBINDING_DEFINITIONS.reduce((acc, def) => {
    acc[def.id] = def.defaultKey;
    return acc;
  }, {})
);

const DEFINITIONS_BY_ID = Object.freeze(
  KEYBINDING_DEFINITIONS.reduce((acc, def) => {
    acc[def.id] = def;
    return acc;
  }, {})
);

const RESERVED_SYSTEM_SHORTCUTS = new Set([
  'Alt+F4',
  'Ctrl+W',
  'Ctrl+Q',
  'Ctrl+Alt+Delete',
  'F12',
  'Ctrl+Shift+I',
  'Ctrl+C',
  'Ctrl+V',
  'Ctrl+X',
  'Ctrl+A',
  'Ctrl+Z',
  'Ctrl+Y',
  'Ctrl+=',
  'Ctrl++',
  'Ctrl+-',
  'Ctrl+0',
  'Alt+ArrowLeft',
  'Alt+ArrowRight',
]);

const PURE_MODIFIER_KEYS = new Set([
  'control',
  'ctrl',
  'cmd',
  'command',
  'cmdorctrl',
  'meta',
  'alt',
  'option',
  'shift',
  'os',
  'super',
  'win',
  'dead',
  'unidentified',
  'capslock',
  'numlock',
  'scrolllock',
]);

function normalizeKeyName(rawKey) {
  if (rawKey === null || rawKey === undefined) return '';
  const str = String(rawKey);
  if (str === ' ') return 'Space';
  const trimmed = str.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (PURE_MODIFIER_KEYS.has(lower)) return '';

  const specialMap = {
    space: 'Space',
    spacebar: 'Space',
    esc: 'Escape',
    escape: 'Escape',
    up: 'ArrowUp',
    arrowup: 'ArrowUp',
    down: 'ArrowDown',
    arrowdown: 'ArrowDown',
    left: 'ArrowLeft',
    arrowleft: 'ArrowLeft',
    right: 'ArrowRight',
    arrowright: 'ArrowRight',
    del: 'Delete',
    delete: 'Delete',
    ins: 'Insert',
    insert: 'Insert',
    pgup: 'PageUp',
    pageup: 'PageUp',
    pgdn: 'PageDown',
    pagedown: 'PageDown',
    home: 'Home',
    end: 'End',
    plus: '+',
    backslash: '\\',
    enter: 'Enter',
    return: 'Enter',
    tab: 'Tab',
    backspace: 'Backspace',
  };
  if (Object.prototype.hasOwnProperty.call(specialMap, lower)) {
    return specialMap[lower];
  }
  const fnMatch = lower.match(/^f([1-9]|1[0-2])$/);
  if (fnMatch) {
    return `F${fnMatch[1]}`;
  }
  if (trimmed.length === 1) {
    return trimmed.toUpperCase();
  }
  return '';
}

function normalizeAccelerator(raw) {
  if (typeof raw !== 'string') return '';
  let str = raw.trim();
  if (!str) return '';

  // Handle trailing literal "+" such as "Ctrl++" or "Ctrl+Shift++"
  let trailingPlus = false;
  if (str === '+') {
    return '';
  }
  if (str.endsWith('++')) {
    trailingPlus = true;
    str = str.slice(0, -1); // leave trailing separator to remove below
  }

  const rawParts = str.split('+').map((p) => p.trim());
  const parts = trailingPlus ? [...rawParts.filter(Boolean), '+'] : rawParts.filter(Boolean);
  if (parts.length === 0) return '';

  let ctrl = false;
  let alt = false;
  let shift = false;
  let keyToken = '';

  for (const token of parts) {
    const lower = token.toLowerCase();
    if (lower === 'ctrl' || lower === 'control' || lower === 'cmd' || lower === 'command' || lower === 'cmdorctrl' || lower === 'meta') {
      ctrl = true;
      continue;
    }
    if (lower === 'alt' || lower === 'option') {
      alt = true;
      continue;
    }
    if (lower === 'shift') {
      shift = true;
      continue;
    }
    if (lower === 'win' || lower === 'super' || lower === 'os') {
      return '';
    }
    if (keyToken) {
      // Multiple non-modifier keys are invalid
      return '';
    }
    const normKey = normalizeKeyName(token);
    if (!normKey) return '';
    keyToken = normKey;
  }

  if (!keyToken) return '';
  const isFnKey = /^F([1-9]|1[0-2])$/.test(keyToken);
  if (!ctrl && !alt && !isFnKey) {
    return '';
  }
  // Block standalone F12 regardless of modifier normalization
  if (keyToken === 'F12' && !ctrl && !alt && !shift) {
    return 'F12';
  }
  // Reject Ctrl+Escape / Alt+Enter / standalone Enter/Escape/Tab/Backspace without modifier
  if (!ctrl && !alt && (keyToken === 'Escape' || keyToken === 'Enter' || keyToken === 'Tab' || keyToken === 'Backspace')) {
    return '';
  }

  const out = [];
  if (ctrl) out.push('Ctrl');
  if (alt) out.push('Alt');
  if (shift) out.push('Shift');
  out.push(keyToken);
  return out.join('+');
}

function inputToAccelerator(input) {
  if (!input || typeof input !== 'object') return '';
  const rawKey = input.key;
  const normKey = normalizeKeyName(rawKey);
  if (!normKey) return '';

  const ctrl = Boolean(input.control || input.meta || input.ctrlKey || input.metaKey);
  const alt = Boolean(input.alt || input.altKey);
  const shift = Boolean(input.shift || input.shiftKey);

  const parts = [];
  if (ctrl) parts.push('Ctrl');
  if (alt) parts.push('Alt');
  if (shift) parts.push('Shift');
  parts.push(normKey);
  return normalizeAccelerator(parts.join('+'));
}

function sanitizeKeybindings(rawMap) {
  const src = rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap) ? rawMap : {};
  const result = {};
  const used = new Set();

  // Pass 1: apply valid, non-reserved, non-duplicate custom overrides first (supports swapping keys)
  for (const def of KEYBINDING_DEFINITIONS) {
    if (!Object.prototype.hasOwnProperty.call(src, def.id)) continue;
    const rawVal = src[def.id];
    const norm = normalizeAccelerator(rawVal);
    if (!norm || norm === def.defaultKey) continue;
    if (RESERVED_SYSTEM_SHORTCUTS.has(norm)) continue;
    if (used.has(norm)) continue;
    result[def.id] = norm;
    used.add(norm);
  }

  // Pass 2: fill remaining actions with defaults if still available
  for (const def of KEYBINDING_DEFINITIONS) {
    if (Object.prototype.hasOwnProperty.call(result, def.id)) continue;
    if (!used.has(def.defaultKey) && !RESERVED_SYSTEM_SHORTCUTS.has(def.defaultKey)) {
      result[def.id] = def.defaultKey;
      used.add(def.defaultKey);
    } else {
      result[def.id] = '';
    }
  }

  return result;
}

function validateAndApplyKeybinding(currentMap, actionId, rawAccelerator) {
  if (!actionId || !Object.prototype.hasOwnProperty.call(DEFINITIONS_BY_ID, actionId)) {
    return { ok: false, error: 'Lệnh phím tắt không hợp lệ.' };
  }
  const norm = normalizeAccelerator(rawAccelerator);
  if (!norm) {
    return {
      ok: false,
      error: 'Tổ hợp phím không hợp lệ (cần kèm Ctrl, Alt hoặc phím F1–F11).',
    };
  }
  if (RESERVED_SYSTEM_SHORTCUTS.has(norm)) {
    return {
      ok: false,
      error: `Phím tắt "${norm}" là phím hệ thống / soạn thảo chuẩn, không thể ghi đè.`,
    };
  }

  const cleanCurrent = sanitizeKeybindings(currentMap);
  for (const def of KEYBINDING_DEFINITIONS) {
    if (def.id === actionId) continue;
    const existing = normalizeAccelerator(cleanCurrent[def.id]);
    if (existing && existing === norm) {
      return {
        ok: false,
        conflictActionId: def.id,
        error: `Trùng với lệnh "${def.label}" (${norm}).`,
      };
    }
  }

  return {
    ok: true,
    accelerator: norm,
    keybindings: {
      ...cleanCurrent,
      [actionId]: norm,
    },
  };
}

module.exports = {
  KEYBINDING_DEFINITIONS,
  DEFAULT_KEYBINDINGS,
  RESERVED_SYSTEM_SHORTCUTS,
  normalizeKeyName,
  normalizeAccelerator,
  inputToAccelerator,
  sanitizeKeybindings,
  validateAndApplyKeybinding,
};
