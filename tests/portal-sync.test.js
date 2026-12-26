const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createAcademicStore } = require('../src/main/academic-store');
const {
  buildStInfoExtractScript,
  buildLmsExtractScript,
  buildDkmhExtractScript,
  buildPageTextExtractScript,
  buildDkmhHighlightScript,
  normalizeStInfoPayload,
  normalizeLmsPayload,
  normalizeDkmhPayload,
  parseManualDkmhText,
  parseManualTranscriptText,
  extractCourseCode,
  parseVietnameseDay,
  parsePeriods,
  parseWeeks,
  parseVietnameseDateTime,
  inferCampus,
} = require('../src/main/portal-sync');

// ---------------------------------------------------------------------------
// Zero-dependency Mock DOM for vm.runInNewContext script execution tests
// ---------------------------------------------------------------------------

function createMockDom({ url = 'https://mybk.hcmut.edu.vn/app/', title = 'MyBK Portal' } = {}) {
  const spyCounts = { click: 0, submit: 0, dispatchEvent: 0 };

  class MockClassList {
    constructor(el) {
      this.el = el;
    }
    _tokens() {
      return String(this.el.className || '')
        .split(/\s+/)
        .filter(Boolean);
    }
    add(...names) {
      const set = new Set(this._tokens());
      for (const n of names) {
        if (n) set.add(n);
      }
      this.el.className = Array.from(set).join(' ');
    }
    remove(...names) {
      const removeSet = new Set(names);
      this.el.className = this._tokens()
        .filter((t) => !removeSet.has(t))
        .join(' ');
    }
    contains(name) {
      return this._tokens().includes(name);
    }
  }

  class MockElement {
    constructor(tagName, attrs = {}, text = '') {
      this.tagName = String(tagName || 'div').toUpperCase();
      this.attributes = {};
      this.children = [];
      this.parentNode = null;
      this.id = '';
      this.className = '';
      this.href = '';
      this.checked = false;
      this.value = '';
      this.selected = false;
      this._ownText = text;
      this.classList = new MockClassList(this);

      for (const [k, v] of Object.entries(attrs || {})) {
        this.setAttribute(k, v);
      }
    }

    setAttribute(name, val) {
      const key = String(name).toLowerCase();
      const strVal = String(val);
      this.attributes[key] = strVal;
      if (key === 'id') this.id = strVal;
      else if (key === 'class') this.className = strVal;
      else if (key === 'href') this.href = strVal;
      else if (key === 'value') this.value = strVal;
    }

    getAttribute(name) {
      const key = String(name).toLowerCase();
      if (key === 'id') return this.id || null;
      if (key === 'class') return this.className || null;
      if (key === 'href') return this.href || this.attributes.href || null;
      return Object.prototype.hasOwnProperty.call(this.attributes, key) ? this.attributes[key] : null;
    }

    removeAttribute(name) {
      const key = String(name).toLowerCase();
      delete this.attributes[key];
      if (key === 'id') this.id = '';
      else if (key === 'class') this.className = '';
    }

    appendChild(child) {
      if (!child) return child;
      if (child.parentNode) {
        child.parentNode.removeChild(child);
      }
      child.parentNode = this;
      this.children.push(child);
      return child;
    }

    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }

    remove() {
      if (this.parentNode) {
        this.parentNode.removeChild(this);
      }
    }

    get nextElementSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.children.length
        ? this.parentNode.children[idx + 1]
        : null;
    }

    get textContent() {
      if (!this.children.length) return this._ownText;
      const childText = this.children.map((c) => c.textContent).join(' ');
      return this._ownText ? `${this._ownText} ${childText}` : childText;
    }

    set textContent(val) {
      this._ownText = String(val == null ? '' : val);
      this.children = [];
    }

    get innerText() {
      if (!this.children.length) return this._ownText;
      const sep = ['TR', 'DIV', 'P', 'LI', 'SECTION', 'TABLE', 'BODY'].includes(this.tagName) ? '\n' : ' ';
      const childText = this.children.map((c) => c.innerText).join(sep);
      return this._ownText ? `${this._ownText}${sep}${childText}` : childText;
    }

    click() {
      spyCounts.click += 1;
    }

    submit() {
      spyCounts.submit += 1;
    }

    dispatchEvent() {
      spyCounts.dispatchEvent += 1;
      return true;
    }

    querySelectorAll(selector) {
      return matchSelectorAll(this, selector);
    }

    querySelector(selector) {
      return matchSelectorAll(this, selector)[0] || null;
    }
  }

  function matchesSingleCompound(el, compound) {
    let rest = compound.trim();
    if (!rest) return false;

    // Extract attribute selectors: [attr], [attr="val"], [attr*="val"]
    const attrChecks = [];
    rest = rest.replace(/\[([^\]]+)\]/g, (_, inner) => {
      const m = inner.match(/^([a-zA-Z0-9_-]+)(?:(\*?=)["']?([^"'\]]*)["']?)?$/);
      if (m) {
        attrChecks.push({ name: m[1].toLowerCase(), op: m[2] || null, val: m[3] || '' });
      }
      return '';
    });

    // Extract #id
    let requiredId = null;
    rest = rest.replace(/#([a-zA-Z0-9_-]+)/g, (_, id) => {
      requiredId = id;
      return '';
    });

    // Extract .class
    const requiredClasses = [];
    rest = rest.replace(/\.([a-zA-Z0-9_-]+)/g, (_, cls) => {
      requiredClasses.push(cls);
      return '';
    });

    // Remaining is optional tag name
    const requiredTag = rest.trim().toUpperCase();
    if (requiredTag && requiredTag !== '*' && el.tagName !== requiredTag) {
      return false;
    }
    if (requiredId && el.id !== requiredId) {
      return false;
    }
    for (const cls of requiredClasses) {
      if (!el.classList.contains(cls)) return false;
    }
    for (const check of attrChecks) {
      const actual = el.getAttribute(check.name);
      if (actual == null) return false;
      if (check.op === '=' && actual !== check.val) return false;
      if (check.op === '*=' && !actual.includes(check.val)) return false;
    }
    return true;
  }

  function matchesDescendantChain(el, parts, root) {
    if (!matchesSingleCompound(el, parts[parts.length - 1])) return false;
    let cursor = el.parentNode;
    for (let i = parts.length - 2; i >= 0; i -= 1) {
      let found = false;
      while (cursor && cursor !== root.parentNode) {
        if (matchesSingleCompound(cursor, parts[i])) {
          found = true;
          cursor = cursor.parentNode;
          break;
        }
        cursor = cursor.parentNode;
      }
      if (!found) return false;
    }
    return true;
  }

  function collectDescendants(root, out = []) {
    for (const child of root.children) {
      out.push(child);
      collectDescendants(child, out);
    }
    return out;
  }

  function matchSelectorAll(root, selector) {
    const groups = String(selector || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const allNodes = collectDescendants(root);
    const matched = [];
    const seen = new Set();

    for (const node of allNodes) {
      for (const group of groups) {
        const parts = group.split(/\s+/).filter(Boolean);
        if (parts.length && matchesDescendantChain(node, parts, root)) {
          if (!seen.has(node)) {
            seen.add(node);
            matched.push(node);
          }
          break;
        }
      }
    }
    return matched;
  }

  const documentElement = new MockElement('html');
  const head = new MockElement('head');
  const body = new MockElement('body');
  documentElement.appendChild(head);
  documentElement.appendChild(body);

  const document = {
    title,
    head,
    body,
    documentElement,
    createElement: (tag) => new MockElement(tag),
    querySelectorAll: (sel) => matchSelectorAll(documentElement, sel),
    querySelector: (sel) => matchSelectorAll(documentElement, sel)[0] || null,
    getElementById: (id) => {
      const all = collectDescendants(documentElement);
      return all.find((n) => n.id === id) || null;
    },
  };

  function el(tag, attrs = {}, childrenOrText = []) {
    const node = new MockElement(tag, attrs, typeof childrenOrText === 'string' ? childrenOrText : '');
    if (Array.isArray(childrenOrText)) {
      for (const ch of childrenOrText) {
        if (typeof ch === 'string') {
          node._ownText = node._ownText ? `${node._ownText} ${ch}` : ch;
        } else if (ch) {
          node.appendChild(ch);
        }
      }
    }
    return node;
  }

  function runScript(script) {
    const context = vm.createContext({
      document,
      location: { href: url },
      console,
    });
    const rawResult = vm.runInContext(script, context);
    return JSON.parse(JSON.stringify(rawResult));
  }

  return { document, body, head, el, runScript, spyCounts };
}

// ---------------------------------------------------------------------------
// 1. Script Syntax Validity (new vm.Script)
// ---------------------------------------------------------------------------

test('all 5 pure script builders compile cleanly with new vm.Script (including hostile inputs)', () => {
  const scripts = [
    buildStInfoExtractScript(),
    buildLmsExtractScript(),
    buildDkmhExtractScript(),
    buildPageTextExtractScript(12000),
    buildPageTextExtractScript(-5),
    buildDkmhHighlightScript([]),
    buildDkmhHighlightScript(null),
    buildDkmhHighlightScript([
      {
        code: 'EE3201',
        group: 'L01',
        rank: 1,
        label: `Gợi ý "đẹp" '1'\n<img src=x onerror=alert(1)>`,
        reason: `Không trùng lịch \\ '; alert("xss"); //`,
      },
      {
        courseCode: 'EE2003',
        groupId: 'L02',
      },
    ]),
  ];

  for (const script of scripts) {
    assert.equal(typeof script, 'string');
    assert.ok(script.length > 50);
    assert.doesNotThrow(() => new vm.Script(script));
  }
});

// ---------------------------------------------------------------------------
// 2. StInfo Script Execution + normalizeStInfoPayload
// ---------------------------------------------------------------------------

test('StInfo extractor + normalizeStInfoPayload extracts profile, transcript (retakes & Đ), timetable, and exams', () => {
  const dom = createMockDom({
    url: 'https://mybk.hcmut.edu.vn/app/he-thong-quan-ly/ket-qua-hoc-tap',
    title: 'Thông tin sinh viên - MyBK',
  });
  const { el, body } = dom;

  // Profile <dl>
  body.appendChild(
    el('dl', { class: 'student-profile' }, [
      el('dt', {}, 'MSSV'),
      el('dd', {}, '2410123'),
      el('dt', {}, 'Họ và tên'),
      el('dd', {}, 'Nguyễn Văn Bách Khoa'),
      el('dt', {}, 'Ngành'),
      el('dd', {}, 'Thiết kế vi mạch'),
      el('dt', {}, 'Khóa'),
      el('dd', {}, 'K2024'),
      el('dt', {}, 'Lớp'),
      el('dd', {}, 'DD24TKVM'),
      el('dt', {}, 'ĐTB tích lũy hệ 10'),
      el('dd', {}, '8,45'),
      el('dt', {}, 'ĐTB tích lũy hệ 4'),
      el('dd', {}, '3.65'),
      el('dt', {}, 'Số tín chỉ tích lũy'),
      el('dd', {}, '64'),
    ])
  );

  // Transcript table with semester banner, Đ pass-exempt, failed course, and retake
  body.appendChild(
    el('table', { id: 'transcript' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', {}, 'Mã MH'),
          el('th', {}, 'Tên MH'),
          el('th', {}, 'Tín chỉ'),
          el('th', {}, 'Điểm TK'),
          el('th', {}, 'Điểm chữ'),
        ]),
      ]),
      el('tbody', {}, [
        el('tr', {}, [el('td', { colspan: '5' }, 'Học kỳ 1 (2024-2025)')]),
        el('tr', {}, [
          el('td', {}, 'MT1003'),
          el('td', {}, 'Giải tích 1'),
          el('td', {}, '4'),
          el('td', {}, '8.5'),
          el('td', {}, 'A'),
        ]),
        el('tr', {}, [
          el('td', {}, 'MI1003'),
          el('td', {}, 'Giáo dục Quốc phòng'),
          el('td', {}, '0'),
          el('td', {}, ''),
          el('td', {}, 'Đ'),
        ]),
        el('tr', {}, [
          el('td', {}, 'EE2001'),
          el('td', {}, 'Mạch điện 1'),
          el('td', {}, '3'),
          el('td', {}, '3.2'),
          el('td', {}, 'F'),
        ]),
        el('tr', {}, [
          el('td', {}, 'PH1003'),
          el('td', {}, 'Vật lý 1'),
          el('td', {}, '4'),
          el('td', {}, '2.5'),
          el('td', {}, 'F'),
        ]),
        el('tr', {}, [el('td', { colspan: '5' }, 'HK242')]),
        el('tr', {}, [
          el('td', {}, 'EE2001'),
          el('td', {}, 'Mạch điện 1'),
          el('td', {}, '3'),
          el('td', {}, '7.8'),
          el('td', {}, 'B'),
        ]),
      ]),
    ])
  );

  // Timetable table
  body.appendChild(
    el('table', { id: 'tkb' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', {}, 'Mã MH'),
          el('th', {}, 'Tên MH'),
          el('th', {}, 'Nhóm'),
          el('th', {}, 'Thứ'),
          el('th', {}, 'Tiết'),
          el('th', {}, 'Phòng'),
          el('th', {}, 'Tuần'),
          el('th', {}, 'Giảng viên'),
        ]),
      ]),
      el('tbody', {}, [
        el('tr', {}, [
          el('td', {}, 'EE3201'),
          el('td', {}, 'Thiết kế vi mạch số'),
          el('td', {}, 'L01'),
          el('td', {}, 'Thứ 2'),
          el('td', {}, '123---'),
          el('td', {}, 'H6-302'),
          el('td', {}, '1-15'),
          el('td', {}, 'TS. Trần Văn A'),
        ]),
        el('tr', {}, [
          el('td', {}, 'EE2005'),
          el('td', {}, 'Tín hiệu và Hệ thống'),
          el('td', {}, 'L02'),
          el('td', {}, 'Thứ 4'),
          el('td', {}, '------789---'),
          el('td', {}, 'B4-201'),
          el('td', {}, '1-15'),
          el('td', {}, 'PGS. Lê Thị B'),
        ]),
      ]),
    ])
  );

  // Exam table
  body.appendChild(
    el('table', { id: 'exams' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', {}, 'Mã MH'),
          el('th', {}, 'Tên MH'),
          el('th', {}, 'Loại thi'),
          el('th', {}, 'Ngày thi'),
          el('th', {}, 'Giờ thi'),
          el('th', {}, 'Phòng thi'),
          el('th', {}, 'STT'),
        ]),
      ]),
      el('tbody', {}, [
        el('tr', {}, [
          el('td', {}, 'EE3201'),
          el('td', {}, 'Thiết kế vi mạch số'),
          el('td', {}, 'Giữa kỳ'),
          el('td', {}, '15/12/2026'),
          el('td', {}, '07:30'),
          el('td', {}, 'H6-302'),
          el('td', {}, '12'),
        ]),
      ]),
    ])
  );

  const raw = dom.runScript(buildStInfoExtractScript());
  assert.equal(raw.ok, true);
  assert.equal(raw.portal, 'stinfo');
  assert.equal(raw.rawTranscriptRows.length, 5);
  assert.equal(raw.rawTimetableRows.length, 2);
  assert.equal(raw.rawExamRows.length, 1);

  const normalized = normalizeStInfoPayload(raw);
  assert.equal(normalized.source, 'stinfo');
  assert.equal(normalized.profile.studentId, '2410123');
  assert.equal(normalized.profile.fullName, 'Nguyễn Văn Bách Khoa');
  assert.equal(normalized.profile.major, 'Thiết kế vi mạch');
  assert.equal(normalized.profile.cohort, 'K2024');
  assert.equal(normalized.profile.className, 'DD24TKVM');
  assert.equal(normalized.profile.gpa10, 8.45);
  assert.equal(normalized.profile.gpa4, 3.65);
  assert.equal(normalized.profile.completedCredits, 64);

  // Deduplicated retake EE2001 -> 4 unique courses
  assert.equal(normalized.courses.length, 4);
  const byCode = Object.fromEntries(normalized.courses.map((c) => [c.code, c]));
  assert.equal(byCode.MT1003.grade4, 4.0);
  assert.equal(byCode.MT1003.status, 'completed');
  assert.equal(byCode.MT1003.semesterTaken, 'HK241');

  assert.equal(byCode.MI1003.credits, 0);
  assert.equal(byCode.MI1003.letter, 'Đ');
  assert.equal(byCode.MI1003.grade4, null);
  assert.equal(byCode.MI1003.status, 'completed');

  // EE2001 retake should pick completed 7.8 B (HK242) over failed 3.2 F (HK241)
  assert.equal(byCode.EE2001.status, 'completed');
  assert.equal(byCode.EE2001.grade10, 7.8);
  assert.equal(byCode.EE2001.grade4, 3.0);
  assert.equal(byCode.EE2001.semesterTaken, 'HK242');

  assert.equal(byCode.PH1003.status, 'failed');
  assert.equal(byCode.PH1003.grade4, 0.0);

  // Timetable assertions
  assert.equal(normalized.timetable.length, 2);
  assert.equal(normalized.timetable[0].code, 'EE3201');
  assert.equal(normalized.timetable[0].day, 2);
  assert.equal(normalized.timetable[0].startPeriod, 1);
  assert.equal(normalized.timetable[0].endPeriod, 3);
  assert.equal(normalized.timetable[0].campus, 'CS2');

  assert.equal(normalized.timetable[1].code, 'EE2005');
  assert.equal(normalized.timetable[1].day, 4);
  assert.equal(normalized.timetable[1].startPeriod, 7);
  assert.equal(normalized.timetable[1].endPeriod, 9);
  assert.equal(normalized.timetable[1].campus, 'CS1');

  // Exam assertions
  assert.equal(normalized.exams.length, 1);
  assert.equal(normalized.exams[0].code, 'EE3201');
  assert.equal(normalized.exams[0].examType, 'Giữa kỳ');
  assert.equal(normalized.exams[0].campus, 'CS2');
  assert.equal(normalized.exams[0].startAt, '2026-12-15T00:30:00.000Z'); // 07:30 +07:00

  // Graceful null handling
  const emptyNorm = normalizeStInfoPayload(null);
  assert.deepEqual(emptyNorm.courses, []);
  assert.deepEqual(emptyNorm.timetable, []);
  assert.deepEqual(emptyNorm.exams, []);
});

// ---------------------------------------------------------------------------
// 3. LMS Script Execution + normalizeLmsPayload
// ---------------------------------------------------------------------------

test('LMS extractor + normalizeLmsPayload extracts courses, deadlines, weekly sections, and announcements', () => {
  const dom = createMockDom({
    url: 'https://lms.hcmut.edu.vn/course/view.php?id=1042',
    title: 'EE3201 - Thiết kế vi mạch số (HK252)',
  });
  const { el, body } = dom;

  // Course card
  body.appendChild(
    el('div', { class: 'dashboard-card', 'data-course-id': '1042' }, [
      el('a', { href: 'https://lms.hcmut.edu.vn/course/view.php?id=1042', class: 'aalink' }, 'EE3201 - Thiết kế vi mạch số'),
      el('span', { class: 'shortname' }, 'EE3201_HK252'),
      el('div', { class: 'progress-bar', 'aria-valuenow': '65' }, '65%'),
    ])
  );

  // Deadlines (timeline + calendar + duplicate)
  body.appendChild(
    el('div', { class: 'block_timeline' }, [
      el('div', { 'data-region': 'event-list-item', 'data-event-component': 'mod_assign' }, [
        el('a', { href: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=501', class: 'event-name' }, 'Nộp Lab 2 Verilog'),
        el('div', { class: 'course-name' }, 'EE3201 - Thiết kế vi mạch số'),
        el('time', { datetime: '2026-10-15T23:59:00+07:00' }, 'Thứ 5, 15/10/2026, 23:59'),
      ]),
      // Duplicate of same deadline
      el('div', { 'data-region': 'event-list-item', 'data-event-component': 'mod_assign' }, [
        el('a', { href: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=501', class: 'event-name' }, 'Nộp Lab 2 Verilog'),
        el('div', { class: 'course-name' }, 'EE3201 - Thiết kế vi mạch số'),
        el('time', { datetime: '2026-10-15T23:59:00+07:00' }, 'Thứ 5, 15/10/2026, 23:59'),
      ]),
      // Earlier deadline with English Moodle date
      el('div', { 'data-region': 'event-list-item', 'data-event-component': 'mod_quiz' }, [
        el('a', { href: 'https://lms.hcmut.edu.vn/mod/quiz/view.php?id=502', class: 'event-name' }, 'Quiz 1 CMOS Inverter'),
        el('div', { class: 'course-name' }, 'EE3201 - Thiết kế vi mạch số'),
        el('span', { class: 'event-date' }, 'Thursday, 8 October 2026, 11:59 PM'),
      ]),
    ])
  );

  // Weekly course sections
  body.appendChild(
    el('li', { class: 'section main' }, [
      el('h3', { class: 'sectionname' }, 'Tuần 1: Giới thiệu CMOS & Verilog'),
      el('div', { class: 'summary' }, 'Tổng quan luồng thiết kế RTL-to-GDSII'),
      el('div', { class: 'activity' }, [
        el('a', { href: 'https://lms.hcmut.edu.vn/mod/resource/view.php?id=701' }, 'Slide Tuần 1.pdf'),
      ]),
      el('div', { class: 'activity' }, [
        el('a', { href: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=702' }, 'Bài tập Tuần 1'),
      ]),
    ])
  );

  // Announcement / Forum post
  body.appendChild(
    el('div', { class: 'forumpost' }, [
      el('h3', { class: 'subject' }, 'Thông báo lịch thi giữa kỳ EE3201'),
      el('div', { class: 'author' }, 'TS. Trần Văn A'),
      el('time', { datetime: '2026-10-01T08:00:00+07:00' }, '01/10/2026 08:00'),
      el('div', { class: 'post-content-container' }, 'Thi giữa kỳ vào sáng Thứ 3 tuần 9 tại H6-302.'),
      el('a', { href: 'https://lms.hcmut.edu.vn/mod/forum/discuss.php?d=88' }, 'Xem chi tiết'),
    ])
  );

  const raw = dom.runScript(buildLmsExtractScript());
  assert.equal(raw.ok, true);
  assert.equal(raw.portal, 'lms');
  assert.equal(raw.rawCourses.length, 1);
  assert.equal(raw.rawDeadlines.length, 3);
  assert.equal(raw.rawSections.length, 1);
  assert.equal(raw.rawAnnouncements.length, 1);

  const normalized = normalizeLmsPayload(raw);
  assert.equal(normalized.source, 'lms');
  assert.equal(normalized.lmsCourses.length, 1);
  assert.equal(normalized.lmsCourses[0].code, 'EE3201');
  assert.equal(normalized.lmsCourses[0].progress, 65);
  assert.equal(normalized.lmsCourses[0].sections.length, 1);
  assert.equal(normalized.lmsCourses[0].sections[0].items.length, 2);
  assert.equal(normalized.lmsCourses[0].sections[0].items[0].type, 'file');
  assert.equal(normalized.lmsCourses[0].sections[0].items[1].type, 'assign');

  // Deadlines deduplicated (3 -> 2) and sorted chronologically (Oct 8 before Oct 15)
  assert.equal(normalized.deadlines.length, 2);
  assert.equal(normalized.deadlines[0].title, 'Quiz 1 CMOS Inverter');
  assert.equal(normalized.deadlines[0].courseCode, 'EE3201');
  assert.equal(normalized.deadlines[0].dueAt, '2026-10-08T16:59:00.000Z');
  assert.equal(normalized.deadlines[1].title, 'Nộp Lab 2 Verilog');
  assert.equal(normalized.deadlines[1].dueAt, '2026-10-15T16:59:00.000Z');

  // Announcements preserved
  assert.equal(normalized.announcements.length, 1);
  assert.equal(normalized.announcements[0].courseCode, 'EE3201');
  assert.equal(normalized.announcements[0].title, 'Thông báo lịch thi giữa kỳ EE3201');
  assert.equal(normalized.announcements[0].publishedAt, '2026-10-01T01:00:00.000Z');
});

// ---------------------------------------------------------------------------
// 4. ĐKMH Script Execution + normalizeDkmhPayload
// ---------------------------------------------------------------------------

test('ĐKMH extractor + normalizeDkmhPayload extracts windows, sections, and merges multi-slot groups', () => {
  const dom = createMockDom({
    url: 'https://mybk.hcmut.edu.vn/dkmh/home.action',
    title: 'Đăng ký môn học - HCMUT',
  });
  const { el, body } = dom;

  body.appendChild(
    el('div', { class: 'alert' }, 'Đợt ĐKMH HK252 (Đang mở): 10/12/2026 08:00 - 15/12/2026 17:00')
  );

  body.appendChild(
    el('table', { id: 'dkmh-table' }, [
      el('thead', {}, [
        el('tr', {}, [
          el('th', {}, 'Mã MH'),
          el('th', {}, 'Tên MH'),
          el('th', {}, 'TC'),
          el('th', {}, 'Nhóm'),
          el('th', {}, 'Thứ'),
          el('th', {}, 'Tiết'),
          el('th', {}, 'Phòng'),
          el('th', {}, 'Giảng viên'),
          el('th', {}, 'Sĩ số'),
          el('th', {}, 'Tuần'),
        ]),
      ]),
      el('tbody', {}, [
        // Slot 1 for EE3201 L01
        el('tr', {}, [
          el('td', {}, 'EE3201'),
          el('td', {}, 'Thiết kế vi mạch số'),
          el('td', {}, '3'),
          el('td', {}, 'L01'),
          el('td', {}, 'Thứ 2'),
          el('td', {}, '123---'),
          el('td', {}, 'H6-302'),
          el('td', {}, 'TS. Trần Văn A'),
          el('td', {}, '45/60'),
          el('td', {}, '1-15'),
        ]),
        // Slot 2 for EE3201 L01 (Lab)
        el('tr', {}, [
          el('td', {}, 'EE3201'),
          el('td', {}, 'Thiết kế vi mạch số'),
          el('td', {}, '3'),
          el('td', {}, 'L01'),
          el('td', {}, 'Thứ 5'),
          el('td', {}, '--456-'),
          el('td', {}, 'H6-305'),
          el('td', {}, 'TS. Trần Văn A'),
          el('td', {}, '45/60'),
          el('td', {}, '2-14'),
        ]),
        // Group L02
        el('tr', {}, [
          el('td', {}, 'EE3201'),
          el('td', {}, 'Thiết kế vi mạch số'),
          el('td', {}, '3'),
          el('td', {}, 'L02'),
          el('td', {}, 'Thứ 3'),
          el('td', {}, '------789---'),
          el('td', {}, 'B4-102'),
          el('td', {}, 'ThS. Nguyễn Văn C'),
          el('td', {}, '58/60'),
          el('td', {}, '1-15'),
        ]),
      ]),
    ])
  );

  const raw = dom.runScript(buildDkmhExtractScript());
  assert.equal(raw.ok, true);
  assert.equal(raw.portal, 'dkmh');
  assert.equal(raw.rawWindows.length, 1);
  assert.equal(raw.rawSections.length, 3);

  const normalized = normalizeDkmhPayload(raw);
  assert.equal(normalized.source, 'dkmh');
  assert.equal(normalized.dkmhWindows.length, 1);
  assert.equal(normalized.dkmhWindows[0].status, 'open');
  assert.equal(normalized.dkmhWindows[0].semester, 'HK252');
  assert.equal(normalized.dkmhWindows[0].startAt, '2026-12-10T01:00:00.000Z');
  assert.equal(normalized.dkmhWindows[0].endAt, '2026-12-15T10:00:00.000Z');

  // Merged into 2 sections: L01 (2 slots) and L02 (1 slot)
  assert.equal(normalized.dkmhSections.length, 2);
  const l01 = normalized.dkmhSections.find((s) => s.group === 'L01');
  const l02 = normalized.dkmhSections.find((s) => s.group === 'L02');
  assert.ok(l01 && l02);
  assert.equal(l01.code, 'EE3201');
  assert.equal(l01.credits, 3);
  assert.equal(l01.enrolled, 45);
  assert.equal(l01.capacity, 60);
  assert.equal(l01.remaining, 15);
  assert.equal(l01.campus, 'CS2');
  assert.equal(l01.slots.length, 2);
  assert.deepEqual(l01.slots[0].periods, [1, 2, 3]);
  assert.equal(l01.slots[0].day, 2);
  assert.deepEqual(l01.slots[1].periods, [4, 5, 6]);
  assert.equal(l01.slots[1].day, 5);

  assert.equal(l02.campus, 'CS1');
  assert.equal(l02.remaining, 2);
  assert.deepEqual(l02.slots[0].periods, [7, 8, 9]);

  // Also accepts courseCode/groupId aliases
  const aliasNorm = normalizeDkmhPayload({
    dkmhSections: [
      { courseCode: 'EE2003', groupId: 'L03', day: 'T6', periods: '10-12', room: 'H1-201', enrolled: 10, capacity: 40 },
    ],
  });
  assert.equal(aliasNorm.dkmhSections.length, 1);
  assert.equal(aliasNorm.dkmhSections[0].code, 'EE2003');
  assert.equal(aliasNorm.dkmhSections[0].group, 'L03');
  assert.equal(aliasNorm.dkmhSections[0].remaining, 30);
  assert.equal(aliasNorm.dkmhSections[0].slots[0].startPeriod, 10);
  assert.equal(aliasNorm.dkmhSections[0].slots[0].endPeriod, 12);
});

// ---------------------------------------------------------------------------
// 5. Page Text Extractor (buildPageTextExtractScript)
// ---------------------------------------------------------------------------

test('buildPageTextExtractScript extracts tablesText, pageUrl, title, and truncates cleanly', () => {
  const dom = createMockDom({
    url: 'https://mybk.hcmut.edu.vn/app/some-new-page',
    title: 'Trang mới MyBK',
  });
  const { el, body } = dom;

  body.appendChild(
    el('table', {}, [
      el('tr', {}, [el('th', {}, 'Mã MH'), el('th', {}, 'Điểm')]),
      el('tr', {}, [el('td', {}, 'EE3201'), el('td', {}, '9.0')]),
    ])
  );
  body.appendChild(el('p', {}, 'A'.repeat(1200)));

  const res = dom.runScript(buildPageTextExtractScript(600));
  assert.equal(res.ok, true);
  assert.equal(res.pageUrl, 'https://mybk.hcmut.edu.vn/app/some-new-page');
  assert.equal(res.title, 'Trang mới MyBK');
  assert.ok(res.tablesText.includes('EE3201\t9.0'));
  assert.equal(res.truncated, true);
  assert.equal(res.text.length, 600);
  assert.equal(res.charCount, 600);
});

// ---------------------------------------------------------------------------
// 6. ĐKMH Highlight Script — Functionality, Idempotency & STRICT SAFETY
// ---------------------------------------------------------------------------

test('buildDkmhHighlightScript is strictly read-only (static + dynamic safety) and idempotent', () => {
  const recItems = [
    { code: 'EE3201', group: 'L01', rank: 1, label: 'Phương án #1', reason: 'Né tiết sớm' },
    { courseCode: 'EE2005', groupId: 'L02', rank: 2 },
  ];

  const script = buildDkmhHighlightScript(recItems);

  // STATIC SAFETY INVARIANT: must NEVER contain .click(, .submit(, or dispatchEvent(
  assert.equal(script.includes('.click('), false, 'Highlight script must never call .click(');
  assert.equal(script.includes('.submit('), false, 'Highlight script must never call .submit(');
  assert.equal(script.includes('dispatchEvent('), false, 'Highlight script must never call dispatchEvent(');

  const dom = createMockDom({
    url: 'https://mybk.hcmut.edu.vn/dkmh/home.action',
    title: 'ĐKMH',
  });
  const { el, body, document, spyCounts } = dom;

  const cb1 = el('input', { type: 'checkbox' });
  const cb2 = el('input', { type: 'checkbox' });
  const btnSubmit = el('button', { type: 'submit' }, 'Đăng ký');

  const row1 = el('tr', { id: 'row-ee3201-l01' }, [
    el('td', {}, [cb1]),
    el('td', {}, 'EE3201'),
    el('td', {}, 'L01'),
    el('td', {}, 'Thứ 2 123--- H6-302'),
  ]);
  const row2 = el('tr', { id: 'row-ee3201-l02' }, [
    el('td', {}, [cb2]),
    el('td', {}, 'EE3201'),
    el('td', {}, 'L02'),
    el('td', {}, 'Thứ 3 456--- B4-102'),
  ]);
  const row3 = el('tr', { id: 'row-ee2005-l02' }, [
    el('td', {}, 'EE2005'),
    el('td', {}, 'L02'),
    el('td', {}, 'Thứ 4 789--- H6-201'),
  ]);

  body.appendChild(
    el('form', { id: 'dkmh-form' }, [
      el('table', {}, [row1, row2, row3]),
      btnSubmit,
    ])
  );

  // First run: highlights row1 (EE3201 L01) and row3 (EE2005 L02), NOT row2 (EE3201 L02)
  const r1 = dom.runScript(script);
  assert.equal(r1.ok, true);
  assert.equal(r1.cleared, false);
  assert.equal(r1.matchedCount, 2);
  assert.deepEqual(r1.matchedCodes.sort(), ['EE2005', 'EE3201']);

  assert.equal(row1.classList.contains('mybk-dkmh-rec-row'), true);
  assert.equal(row1.getAttribute('data-mybk-rec'), 'EE3201');
  assert.equal(row2.classList.contains('mybk-dkmh-rec-row'), false);
  assert.equal(row3.classList.contains('mybk-dkmh-rec-row'), true);
  assert.equal(document.querySelectorAll('.mybk-dkmh-badge').length, 2);
  assert.ok(document.getElementById('mybk-dkmh-legend'));

  // DYNAMIC SAFETY INVARIANT: zero clicks/submits/dispatchEvents, checkboxes untouched
  assert.equal(spyCounts.click, 0);
  assert.equal(spyCounts.submit, 0);
  assert.equal(spyCounts.dispatchEvent, 0);
  assert.equal(cb1.checked, false);
  assert.equal(cb2.checked, false);

  // Second run with updated recommendations (idempotency: no duplicate badges, old highlight removed)
  const r2 = dom.runScript(buildDkmhHighlightScript([{ code: 'EE3201', group: 'L02', rank: 1 }]));
  assert.equal(r2.ok, true);
  assert.equal(r2.matchedCount, 1);
  assert.equal(row1.classList.contains('mybk-dkmh-rec-row'), false);
  assert.equal(row1.getAttribute('data-mybk-rec'), null);
  assert.equal(row2.classList.contains('mybk-dkmh-rec-row'), true);
  assert.equal(row3.classList.contains('mybk-dkmh-rec-row'), false);
  assert.equal(document.querySelectorAll('.mybk-dkmh-badge').length, 1);

  // Third run with empty array clears everything
  const r3 = dom.runScript(buildDkmhHighlightScript([]));
  assert.equal(r3.ok, true);
  assert.equal(r3.cleared, true);
  assert.equal(r3.matchedCount, 0);
  assert.equal(document.querySelectorAll('.mybk-dkmh-badge').length, 0);
  assert.equal(document.querySelectorAll('.mybk-dkmh-rec-row').length, 0);
  assert.equal(document.getElementById('mybk-dkmh-legend'), null);

  // Final safety check
  assert.equal(spyCounts.click, 0);
  assert.equal(spyCounts.submit, 0);
  assert.equal(spyCounts.dispatchEvent, 0);
  assert.equal(cb1.checked, false);
  assert.equal(cb2.checked, false);
});

// ---------------------------------------------------------------------------
// 7. Vietnamese / HCMUT Parsing Helpers & Manual Paste Parsers
// ---------------------------------------------------------------------------

test('Vietnamese/HCMUT helpers parse course codes, days, period masks, weeks, dates, and campuses', () => {
  assert.equal(extractCourseCode('ee3201 - Thiết kế vi mạch số'), 'EE3201');
  assert.equal(extractCourseCode('MI1003 Đ'), 'MI1003');
  assert.equal(extractCourseCode('no code here'), '');

  // Days
  assert.equal(parseVietnameseDay('Thứ 2'), 2);
  assert.equal(parseVietnameseDay('Thứ 7'), 7);
  assert.equal(parseVietnameseDay('T4'), 4);
  assert.equal(parseVietnameseDay('Thứ Năm'), 5);
  assert.equal(parseVietnameseDay('CN'), 8);
  assert.equal(parseVietnameseDay('Chủ nhật'), 8);
  assert.equal(parseVietnameseDay('Monday'), 2);
  assert.equal(parseVietnameseDay('invalid'), null);

  // Periods (including HCMUT fixed-width masks)
  assert.deepEqual(parsePeriods('Tiết 1-3'), { startPeriod: 1, endPeriod: 3, periods: [1, 2, 3] });
  assert.deepEqual(parsePeriods('123---'), { startPeriod: 1, endPeriod: 3, periods: [1, 2, 3] });
  assert.deepEqual(parsePeriods('--456-'), { startPeriod: 4, endPeriod: 6, periods: [4, 5, 6] });
  assert.deepEqual(parsePeriods('------789---'), { startPeriod: 7, endPeriod: 9, periods: [7, 8, 9] });
  assert.deepEqual(parsePeriods('---------012'), { startPeriod: 10, endPeriod: 12, periods: [10, 11, 12] });
  assert.deepEqual(parsePeriods('10-12'), { startPeriod: 10, endPeriod: 12, periods: [10, 11, 12] });
  assert.deepEqual(parsePeriods('5'), { startPeriod: 5, endPeriod: 5, periods: [5] });
  assert.equal(parsePeriods(''), null);

  // Weeks
  assert.deepEqual(parseWeeks('1-3, 6-7'), [1, 2, 3, 6, 7]);
  assert.deepEqual(parseWeeks('35,36,37'), [35, 36, 37]);
  assert.deepEqual(parseWeeks('123--67---'), [1, 2, 3, 6, 7]);

  // Dates (all Vietnam +07:00 deterministic)
  assert.equal(parseVietnameseDateTime('15/10/2026 23:59'), '2026-10-15T16:59:00.000Z');
  assert.equal(parseVietnameseDateTime('2026-10-15T23:59:00+07:00'), '2026-10-15T16:59:00.000Z');
  assert.equal(parseVietnameseDateTime('Thứ Năm, 15 Tháng 10 2026, 11:59 PM'), '2026-10-15T16:59:00.000Z');
  assert.equal(parseVietnameseDateTime('Thursday, 15 October 2026, 11:59 PM'), '2026-10-15T16:59:00.000Z');
  assert.equal(parseVietnameseDateTime(1760547540), new Date(1760547540 * 1000).toISOString());
  assert.equal(parseVietnameseDateTime('31/02/2026 10:00'), null);

  // Campuses
  assert.equal(inferCampus('H6-302'), 'CS2');
  assert.equal(inferCampus('H1-101'), 'CS2');
  assert.equal(inferCampus('Làng ĐH Dĩ An'), 'CS2');
  assert.equal(inferCampus('B4-201'), 'CS1');
  assert.equal(inferCampus('A4-301'), 'CS1');
  assert.equal(inferCampus('Cơ sở Lý Thường Kiệt'), 'CS1');
  assert.equal(inferCampus('Online'), '');
});

test('parseManualDkmhText parses TSV, pipe-delimited, compact lines, windows, and reports warnings', () => {
  const input = [
    'Đợt ĐKMH HK252: 10/12/2026 08:00 - 15/12/2026 17:00',
    'Mã MH\tTên MH\tTC\tNhóm\tThứ\tTiết\tPhòng\tSĩ số',
    'EE3201\tThiết kế vi mạch số\t3\tL01\tThứ 2\t123---\tH6-302\t45/60',
    'EE3201 | Thiết kế vi mạch số | 3 | L01 | Thứ 5 | --456- | H6-305 | 45/60',
    'EE2005 L02 T4 7-9 B4-201 30/50',
    'Dòng rác không có mã môn nào cả',
  ].join('\n');

  const res = parseManualDkmhText(input);
  assert.equal(res.source, 'manual');
  assert.equal(res.dkmhWindows.length, 1);
  assert.equal(res.dkmhWindows[0].semester, 'HK252');
  assert.equal(res.dkmhSections.length, 2);

  const ee3201 = res.dkmhSections.find((s) => s.code === 'EE3201');
  assert.ok(ee3201);
  assert.equal(ee3201.group, 'L01');
  assert.equal(ee3201.slots.length, 2);
  assert.equal(ee3201.remaining, 15);
  assert.equal(ee3201.campus, 'CS2');

  const ee2005 = res.dkmhSections.find((s) => s.code === 'EE2005');
  assert.ok(ee2005);
  assert.equal(ee2005.group, 'L02');
  assert.equal(ee2005.slots[0].day, 4);
  assert.deepEqual(ee2005.slots[0].periods, [7, 8, 9]);
  assert.equal(ee2005.campus, 'CS1');

  assert.equal(res.warnings.length, 1);
  assert.ok(res.warnings[0].includes('Dòng 6'));

  // Empty input
  const empty = parseManualDkmhText('');
  assert.deepEqual(empty.dkmhSections, []);
  assert.deepEqual(empty.warnings, []);
});

test('parseManualTranscriptText parses TSV, CSV/pipe, shorthand, semester headers, and deduplicates retakes', () => {
  const input = [
    'Học kỳ 1 (2024-2025)',
    'MT1003\tGiải tích 1\t4\t8.5\tA',
    'EE1009 B+',
    'MI1003 Đ',
    'EE2001 3.5 F',
    'HK242',
    'EE2001 | Mạch điện 1 | 3 | 8.2 | B+',
    'SP1031, Triết học Mác - Lênin, 3, 7.5',
    'dòng không hợp lệ hoàn toàn',
  ].join('\n');

  const res = parseManualTranscriptText(input);
  assert.equal(res.source, 'manual');
  assert.equal(res.courses.length, 5);
  assert.equal(res.warnings.length, 1);

  const byCode = Object.fromEntries(res.courses.map((c) => [c.code, c]));
  assert.equal(byCode.MT1003.grade10, 8.5);
  assert.equal(byCode.MT1003.grade4, 4.0);
  assert.equal(byCode.MT1003.semesterTaken, 'HK241');

  assert.equal(byCode.EE1009.letter, 'B+');
  assert.equal(byCode.EE1009.grade4, 3.5);
  assert.equal(byCode.EE1009.status, 'completed');

  assert.equal(byCode.MI1003.letter, 'Đ');
  assert.equal(byCode.MI1003.grade4, null);
  assert.equal(byCode.MI1003.status, 'completed');

  // EE2001 retake: HK242 8.2 B+ beats HK241 3.5 F
  assert.equal(byCode.EE2001.status, 'completed');
  assert.equal(byCode.EE2001.grade10, 8.2);
  assert.equal(byCode.EE2001.grade4, 3.5);
  assert.equal(byCode.EE2001.semesterTaken, 'HK242');

  assert.equal(byCode.SP1031.grade10, 7.5);
  assert.equal(byCode.SP1031.grade4, 3.0);
  assert.equal(byCode.SP1031.semesterTaken, 'HK242');

  // Empty/null input
  const empty = parseManualTranscriptText(null);
  assert.deepEqual(empty.courses, []);
  assert.deepEqual(empty.warnings, []);
});

// ---------------------------------------------------------------------------
// 8. Group A Contract Test — Integration with academic-store.js#mergeSyncedData
// ---------------------------------------------------------------------------

test('normalized outputs from stinfo, lms, dkmh, and manual parsers merge cleanly into academic-store.js without drops', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mybk-m2-contract-'));
  try {
    const store = createAcademicStore(tmpDir);

    const stinfoPayload = normalizeStInfoPayload({
      profile: { studentId: '2410123', fullName: 'Nguyễn Văn Bách Khoa', currentSemester: 'HK252' },
      rawTranscriptRows: [
        { code: 'MT1003', name: 'Giải tích 1', credits: 4, grade10: 8.5, letter: 'A', semesterTaken: 'HK241' },
      ],
      rawTimetableRows: [
        { code: 'EE3201', name: 'Thiết kế vi mạch số', group: 'L01', day: 'Thứ 2', periods: '123---', room: 'H6-302', semester: 'HK252' },
      ],
      rawExamRows: [
        { code: 'EE3201', name: 'Thiết kế vi mạch số', examType: 'Giữa kỳ', date: '15/12/2026', time: '07:30', room: 'H6-302' },
      ],
    });

    const lmsPayload = normalizeLmsPayload({
      rawCourses: [
        { id: '1042', code: 'EE3201', name: 'EE3201 - Thiết kế vi mạch số', shortName: 'EE3201_HK252', url: 'https://lms.hcmut.edu.vn/course/view.php?id=1042' },
      ],
      rawDeadlines: [
        { courseCode: 'EE3201', title: 'Nộp Lab 2', dueText: '15/10/2026 23:59', url: 'https://lms.hcmut.edu.vn/mod/assign/view.php?id=501' },
      ],
    });

    const dkmhPayload = normalizeDkmhPayload({
      rawWindows: [
        { title: 'Đợt ĐKMH HK252', semester: 'HK252', startText: '10/12/2026 08:00', endText: '15/12/2026 17:00', status: 'open' },
      ],
      rawSections: [
        { code: 'EE3201', name: 'Thiết kế vi mạch số', credits: 3, group: 'L01', day: 'Thứ 2', periods: '123---', room: 'H6-302', enrolled: 40, capacity: 60 },
      ],
    });

    const manualDkmh = parseManualDkmhText('EE2005 | Tín hiệu và Hệ thống | 3 | L02 | Thứ 4 | 7-9 | B4-201 | 20/50');
    const manualTranscript = parseManualTranscriptText('PH1003 Vật lý 1 4 8.0 B+ HK241');

    // Verify dual schema fields directly on normalized objects
    assert.equal(stinfoPayload.timetable[0].code, 'EE3201');
    assert.equal(stinfoPayload.timetable[0].courseCode, 'EE3201');
    assert.equal(stinfoPayload.exams[0].code, 'EE3201');
    assert.equal(stinfoPayload.exams[0].courseCode, 'EE3201');
    assert.equal(stinfoPayload.exams[0].time, '07:30');
    assert.equal(stinfoPayload.exams[0].startTime, '07:30');
    assert.equal(lmsPayload.lmsCourses[0].code, 'EE3201');
    assert.equal(lmsPayload.lmsCourses[0].courseCode, 'EE3201');
    assert.equal(lmsPayload.lmsCourses[0].lmsId, '1042');
    assert.equal(dkmhPayload.dkmhSections[0].code, 'EE3201');
    assert.equal(dkmhPayload.dkmhSections[0].courseCode, 'EE3201');
    assert.equal(manualDkmh.dkmhSections[0].courseCode, 'EE2005');

    store.mergeSyncedData('stinfo', stinfoPayload);
    store.mergeSyncedData('lms', lmsPayload);
    store.mergeSyncedData('dkmh', dkmhPayload);
    store.mergeSyncedData('manual', manualDkmh);
    const finalState = store.mergeSyncedData('manual', manualTranscript);

    assert.equal(finalState.courses.MT1003.status, 'completed');
    assert.equal(finalState.courses.PH1003.status, 'completed');
    assert.equal(finalState.timetable.length, 1);
    assert.equal(finalState.timetable[0].courseCode, 'EE3201');
    assert.equal(finalState.exams.length, 1);
    assert.equal(finalState.exams[0].courseCode, 'EE3201');
    assert.equal(finalState.exams[0].startTime, '07:30');
    assert.equal(finalState.lmsCourses.length, 1);
    assert.equal(finalState.lmsCourses[0].courseCode, 'EE3201');
    assert.equal(finalState.lmsCourses[0].lmsId, '1042');
    assert.equal(finalState.deadlines.length, 1);
    assert.equal(finalState.deadlines[0].courseCode, 'EE3201');
    assert.equal(finalState.dkmhWindows.length, 1);
    assert.equal(finalState.dkmhSections.length, 2);
    assert.deepEqual(
      finalState.dkmhSections.map((s) => s.courseCode).sort(),
      ['EE2005', 'EE3201']
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 9. Group B Regressions — buildDkmhHighlightScript Precision & Edge Cases
// ---------------------------------------------------------------------------

test('buildDkmhHighlightScript prevents EE32010 bleed, escapes {}/quantifiers, handles nested tables, and enforces hyphenated group boundaries', () => {
  // 1. escapeRe handles { and } without SyntaxError and matches literally
  const domQuant = createMockDom({ url: 'https://mybk.hcmut.edu.vn/dkmh/home.action' });
  const rLiteral = domQuant.el('tr', {}, [domQuant.el('td', {}, 'EE3201'), domQuant.el('td', {}, 'L01{2}')]);
  const rQuantTarget = domQuant.el('tr', {}, [domQuant.el('td', {}, 'EE3201'), domQuant.el('td', {}, 'L011')]);
  domQuant.body.appendChild(domQuant.el('table', {}, [rLiteral, rQuantTarget]));

  const resInvalidQuant = domQuant.runScript(buildDkmhHighlightScript([{ code: 'EE3201', group: 'L01{1,0}' }]));
  assert.equal(resInvalidQuant.ok, true);
  assert.equal(resInvalidQuant.matchedCount, 0);

  const resLiteralQuant = domQuant.runScript(buildDkmhHighlightScript([{ code: 'EE3201', group: 'L01{2}' }]));
  assert.equal(resLiteralQuant.ok, true);
  assert.equal(resLiteralQuant.matchedCount, 1);
  assert.equal(rLiteral.getAttribute('data-mybk-rec'), 'EE3201');
  assert.equal(rQuantTarget.getAttribute('data-mybk-rec'), null);

  // 2. EE32010 does NOT inherit activeCourseCode from preceding EE3201, and L01 does NOT match L01-1 / L010 / L011
  const domPrec = createMockDom({ url: 'https://mybk.hcmut.edu.vn/dkmh/home.action' });
  const { el } = domPrec;
  const rExact = el('tr', {}, [el('td', {}, 'EE3201'), el('td', {}, 'L01'), el('td', {}, 'Thứ 2')]);
  const rDash = el('tr', {}, [el('td', {}, 'EE3201'), el('td', {}, 'L01-1'), el('td', {}, 'Thứ 3')]);
  const rL010 = el('tr', {}, [el('td', {}, 'EE3201'), el('td', {}, 'L010'), el('td', {}, 'Thứ 4')]);
  const r5Digit = el('tr', {}, [el('td', {}, 'EE32010'), el('td', {}, 'L01'), el('td', {}, 'Thứ 5')]);
  const rOrphanAfter5Digit = el('tr', {}, [el('td', {}, 'L01'), el('td', {}, 'Thứ 6')]);
  domPrec.body.appendChild(el('table', {}, [rExact, rDash, rL010, r5Digit, rOrphanAfter5Digit]));

  const resPrec = domPrec.runScript(buildDkmhHighlightScript([{ code: 'EE3201', group: 'L01' }]));
  assert.equal(resPrec.ok, true);
  assert.equal(resPrec.matchedCount, 1);
  assert.equal(rExact.getAttribute('data-mybk-rec'), 'EE3201');
  assert.equal(rDash.getAttribute('data-mybk-rec'), null);
  assert.equal(rL010.getAttribute('data-mybk-rec'), null);
  assert.equal(r5Digit.getAttribute('data-mybk-rec'), null);
  assert.equal(rOrphanAfter5Digit.getAttribute('data-mybk-rec'), null);

  // 3. Nested tables: outer wrapper row skipped, inner row gets exactly 1 badge
  const domNested = createMockDom({ url: 'https://mybk.hcmut.edu.vn/dkmh/home.action' });
  const innerRow = domNested.el('tr', {}, [
    domNested.el('td', {}, 'EE3201'),
    domNested.el('td', {}, 'L01'),
  ]);
  const innerTable = domNested.el('table', { id: 'inner' }, [innerRow]);
  const outerRow = domNested.el('tr', { id: 'outer-row' }, [domNested.el('td', {}, [innerTable])]);
  const outerTable = domNested.el('table', { id: 'outer' }, [outerRow]);
  domNested.body.appendChild(outerTable);

  const resNested = domNested.runScript(buildDkmhHighlightScript([{ code: 'EE3201', group: 'L01' }]));
  assert.equal(resNested.ok, true);
  assert.equal(resNested.matchedCount, 1);
  assert.equal(outerRow.getAttribute('data-mybk-rec'), null);
  assert.equal(innerRow.getAttribute('data-mybk-rec'), 'EE3201');
  assert.equal(innerRow.querySelectorAll('.mybk-dkmh-badge').length, 1);
  assert.equal(domNested.document.querySelectorAll('.mybk-dkmh-badge').length, 1);
});

// ---------------------------------------------------------------------------
// 10. Group C Regressions — Parsers & Normalizers Vietnamese/HCMUT Edge Cases
// ---------------------------------------------------------------------------

test('Group C regressions: room codes, Vietnamese day false positives, comma decimals, numbered course names, letter-only retakes, ISO date rollover, single-period 16', () => {
  // C1: parsePeriods rejects room codes and out-of-range ranges
  assert.equal(parsePeriods('H6-302'), null);
  assert.equal(parsePeriods('B1-101'), null);
  assert.equal(parsePeriods('B1-204'), null);
  assert.equal(parsePeriods('A4-101'), null);
  assert.equal(parsePeriods('C5-202'), null);
  assert.equal(parsePeriods('17-19'), null);
  assert.deepEqual(parsePeriods('Tiết 1-3 (CS2)'), { startPeriod: 1, endPeriod: 3, periods: [1, 2, 3] });
  assert.deepEqual(parsePeriods('T7-9'), { startPeriod: 7, endPeriod: 9, periods: [7, 8, 9] });
  assert.deepEqual(parsePeriods('Tiết 16'), { startPeriod: 16, endPeriod: 16, periods: [16] });

  // C2: parseVietnameseDay rejects T7-9, Thư, Thủ Đức, Kỹ thuật CN
  assert.equal(parseVietnameseDay('T7-9'), null);
  assert.equal(parseVietnameseDay('T2-4'), null);
  assert.equal(parseVietnameseDay('Nguyễn Minh Thư'), null);
  assert.equal(parseVietnameseDay('Thủ Đức'), null);
  assert.equal(parseVietnameseDay('Kỹ thuật CN'), null);
  assert.equal(parseVietnameseDay('Thu'), 5);
  assert.equal(parseVietnameseDay('Thursday'), 5);
  assert.equal(parseVietnameseDay('CN'), 8);
  assert.equal(parseVietnameseDay('Thứ CN'), 8);
  assert.equal(parseVietnameseDay('T7'), 7);

  // C1 + C2 + C6: parseManualDkmhText with room-before-period, Thư lecturer, T7-9, and single period 16
  const dkmhRoomFirst = parseManualDkmhText('EE3201 | Vi mạch số | 3 | L01 | Thứ 2 | H6-302 | 123---');
  assert.equal(dkmhRoomFirst.dkmhSections.length, 1);
  assert.equal(dkmhRoomFirst.dkmhSections[0].slots[0].room, 'H6-302');
  assert.deepEqual(dkmhRoomFirst.dkmhSections[0].slots[0].periods, [1, 2, 3]);
  assert.equal(dkmhRoomFirst.dkmhSections[0].campus, 'CS2');

  const dkmhThuLecturer = parseManualDkmhText('EE3205 | Vi mạch tương tự | L01 | ThS. Nguyễn Minh Thư | Thứ 6 | 10-12 | H6-201');
  assert.equal(dkmhThuLecturer.dkmhSections.length, 1);
  assert.equal(dkmhThuLecturer.dkmhSections[0].slots[0].day, 6);
  assert.equal(dkmhThuLecturer.dkmhSections[0].lecturer, 'ThS. Nguyễn Minh Thư');
  assert.deepEqual(dkmhThuLecturer.dkmhSections[0].slots[0].periods, [10, 11, 12]);
  assert.equal(dkmhThuLecturer.dkmhSections[0].slots[0].room, 'H6-201');

  const dkmhT79 = parseManualDkmhText('EE3206 | Vi mạch RF | L01 | T7-9 | Thứ 3 | H6-305');
  assert.equal(dkmhT79.dkmhSections.length, 1);
  assert.equal(dkmhT79.dkmhSections[0].slots[0].day, 3);
  assert.deepEqual(dkmhT79.dkmhSections[0].slots[0].periods, [7, 8, 9]);
  assert.equal(dkmhT79.dkmhSections[0].slots[0].room, 'H6-305');

  const dkmhTsvP16 = parseManualDkmhText('EE3209\tĐồ án thiết kế vi mạch\t2\tL01\tThứ 3\t16\tB1-101\tTS. Phạm Quang Minh\t10/20');
  assert.equal(dkmhTsvP16.dkmhSections.length, 1);
  assert.equal(dkmhTsvP16.dkmhSections[0].credits, 2);
  assert.equal(dkmhTsvP16.dkmhSections[0].slots[0].day, 3);
  assert.deepEqual(dkmhTsvP16.dkmhSections[0].slots[0].periods, [16]);
  assert.equal(dkmhTsvP16.dkmhSections[0].slots[0].room, 'B1-101');
  assert.equal(dkmhTsvP16.dkmhSections[0].campus, 'CS1');

  const dkmhCompactP16 = parseManualDkmhText('EE3209 L01 Thứ 3 Tiết 16 B1-101 10/20');
  assert.equal(dkmhCompactP16.dkmhSections.length, 1);
  assert.equal(dkmhCompactP16.dkmhSections[0].slots[0].day, 3);
  assert.deepEqual(dkmhCompactP16.dkmhSections[0].slots[0].periods, [16]);
  assert.equal(dkmhCompactP16.dkmhSections[0].slots[0].room, 'B1-101');
  assert.equal(dkmhCompactP16.dkmhSections[0].remaining, 10);

  // C3: parseManualTranscriptText comma decimals & space-delimited numbered course names
  const trComma = parseManualTranscriptText('MT1003 8,5');
  assert.equal(trComma.courses.length, 1);
  assert.equal(trComma.courses[0].grade10, 8.5);
  assert.equal(trComma.courses[0].grade4, 4.0);
  assert.equal(trComma.courses[0].letter, 'A');

  const trTsvComma = parseManualTranscriptText('MT1003\tGiải tích 1\t4\t8,5\tA');
  assert.equal(trTsvComma.courses.length, 1);
  assert.equal(trTsvComma.courses[0].credits, 4);
  assert.equal(trTsvComma.courses[0].grade10, 8.5);
  assert.equal(trTsvComma.courses[0].letter, 'A');

  const trNumbered = parseManualTranscriptText('MT1003 Giải tích 1 4 8.5 A HK241');
  assert.equal(trNumbered.courses.length, 1);
  assert.equal(trNumbered.courses[0].name, 'Giải tích 1');
  assert.equal(trNumbered.courses[0].credits, 4);
  assert.equal(trNumbered.courses[0].grade10, 8.5);
  assert.equal(trNumbered.courses[0].grade4, 4.0);
  assert.equal(trNumbered.courses[0].letter, 'A');
  assert.equal(trNumbered.courses[0].semesterTaken, 'HK241');

  const trPassExempt = parseManualTranscriptText('MI1003 Giáo dục Quốc phòng 0 Đ HK241');
  assert.equal(trPassExempt.courses.length, 1);
  assert.equal(trPassExempt.courses[0].name, 'Giáo dục Quốc phòng');
  assert.equal(trPassExempt.courses[0].credits, 0);
  assert.equal(trPassExempt.courses[0].grade10, null);
  assert.equal(trPassExempt.courses[0].grade4, null);
  assert.equal(trPassExempt.courses[0].letter, 'Đ');
  assert.equal(trPassExempt.courses[0].status, 'completed');
  assert.equal(trPassExempt.courses[0].semesterTaken, 'HK241');

  // C4: shouldReplaceCourseRecord letter-only retakes compare grade4 before semesterTaken
  const letterRetake = normalizeStInfoPayload({
    rawTranscriptRows: [
      { code: 'EE2003', letter: 'A', semesterTaken: 'HK241' },
      { code: 'EE2003', letter: 'C', semesterTaken: 'HK242' },
    ],
  });
  assert.equal(letterRetake.courses.length, 1);
  assert.equal(letterRetake.courses[0].letter, 'A');
  assert.equal(letterRetake.courses[0].grade4, 4.0);
  assert.equal(letterRetake.courses[0].semesterTaken, 'HK241');

  // C5: parseVietnameseDateTime rejects invalid ISO-with-TZ calendar rollover
  assert.equal(parseVietnameseDateTime('2026-02-31T10:00:00Z'), null);
  assert.equal(parseVietnameseDateTime('2026-02-29T10:00:00Z'), null);
  assert.equal(parseVietnameseDateTime('2024-02-29T10:00:00Z'), '2024-02-29T10:00:00.000Z');
});

