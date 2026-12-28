/**
 * MyBK Desktop v4.0.0 — 5-Tab Academic Study Planner & ĐKMH Assistant (`🎓 Lộ trình & ĐKMH`, Ctrl+7)
 * Tabs:
 * 1. overview  — Tổng quan & Đồng bộ (GPA, 132 TC, TKB hiện tại, Deadlines LMS, Sync 3 tầng)
 * 2. courses   — Tóm tắt môn (57+ môn TKVM K2024, trạng thái, Tóm tắt AI cache cục bộ)
 * 3. roadmap   — Lộ trình 8 kỳ (3 định hướng TKVM, cảnh báo nút cổ chai TQ/SHT/KN, AI Roadmap)
 * 4. dkmh      — Xếp lịch ĐKMH (lưới tuần T2–T7 Tiết 1–16, 2–3 phương án, Highlight ĐKMH, Copy, .ics)
 * 5. reminders — Nhắc nhở & Điện thoại (LMS 3d/24h/3h, ĐKMH, giờ yên tĩnh, ntfy.sh & Telegram DPAPI)
 */
function hcmutGrade10To4(g10) {
  const n = Number(g10);
  if (!Number.isFinite(n)) return 0;
  if (n >= 8.5) return 4.0;
  if (n >= 8.0) return 3.5;
  if (n >= 7.0) return 3.0;
  if (n >= 6.5) return 2.5;
  if (n >= 5.5) return 2.0;
  if (n >= 5.0) return 1.5;
  if (n >= 4.0) return 1.0;
  return 0.0;
}

window.simulateRetakeGpa = function simulateRetakeGpa(courses = [], overrides = {}) {
  const list = Array.isArray(courses) ? courses : Object.values(courses || {});
  const ov = overrides && typeof overrides === 'object' ? overrides : {};
  let totalCredits = 0;
  let curSum4 = 0;
  let curSum10 = 0;
  let projSum4 = 0;
  let projSum10 = 0;
  let modifiedCount = 0;

  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    const code = String(c.code || '').trim().toUpperCase();
    if (!code || /^PE\d/i.test(code) || /^MI\d/i.test(code)) continue; // Exclude PE & GDQP
    const credits = Number(c.credits) || 0;
    if (credits <= 0) continue;
    const hasGrade10 = c.grade10 !== null && c.grade10 !== undefined && Number.isFinite(Number(c.grade10));
    const hasGrade4 = c.grade4 !== null && c.grade4 !== undefined && Number.isFinite(Number(c.grade4));
    if (!hasGrade10 && !hasGrade4) continue;
    if (c.status !== 'completed' && c.status !== 'failed') continue;

    const g10 = hasGrade10 ? Number(c.grade10) : Number(c.grade4) * 2.5;
    const g4 = hasGrade4 ? Number(c.grade4) : hcmutGrade10To4(g10);

    totalCredits += credits;
    curSum10 += g10 * credits;
    curSum4 += g4 * credits;

    if (Object.prototype.hasOwnProperty.call(ov, code) && Number.isFinite(Number(ov[code]))) {
      const newG10 = Math.max(0, Math.min(10, Number(ov[code])));
      const newG4 = hcmutGrade10To4(newG10);
      projSum10 += newG10 * credits;
      projSum4 += newG4 * credits;
      modifiedCount += 1;
    } else {
      projSum10 += g10 * credits;
      projSum4 += g4 * credits;
    }
  }

  const currentGpa4 = totalCredits > 0 ? Math.round((curSum4 / totalCredits) * 100) / 100 : 0;
  const currentGpa10 = totalCredits > 0 ? Math.round((curSum10 / totalCredits) * 100) / 100 : 0;
  const projectedGpa4 = totalCredits > 0 ? Math.round((projSum4 / totalCredits) * 100) / 100 : 0;
  const projectedGpa10 = totalCredits > 0 ? Math.round((projSum10 / totalCredits) * 100) / 100 : 0;

  return {
    totalCredits,
    modifiedCount,
    currentGpa4,
    currentGpa10,
    projectedGpa4,
    projectedGpa10,
    delta4: Math.round((projectedGpa4 - currentGpa4) * 100) / 100,
    delta10: Math.round((projectedGpa10 - currentGpa10) * 100) / 100,
  };
};

window.createStudyPlanner = function createStudyPlanner({ showToast }) {
  const dom = {
    root: document.getElementById('planner-studio'),
    tabBar: document.getElementById('planner-tab-bar'),
    content: document.getElementById('planner-tab-content'),
    syncBadge: document.getElementById('planner-sync-badge'),
    syncMenuWrap: document.getElementById('planner-sync-menu-wrap'),
    btnSyncMenu: document.getElementById('btn-planner-sync-menu'),
    syncMenu: document.getElementById('planner-sync-menu'),
    lblToggleSyncWin: document.getElementById('lbl-toggle-sync-win'),
    chkMenuAutoSync: document.getElementById('chk-menu-auto-sync'),
    btnOpenManual: document.getElementById('btn-planner-open-manual'),
    btnSyncAll: document.getElementById('btn-planner-sync-all'),
    btnSyncDeep: document.getElementById('btn-planner-sync-deep'),
    btnResetSync: document.getElementById('btn-planner-reset-sync'),
    btnToggleSyncWin: document.getElementById('btn-planner-toggle-sync-win'),
    btnCaptureSync: document.getElementById('btn-planner-capture-sync'),
    btnCaptureSyncInline: document.getElementById('btn-planner-capture-sync-inline'),
    btnPauseSync: document.getElementById('btn-planner-pause-sync'),
    btnAiExtract: document.getElementById('btn-planner-ai-extract'),
    btnExportIcs: document.getElementById('btn-planner-export-ics'),
    syncProgress: document.getElementById('planner-sync-progress'),
    syncProgressLabel: document.getElementById('planner-sync-progress-label'),
    syncProgressPct: document.getElementById('planner-sync-progress-pct'),
    syncProgressBar: document.getElementById('planner-sync-progress-bar'),
    syncPortalPills: document.getElementById('planner-sync-portal-pills'),
    btnCancelSync: document.getElementById('btn-planner-cancel-sync'),
  };

  const ui = {
    activeTab: 'overview',
    data: null,
    overviewPanel: '', // '' | 'gpa' | 'timetable' | 'insights' | 'manual'
    roadmapDrawer: '', // '' | 'settings' | 'dock'
    deadlineFilter: 'upcoming', // 'upcoming' | 'past'
    gpaScale: '4', // '4' | '10'
    gpaShowCumulative: true,
    gpaShowTermEditor: false,
    gpaSelectedTerm: '',
    gpaSimCredits: 16,
    gpaSimGrade: 3.7,
    timetableView: 'calendar', // 'calendar' | 'list'
    selectedWeek: null, // null (auto) | number (ISO week) | 'all'
    selectedTtId: '',
    courseFilter: 'mine', // 'in_progress' | 'completed' | 'mine' | 'catalog'
    selectedCourseCode: '',
    courseSearch: '',
    movingCourseCode: '',
    dockTab: 'compulsory', // 'compulsory' | 'electives'
    syncPaused: false,
    syncWinVisible: false,
    dkmhResult: null,
    dkmhActiveOptionIdx: 0,
    dkmhAiAdvice: null,
    dkmhTargets: [],
    dkmhPrefs: {
      avoidPeriod1: true,
      avoidSaturday: true,
      compactDays: true,
      preferredCampus: 'ANY',
    },
    busy: false,
  };

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    return d.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      ...(sameYear ? {} : { year: 'numeric' }),
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function daysLeftLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const diffMs = d.getTime() - Date.now();
    if (diffMs < 0) return 'Quá hạn';
    const hrs = Math.floor(diffMs / 3600000);
    if (hrs < 1) return '< 1 giờ';
    if (hrs < 24) return `${hrs} giờ nữa`;
    return `${Math.ceil(hrs / 24)} ngày nữa`;
  }

  function isValidHcmutCode(code) {
    return /^[A-Z]{2}\d{4}$/.test(String(code || '').trim().toUpperCase());
  }

  function periodStartClock(p) {
    const hr = 5 + Number(p || 1);
    return `${String(hr).padStart(2, '0')}:00`;
  }

  function periodEndClock(p) {
    const hr = 5 + Number(p || 1);
    return `${String(hr).padStart(2, '0')}:50`;
  }

  const GCAL_PALETTE = [
    { bg: 'rgba(59, 130, 246, 0.2)', border: '#60a5fa', text: '#dbeafe' },
    { bg: 'rgba(16, 185, 129, 0.2)', border: '#34d399', text: '#d1fae5' },
    { bg: 'rgba(139, 92, 246, 0.22)', border: '#a78bfa', text: '#ede9fe' },
    { bg: 'rgba(245, 158, 11, 0.2)', border: '#fbbf24', text: '#fef3c7' },
    { bg: 'rgba(236, 72, 153, 0.2)', border: '#f472b6', text: '#fce7f3' },
    { bg: 'rgba(6, 182, 212, 0.2)', border: '#22d3ee', text: '#cffafe' },
    { bg: 'rgba(249, 115, 22, 0.2)', border: '#fb923c', text: '#ffedd5' },
    { bg: 'rgba(99, 102, 241, 0.22)', border: '#818cf8', text: '#e0e7ff' },
  ];

  function colorForCourse(code) {
    const str = String(code || 'XX');
    let h = 0;
    for (let i = 0; i < str.length; i += 1) {
      h = ((h << 5) - h + str.charCodeAt(i)) | 0;
    }
    return GCAL_PALETTE[Math.abs(h) % GCAL_PALETTE.length];
  }

  // --- ISO Week & HCMUT Weekly Timetable Helpers ---
  function getIsoWeekInfo(date = new Date()) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return { week, year: d.getUTCFullYear() };
  }

  function getIsoWeekDateRange(week, year) {
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const dayOfWeek = jan4.getUTCDay() || 7;
    const week1Mon = new Date(jan4);
    week1Mon.setUTCDate(jan4.getUTCDate() - dayOfWeek + 1);
    const mon = new Date(week1Mon);
    mon.setUTCDate(week1Mon.getUTCDate() + (week - 1) * 7);
    const sun = new Date(mon);
    sun.setUTCDate(mon.getUTCDate() + 6);
    const fmt = (dt) => `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    return { startStr: fmt(mon), endStr: fmt(sun), mondayDate: mon };
  }

  function inferWeekYear(weekNum, timetable) {
    const fallbackYear = getIsoWeekInfo().year;
    for (const slot of timetable || []) {
      const m = String(slot.semester || '').toUpperCase().match(/HK(2\d|3[0-5])([123])/);
      if (m) {
        const acYear = 2000 + Number(m[1]);
        const term = Number(m[2]);
        if (term === 1) return weekNum >= 25 ? acYear : acYear + 1;
        return acYear + 1;
      }
    }
    return fallbackYear;
  }

  function isSlotActiveInWeek(slot, weekChoice) {
    if (weekChoice === 'all') return true;
    const wks = Array.isArray(slot.weeks) ? slot.weeks.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
    if (wks.length === 0) return true;
    return wks.includes(Number(weekChoice));
  }

  function getTimetableWeekMeta(timetable) {
    const validSlots = (timetable || []).filter((s) => Number(s.day) >= 2 && Number(s.day) <= 7 && Number(s.startPeriod) >= 1);
    const { week: currentWeek } = getIsoWeekInfo();
    const weekSet = new Set();
    for (const s of validSlots) {
      if (Array.isArray(s.weeks)) {
        for (const w of s.weeks) {
          const n = Number(w);
          if (Number.isInteger(n) && n >= 1 && n <= 53) weekSet.add(n);
        }
      }
    }
    const activeWeeks = Array.from(weekSet).sort((a, b) => a - b);
    const hasWeekData = activeWeeks.length > 0;
    let fullRange = [];
    if (hasWeekData) {
      const minW = activeWeeks[0];
      const maxW = activeWeeks[activeWeeks.length - 1];
      if (maxW - minW <= 30) {
        for (let w = minW; w <= maxW; w += 1) fullRange.push(w);
      } else {
        fullRange = activeWeeks;
      }
    }

    let resolvedWeek = ui.selectedWeek;
    if (resolvedWeek === null) {
      if (!hasWeekData) {
        resolvedWeek = 'all';
      } else if (fullRange.includes(currentWeek)) {
        resolvedWeek = currentWeek;
      } else {
        const upcoming = activeWeeks.find((w) => w >= currentWeek);
        resolvedWeek = upcoming != null ? upcoming : activeWeeks[0];
      }
    }

    const filteredSlots = validSlots.filter((s) => isSlotActiveInWeek(s, resolvedWeek));
    return {
      validSlots,
      currentWeek,
      hasWeekData,
      activeWeeks,
      fullRange,
      resolvedWeek,
      filteredSlots,
    };
  }

  function formatWeeksCompact(weeks) {
    if (!Array.isArray(weeks) || weeks.length === 0) return '';
    const sorted = [...new Set(weeks.map(Number).filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
    if (sorted.length <= 4) return sorted.join(', ');
    const ranges = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i] === prev + 1) {
        prev = sorted[i];
      } else {
        ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
        start = sorted[i];
        prev = sorted[i];
      }
    }
    ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
    return ranges.join(', ');
  }

  function renderTodayClassesStrip(timetable) {
    const validSlots = (timetable || []).filter((s) => Number(s.day) >= 2 && Number(s.day) <= 7 && Number(s.startPeriod) >= 1);
    if (validSlots.length === 0) return '';

    const now = new Date();
    const { week: curWeek } = getIsoWeekInfo(now);
    const jsDay = now.getDay();
    const todayBkDay = jsDay === 0 ? 8 : jsDay + 1;
    const nowMin = now.getHours() * 60 + now.getMinutes();

    const todaySlots = validSlots
      .filter((s) => Number(s.day) === todayBkDay && isSlotActiveInWeek(s, curWeek))
      .sort((a, b) => (Number(a.startPeriod) || 1) - (Number(b.startPeriod) || 1));

    if (todaySlots.length === 0) {
      return `
        <button type="button" class="today-strip-btn" id="btn-today-open-tt">
          <span class="today-pill rest">Tuần ${curWeek}</span>
          <span class="today-main">Hôm nay không có lịch học</span>
          <span class="today-action">Xem lịch tuần ›</span>
        </button>`;
    }

    let focusSlot = null;
    let statusBadge = '';
    let badgeCls = 'upcoming';

    for (const s of todaySlots) {
      const startMin = (5 + Number(s.startPeriod)) * 60;
      const endMin = (5 + Number(s.endPeriod)) * 60 + 50;
      if (nowMin >= startMin && nowMin <= endMin) {
        focusSlot = s;
        statusBadge = 'Đang học';
        badgeCls = 'live';
        break;
      }
      if (nowMin < startMin) {
        focusSlot = s;
        const diff = startMin - nowMin;
        statusBadge = diff < 60 ? `Còn ${diff} phút` : `Còn ${Math.floor(diff / 60)}g${diff % 60 ? ` ${diff % 60}p` : ''}`;
        badgeCls = 'upcoming';
        break;
      }
    }

    if (!focusSlot) {
      const last = todaySlots[todaySlots.length - 1];
      return `
        <button type="button" class="today-strip-btn" id="btn-today-open-tt">
          <span class="today-pill done">Tuần ${curWeek}</span>
          <span class="today-main">Đã xong ${todaySlots.length} buổi hôm nay (cuối: <strong>${esc(last.courseCode)}</strong>)</span>
          <span class="today-action">Xem lịch tuần ›</span>
        </button>`;
    }

    const othersCount = todaySlots.length - 1;
    return `
      <button type="button" class="today-strip-btn" id="btn-today-open-tt">
        <span class="today-pill ${badgeCls}">${esc(statusBadge)}</span>
        <span class="today-main">
          <strong>${esc(focusSlot.courseCode)}</strong>${focusSlot.courseName || focusSlot.name ? ` · ${esc(focusSlot.courseName || focusSlot.name)}` : ''}
          <span class="muted">(${periodStartClock(focusSlot.startPeriod)}–${periodEndClock(focusSlot.endPeriod)}${focusSlot.room ? ` · ${esc(focusSlot.room)}` : ''})</span>
        </span>
        <span class="today-action">${othersCount > 0 ? `+${othersCount} buổi · ` : ''}Tuần ${curWeek} ›</span>
      </button>`;
  }

  // Smooth Catmull-Rom / cubic Bezier SVG path builder for fluid line charts
  function buildSmoothPath(points) {
    if (!points || points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i += 1) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function computeGpaChartGeometry(progress, la) {
    const is4 = ui.gpaScale === '4';
    const maxScale = is4 ? 4.0 : 10.0;
    const rawHistory = Array.isArray(la.gpaHistory) ? la.gpaHistory : [];
    const curGpa = is4
      ? (progress.gpa4 != null ? Number(progress.gpa4) : null)
      : (progress.gpa10 != null ? Number(progress.gpa10) : null);
    const totalGpaCredits = Number(la.totalGpaCredits || progress.completedCredits || 0);

    const simTc = Math.max(1, Math.min(30, Number(ui.gpaSimCredits) || 16));
    const rawSimGrade = Number(ui.gpaSimGrade);
    const simVal = Math.max(0, Math.min(maxScale, Number.isFinite(rawSimGrade) ? rawSimGrade : (is4 ? 3.7 : 8.5)));
    const projectedGpa = curGpa != null && totalGpaCredits > 0
      ? Math.round(((curGpa * totalGpaCredits + simVal * simTc) / (totalGpaCredits + simTc)) * 100) / 100
      : Math.round(simVal * 100) / 100;
    const delta = curGpa != null ? Math.round((projectedGpa - curGpa) * 100) / 100 : null;

    const points = rawHistory.map((h) => ({
      id: h.semester,
      label: h.label,
      termVal: is4 ? h.gpa4 : h.gpa10,
      cumVal: is4 ? h.cumulativeGpa4 : h.cumulativeGpa10,
      credits: h.gpaCredits || h.termCredits,
      courses: h.courses || [],
      isSim: false,
    }));
    if (points.length === 0 && curGpa != null) {
      points.push({ id: 'CURRENT', label: 'Hiện tại', termVal: curGpa, cumVal: curGpa, credits: totalGpaCredits, courses: [], isSim: false });
    }
    points.push({ id: 'SIM_NEXT', label: 'Dự phóng', termVal: simVal, cumVal: projectedGpa, credits: simTc, courses: [], isSim: true });

    const svgW = 580;
    const svgH = 225;
    const padL = 44;
    const padR = 26;
    const padT = 24;
    const padB = 32;
    const innerPadX = 16;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;
    const baseY = padT + plotH;

    const allVals = points.flatMap((p) => (ui.gpaShowCumulative ? [p.termVal, p.cumVal] : [p.termVal])).filter((v) => Number.isFinite(v));
    const minValRaw = allVals.length ? Math.min(...allVals) : 0;
    const minScale = is4
      ? Math.max(0, Math.floor((minValRaw - 0.45) * 2) / 2)
      : Math.max(0, Math.floor(minValRaw - 1.2));
    const span = Math.max(is4 ? 1.0 : 2.0, maxScale - minScale);

    const xFor = (idx) => (points.length === 1 ? padL + plotW / 2 : padL + innerPadX + ((plotW - innerPadX * 2) * idx) / (points.length - 1));
    const yFor = (val) => padT + plotH - ((Math.max(minScale, Math.min(maxScale, val)) - minScale) / span) * plotH;

    const mapped = points.map((p, idx) => ({
      ...p,
      x: xFor(idx),
      yTerm: yFor(p.termVal),
      yCum: yFor(p.cumVal),
    }));

    const realPts = mapped.filter((p) => !p.isSim);
    const simPt = mapped.find((p) => p.isSim);
    // Primary curve = Per-Semester GPA; Secondary curve = Cumulative GPA
    const termLineD = buildSmoothPath(realPts.map((p) => ({ x: p.x, y: p.yTerm })));
    const cumLineD = buildSmoothPath(realPts.map((p) => ({ x: p.x, y: p.yCum })));
    const areaD = realPts.length >= 2
      ? `${termLineD} L ${realPts[realPts.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${realPts[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`
      : '';
    const lastReal = realPts[realPts.length - 1] || null;

    const tickCount = 4;
    const gridTicks = Array.from({ length: tickCount + 1 }, (_, i) => minScale + (span * i) / tickCount);

    return {
      is4,
      maxScale,
      totalGpaCredits,
      simTc,
      simVal,
      projectedGpa,
      delta,
      svgW,
      svgH,
      padL,
      padR,
      padT,
      baseY,
      gridTicks,
      yFor,
      mapped,
      realPts,
      simPt,
      lastReal,
      termLineD,
      cumLineD,
      areaD,
      rawHistory,
    };
  }

  function renderDegreeTargetBar(progress, la) {
    const cur4 = progress.gpa4 != null ? Number(progress.gpa4) : null;
    const doneTc = Number(la.totalGpaCredits || progress.completedCredits || 0);
    const totalReq = Number(progress.totalRequired || 132);
    const remTc = Math.max(0, totalReq - doneTc);
    if (cur4 == null || doneTc <= 0) return '';

    const rankLabel = cur4 >= 3.6 ? 'Xuất sắc' : cur4 >= 3.2 ? 'Giỏi' : cur4 >= 2.5 ? 'Khá' : cur4 >= 2.0 ? 'Trung bình' : 'Cảnh báo';
    const targets = [
      { label: 'Khá', goal: 2.5 },
      { label: 'Giỏi', goal: 3.2 },
      { label: 'Xuất sắc', goal: 3.6 },
    ];

    const pills = targets.map((t) => {
      if (remTc <= 0) {
        const met = cur4 >= t.goal;
        return `<span class="degree-pill ${met ? 'met' : 'hard'}">${t.label} (${t.goal.toFixed(1)}): ${met ? '✓ Đạt' : 'Chưa đạt'}</span>`;
      }
      const req = (t.goal * totalReq - cur4 * doneTc) / remTc;
      if (req <= 0 || cur4 >= t.goal) {
        const minHold = Math.max(0, Math.round(req * 100) / 100);
        return `<span class="degree-pill met">${t.label} (${t.goal.toFixed(1)}): ✓ Đang đạt (giữ ≥ ${minHold.toFixed(2)})</span>`;
      }
      if (req > 4.0) {
        return `<span class="degree-pill hard">${t.label} (${t.goal.toFixed(1)}): vượt 4.0</span>`;
      }
      return `<span class="degree-pill">${t.label} (${t.goal.toFixed(1)}): cần <strong>≥ ${req.toFixed(2)}</strong> / ${remTc} TC</span>`;
    }).join('');

    return `
      <div class="degree-target-bar">
        <span class="degree-rank-tag">Xếp loại hiện tại: <strong>${rankLabel}</strong> (${cur4.toFixed(2)} · không tính PE/QP)</span>
        <div class="degree-pills-row">${pills}</div>
      </div>`;
  }

  function buildGpaGridMarkup(g) {
    return g.gridTicks.map((tv) => {
      const y = g.yFor(tv).toFixed(1);
      return `
        <line x1="${g.padL}" y1="${y}" x2="${g.svgW - g.padR}" y2="${y}" stroke="rgba(148,163,184,0.14)" />
        <text x="${g.padL - 8}" y="${Number(y) + 3.5}" text-anchor="end" fill="var(--text-secondary, #64748b)" font-size="10">${tv.toFixed(1)}</text>`;
    }).join('');
  }

  function renderGpaInteractiveCard(progress, la) {
    const g = computeGpaChartGeometry(progress, la);
    const selectedTermObj = g.rawHistory.find((h) => h.semester === ui.gpaSelectedTerm) || null;
    const unassigned = Array.isArray(la.unassignedGpaCourses) ? la.unassignedGpaCourses : [];
    const termChoices = ['HK221', 'HK222', 'HK223', 'HK231', 'HK232', 'HK233', 'HK241', 'HK242', 'HK243', 'HK251', 'HK252', 'HK253', 'HK261', 'HK262', 'HK263'];

    return `
      <div class="planner-reveal-panel" id="panel-gpa-chart">
        <div class="planner-card-head">
          <h3>Biểu đồ GPA theo học kỳ</h3>
          <div class="planner-btn-row">
            <button type="button" class="ghost-btn small-btn ${ui.gpaShowCumulative ? 'active-chip' : ''}" id="btn-gpa-toggle-cum">${ui.gpaShowCumulative ? '✓ ' : ''}Đường tích lũy</button>
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${g.is4 ? 'active' : ''} btn-gpa-scale" data-scale="4">Hệ 4.0</button>
              <button type="button" class="seg-btn ${!g.is4 ? 'active' : ''} btn-gpa-scale" data-scale="10">Hệ 10</button>
            </div>
            <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
          </div>
        </div>

        <div class="gpa-chart-layout">
          <div class="gpa-svg-wrap">
            <div class="gpa-tooltip hidden" id="gpa-chart-tooltip"></div>
            <svg viewBox="0 0 ${g.svgW} ${g.svgH}" class="gpa-svg" id="gpa-line-svg" role="img" aria-label="Biểu đồ đường GPA từng học kỳ">
              <defs>
                <linearGradient id="gpaAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#60a5fa" stop-opacity="0.28" />
                  <stop offset="100%" stop-color="#60a5fa" stop-opacity="0.0" />
                </linearGradient>
                <filter id="gpaGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="2.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <g id="gpa-grid-layer">${buildGpaGridMarkup(g)}</g>

              <line id="gpa-hover-guide" x1="0" y1="${g.padT}" x2="0" y2="${g.baseY}" stroke="rgba(148,163,184,0.32)" stroke-dasharray="3,3" opacity="0" style="transition: opacity 0.16s ease;" />

              ${g.areaD ? `<path id="gpa-area-path" class="gpa-smooth-path gpa-area-fade" d="${g.areaD}" fill="url(#gpaAreaFill)" />` : ''}
              ${ui.gpaShowCumulative && g.realPts.length >= 2 ? `<path id="gpa-cum-path" class="gpa-smooth-path" d="${g.cumLineD}" fill="none" stroke="rgba(167,139,250,0.8)" stroke-width="1.9" stroke-dasharray="4,4" stroke-linecap="round" />` : ''}
              ${g.realPts.length >= 2 ? `<path id="gpa-term-path" class="gpa-smooth-path gpa-draw-line" d="${g.termLineD}" fill="none" stroke="#3b82f6" stroke-width="2.6" stroke-linecap="round" filter="url(#gpaGlow)" />` : ''}

              ${g.lastReal && g.simPt ? `
                <line id="gpa-sim-link" class="gpa-smooth-node" x1="${g.lastReal.x.toFixed(1)}" y1="${g.lastReal.yTerm.toFixed(1)}" x2="${g.simPt.x.toFixed(1)}" y2="${g.simPt.yTerm.toFixed(1)}" stroke="#10b981" stroke-width="2.2" stroke-dasharray="5,4" />` : ''}

              ${g.mapped.map((pt) => {
                const isSelected = ui.gpaSelectedTerm && ui.gpaSelectedTerm === pt.id;
                const yPos = pt.yTerm;
                return `
                  <g class="gpa-point-group ${isSelected ? 'selected' : ''}" data-point-id="${esc(pt.id)}" data-term-id="${esc(pt.id)}" data-label="${esc(pt.label)}" data-term="${pt.termVal.toFixed(2)}" data-cum="${pt.cumVal.toFixed(2)}" data-tc="${pt.credits}" data-sim="${pt.isSim ? '1' : '0'}" data-x="${pt.x.toFixed(1)}">
                    <circle class="gpa-hit-area" cx="${pt.x.toFixed(1)}" cy="${yPos.toFixed(1)}" r="16" fill="transparent" />
                    ${ui.gpaShowCumulative ? `<circle class="gpa-cum-dot gpa-smooth-node" cx="${pt.x.toFixed(1)}" cy="${pt.yCum.toFixed(1)}" r="3.2" fill="#8b5cf6" opacity="0.9" />` : ''}
                    <circle class="gpa-node-halo gpa-smooth-node" cx="${pt.x.toFixed(1)}" cy="${yPos.toFixed(1)}" r="${isSelected ? 10 : 0}" fill="${pt.isSim ? 'rgba(16,185,129,0.22)' : 'rgba(59,130,246,0.22)'}" />
                    <circle class="gpa-node gpa-node-dot gpa-smooth-node" cx="${pt.x.toFixed(1)}" cy="${yPos.toFixed(1)}" r="${isSelected ? 5.5 : 4.6}" fill="${pt.isSim ? '#10b981' : '#3b82f6'}" stroke="var(--bg-surface, #0b1120)" stroke-width="2" />
                    <text class="gpa-val-lbl gpa-smooth-node" x="${pt.x.toFixed(1)}" y="${(yPos - 11).toFixed(1)}" text-anchor="middle" fill="${pt.isSim ? '#10b981' : 'var(--text-primary, #e2e8f0)'}" font-size="10.5" font-weight="600">${pt.termVal.toFixed(2)}</text>
                    <text x="${pt.x.toFixed(1)}" y="${g.svgH - 8}" text-anchor="middle" fill="${isSelected ? 'var(--text-primary, #f8fafc)' : 'var(--text-secondary, #64748b)'}" font-size="10">${esc(pt.label.length > 10 ? pt.label.slice(0, 9) + '…' : pt.label)}</text>
                  </g>`;
              }).join('')}
            </svg>
            <div class="gpa-legend">
              <span><i style="background:#3b82f6;"></i>GPA từng kỳ</span>
              ${ui.gpaShowCumulative ? '<span><i style="background:#8b5cf6;"></i>Tích lũy</span>' : ''}
              <span><i style="background:#10b981;"></i>Dự phóng kỳ tới</span>
            </div>
          </div>

          <div class="gpa-sim-box gpa-sim-box-clean">
            <div class="gpa-sim-title">Mô phỏng kỳ tới</div>
            <div class="gpa-sim-row">
              <div class="gpa-sim-label-row"><span>Tín chỉ kỳ tới</span><strong id="gpa-sim-tc-val">${g.simTc} TC</strong></div>
              <input type="range" id="gpa-sim-tc" min="3" max="24" step="1" value="${g.simTc}" />
            </div>
            <div class="gpa-sim-row">
              <div class="gpa-sim-label-row"><span>GPA kỳ tới</span><strong id="gpa-sim-grade-val">${g.simVal.toFixed(2)}</strong></div>
              <input type="range" id="gpa-sim-grade" min="0" max="${g.maxScale}" step="${g.is4 ? '0.05' : '0.1'}" value="${g.simVal}" />
            </div>
            <div class="gpa-sim-result">
              <span class="muted">GPA tích lũy sau kỳ tới</span>
              <div class="gpa-sim-score">
                <strong id="gpa-sim-proj-val">${g.projectedGpa.toFixed(2)}</strong>
                <span id="gpa-sim-delta-val" class="gpa-delta ${g.delta == null || g.delta >= 0 ? 'up' : 'down'}">${g.delta != null ? (g.delta >= 0 ? `+${g.delta.toFixed(2)}` : g.delta.toFixed(2)) : ''}</span>
              </div>
            </div>
          </div>
        </div>

        ${renderDegreeTargetBar(progress, la)}

        ${(() => {
          const allCourses = Object.values((ui.data && ui.data.academic && ui.data.academic.courses) || {});
          const retakeable = allCourses
            .filter((c) => c && c.code && !/^PE\d/i.test(c.code) && !/^MI\d/i.test(c.code) && (Number(c.credits) || 0) > 0 && (c.status === 'completed' || c.status === 'failed') && (c.grade10 != null || c.grade4 != null))
            .sort((a, b) => (Number(a.grade10 ?? 10) - Number(b.grade10 ?? 10)));
          if (retakeable.length === 0) return '';
          const overrides = ui.retakeOverrides || {};
          const sim = window.simulateRetakeGpa(retakeable, overrides);
          const selectedCodes = Object.keys(overrides);
          return `
            <div class="gpa-unassigned-bar gpa-retake-bar">
              <div class="planner-card-head" style="margin-bottom:${ui.gpaShowRetakeSim ? '10px' : '0'};">
                <span class="muted" style="font-size:12px;">🎯 <strong>Mô phỏng học cải thiện GPA</strong> (không tính môn Thể dục PE)</span>
                <button type="button" class="clean-link-btn" id="btn-toggle-retake-sim">${ui.gpaShowRetakeSim ? 'Thu gọn' : 'Mở mô phỏng ›'}</button>
              </div>
              ${ui.gpaShowRetakeSim ? `
                <div class="gpa-retake-controls">
                  <select id="sel-retake-course" class="planner-input" style="flex:1; min-width:180px;">
                    <option value="">+ Chọn môn muốn học cải thiện...</option>
                    ${retakeable.map((c) => `<option value="${esc(c.code)}">${esc(c.code)} — ${esc(c.name || '')} (${Number(c.grade10 ?? (Number(c.grade4 || 0) * 2.5)).toFixed(1)} · ${c.credits} TC)</option>`).join('')}
                  </select>
                  <button type="button" class="secondary-btn" id="btn-retake-reset">Đặt lại</button>
                </div>
                ${selectedCodes.length > 0 ? `
                  <div class="gpa-retake-list">
                    ${selectedCodes.map((code) => {
                      const c = retakeable.find((x) => x.code === code);
                      if (!c) return '';
                      const curG10 = Number(c.grade10 ?? (Number(c.grade4 || 0) * 2.5)).toFixed(1);
                      return `
                        <div class="gpa-retake-row">
                          <span class="code-mono">${esc(code)}</span>
                          <span class="muted" style="flex:1; font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(c.name || '')} (${curG10} →)</span>
                          <input type="number" class="inp-retake-grade planner-input" data-code="${esc(code)}" min="0" max="10" step="0.1" value="${overrides[code]}" style="width:72px;" />
                          <button type="button" class="ghost-btn btn-retake-remove" data-code="${esc(code)}" title="Bỏ môn">✕</button>
                        </div>
                      `;
                    }).join('')}
                  </div>
                ` : '<div class="muted" style="font-size:12px; margin-top:6px;">Chọn một hoặc nhiều môn đã học ở trên để xem mức tăng GPA tích lũy.</div>'}
                <div class="gpa-retake-summary">
                  <span>Hiện tại: <strong>${sim.currentGpa4.toFixed(2)}</strong>/4.0 (${sim.currentGpa10.toFixed(2)}/10)</span>
                  <span>→ Dự kiến: <strong>${sim.projectedGpa4.toFixed(2)}</strong>/4.0 (${sim.projectedGpa10.toFixed(2)}/10)
                    <strong class="gpa-delta ${sim.delta4 >= 0 ? 'up' : 'down'}">${sim.delta4 >= 0 ? '+' : ''}${sim.delta4.toFixed(2)}</strong>
                  </span>
                </div>
              ` : ''}
            </div>
          `;
        })()}

        ${unassigned.length > 0 ? `
          <div class="gpa-unassigned-bar">
            <div class="planner-card-head" style="margin-bottom:${ui.gpaShowTermEditor ? '8px' : '0'};">
              <span class="muted" style="font-size:12px;">Có <strong>${unassigned.length} môn</strong> chưa có mã học kỳ (hãy bấm Đồng bộ lại từ MyBK hoặc gán nhanh tại đây để tách biểu đồ theo từng kỳ).</span>
              <button type="button" class="clean-link-btn" id="btn-toggle-term-editor">${ui.gpaShowTermEditor ? 'Ẩn gán kỳ' : 'Gán học kỳ nhanh ›'}</button>
            </div>
            ${ui.gpaShowTermEditor ? `
              <div class="gpa-term-editor-list">
                ${unassigned.map((c) => `
                  <div class="gpa-term-editor-row">
                    <span class="code-mono">${esc(c.code)}</span>
                    <span class="gpa-tc-name">${esc(c.name)}</span>
                    <span class="muted">${c.credits}TC · ${c.grade4 != null ? c.grade4.toFixed(1) : '—'}</span>
                    <select class="split-select sel-assign-course-sem" data-code="${esc(c.code)}">
                      <option value="">Chọn HK...</option>
                      ${termChoices.map((hk) => `<option value="${hk}">${hk}</option>`).join('')}
                    </select>
                  </div>`).join('')}
              </div>` : ''}
          </div>` : ''}

        ${selectedTermObj ? `
          <div class="gpa-term-drawer">
            <div class="planner-card-head" style="margin-bottom:8px;">
              <strong>${esc(selectedTermObj.label)} · GPA kỳ ${g.is4 ? selectedTermObj.gpa4.toFixed(2) : selectedTermObj.gpa10.toFixed(2)} · Tích lũy ${g.is4 ? selectedTermObj.cumulativeGpa4.toFixed(2) : selectedTermObj.cumulativeGpa10.toFixed(2)} (${selectedTermObj.gpaCredits || selectedTermObj.termCredits} TC tính GPA)</strong>
              <button type="button" class="ghost-btn small-btn" id="btn-close-gpa-drawer">✕</button>
            </div>
            <div class="gpa-term-courses">
              ${selectedTermObj.courses.map((c) => `
                <div class="gpa-term-course-pill">
                  <span class="course-code-badge">${esc(c.code)}</span>
                  <span class="gpa-tc-name">${esc(c.name)}</span>
                  <strong>${g.is4 ? (c.grade4 != null ? c.grade4.toFixed(1) : '—') : (c.grade10 != null ? c.grade10.toFixed(1) : '—')}</strong>
                </div>`).join('')}
            </div>
          </div>` : ''}
      </div>
    `;
  }

  // Smooth in-place SVG morphing when dragging GPA simulator sliders (zero DOM flash!)
  function updateGpaChartInPlace() {
    if (!ui.data) return;
    const g = computeGpaChartGeometry(ui.data.progress || {}, ui.data.learningAnalysis || {});
    const tcEl = document.getElementById('gpa-sim-tc-val');
    const grEl = document.getElementById('gpa-sim-grade-val');
    const projEl = document.getElementById('gpa-sim-proj-val');
    const deltaEl = document.getElementById('gpa-sim-delta-val');
    if (tcEl) tcEl.textContent = `${g.simTc} TC`;
    if (grEl) grEl.textContent = g.simVal.toFixed(2);
    if (projEl) projEl.textContent = g.projectedGpa.toFixed(2);
    if (deltaEl && g.delta != null) {
      deltaEl.textContent = g.delta >= 0 ? `+${g.delta.toFixed(2)}` : g.delta.toFixed(2);
      deltaEl.className = `gpa-delta ${g.delta >= 0 ? 'up' : 'down'}`;
    }

    const gridLayer = document.getElementById('gpa-grid-layer');
    if (gridLayer) {
      gridLayer.innerHTML = buildGpaGridMarkup(g);
    }

    const areaPath = document.getElementById('gpa-area-path');
    const cumPath = document.getElementById('gpa-cum-path');
    const termPath = document.getElementById('gpa-term-path');
    const simLink = document.getElementById('gpa-sim-link');
    if (areaPath && g.areaD) areaPath.setAttribute('d', g.areaD);
    if (termPath && g.termLineD) termPath.setAttribute('d', g.termLineD);
    if (cumPath && g.cumLineD) cumPath.setAttribute('d', g.cumLineD);
    if (simLink && g.lastReal && g.simPt) {
      simLink.setAttribute('x1', g.lastReal.x.toFixed(1));
      simLink.setAttribute('y1', g.lastReal.yTerm.toFixed(1));
      simLink.setAttribute('x2', g.simPt.x.toFixed(1));
      simLink.setAttribute('y2', g.simPt.yTerm.toFixed(1));
    }

    for (const pt of g.mapped) {
      const grp = document.querySelector(`.gpa-point-group[data-point-id="${CSS.escape(pt.id)}"]`);
      if (!grp) continue;
      grp.dataset.term = pt.termVal.toFixed(2);
      grp.dataset.cum = pt.cumVal.toFixed(2);
      grp.dataset.tc = String(pt.credits);
      const hit = grp.querySelector('.gpa-hit-area');
      const node = grp.querySelector('.gpa-node');
      const halo = grp.querySelector('.gpa-node-halo');
      const cumDot = grp.querySelector('.gpa-cum-dot');
      const lbl = grp.querySelector('.gpa-val-lbl');
      if (hit) hit.setAttribute('cy', pt.yTerm.toFixed(1));
      if (node) node.setAttribute('cy', pt.yTerm.toFixed(1));
      if (halo) halo.setAttribute('cy', pt.yTerm.toFixed(1));
      if (cumDot) cumDot.setAttribute('cy', pt.yCum.toFixed(1));
      if (lbl) {
        lbl.setAttribute('y', (pt.yTerm - 11).toFixed(1));
        lbl.textContent = pt.termVal.toFixed(2);
      }
    }
  }

  function layoutDayOverlapLanes(dayEvents, minP, maxP) {
    const items = dayEvents
      .map((ev) => {
        const sP = Math.max(minP, Number(ev.startPeriod) || minP);
        const eP = Math.min(maxP, Math.max(sP, Number(ev.endPeriod) || sP));
        return { ev, sP, eP, lane: 0, laneCount: 1 };
      })
      .sort((a, b) => a.sP - b.sP || b.eP - a.eP);

    // Group connected overlapping clusters and assign side-by-side lanes
    let cluster = [];
    let clusterEnd = -1;
    const finalizeCluster = (grp) => {
      if (grp.length === 0) return;
      const laneEnds = [];
      for (const item of grp) {
        let assigned = -1;
        for (let l = 0; l < laneEnds.length; l += 1) {
          if (item.sP > laneEnds[l]) {
            assigned = l;
            laneEnds[l] = item.eP;
            break;
          }
        }
        if (assigned === -1) {
          assigned = laneEnds.length;
          laneEnds.push(item.eP);
        }
        item.lane = assigned;
      }
      const total = Math.max(1, laneEnds.length);
      for (const item of grp) item.laneCount = total;
    };

    for (const item of items) {
      if (cluster.length === 0 || item.sP <= clusterEnd) {
        cluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.eP);
      } else {
        finalizeCluster(cluster);
        cluster = [item];
        clusterEnd = item.eP;
      }
    }
    finalizeCluster(cluster);
    return items;
  }

  function renderGcalTimetableCard(timetable) {
    const days = [2, 3, 4, 5, 6, 7];
    const dayNames = { 2: 'T2', 3: 'T3', 4: 'T4', 5: 'T5', 6: 'T6', 7: 'T7' };
    const jsDay = new Date().getDay();
    const todayBkDay = jsDay === 0 ? 8 : jsDay + 1;

    const meta = getTimetableWeekMeta(timetable);
    const shownSlots = meta.filteredSlots;
    const isAllWeeks = meta.resolvedWeek === 'all';
    const isCurrentWeek = !isAllWeeks && Number(meta.resolvedWeek) === meta.currentWeek;

    const periodsUsed = shownSlots.flatMap((c) => [Number(c.startPeriod) || 2, Number(c.endPeriod) || 4]);
    const minP = periodsUsed.length ? Math.max(1, Math.min(2, ...periodsUsed)) : 2;
    const maxP = periodsUsed.length ? Math.min(16, Math.max(12, ...periodsUsed)) : 12;
    const totalRows = maxP - minP + 1;
    const rowHeight = 42;

    const now = new Date();
    const nowHourFloat = now.getHours() + now.getMinutes() / 60;
    const startHour = 5 + minP;
    const endHour = 5 + maxP + 1;
    const showNowLine = (isCurrentWeek || isAllWeeks) && nowHourFloat >= startHour && nowHourFloat <= endHour && todayBkDay >= 2 && todayBkDay <= 7;
    const nowTopPx = (nowHourFloat - startHour) * rowHeight;

    const selectedEvent = shownSlots.find((c) => String(c.id || `${c.courseCode}-${c.day}-${c.startPeriod}`) === ui.selectedTtId) || null;

    const weekIdx = isAllWeeks ? -1 : meta.fullRange.indexOf(Number(meta.resolvedWeek));
    const hasPrev = !isAllWeeks && weekIdx > 0;
    const hasNext = !isAllWeeks && weekIdx >= 0 && weekIdx < meta.fullRange.length - 1;
    const activeWeekHeaderLabel = isAllWeeks
      ? `Tất cả các tuần (${shownSlots.length} buổi)`
      : `Tuần ${meta.resolvedWeek} (${getIsoWeekDateRange(Number(meta.resolvedWeek), inferWeekYear(Number(meta.resolvedWeek), timetable)).startStr} – ${getIsoWeekDateRange(Number(meta.resolvedWeek), inferWeekYear(Number(meta.resolvedWeek), timetable)).endStr})`;

    return `
      <div class="planner-reveal-panel gcal-card">
        <div class="planner-card-head">
          <div>
            <h3>Lịch học · ${esc(activeWeekHeaderLabel)}</h3>
          </div>
          <div class="planner-btn-row">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.timetableView === 'calendar' ? 'active' : ''} btn-tt-view" data-view="calendar">Lịch tuần</button>
              <button type="button" class="seg-btn ${ui.timetableView === 'list' ? 'active' : ''} btn-tt-view" data-view="list">Danh sách</button>
            </div>
            <button type="button" class="ghost-btn small-btn" id="btn-open-stinfo-watch">Đọc TKB</button>
            <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
          </div>
        </div>

        ${meta.hasWeekData ? `
          <div class="gcal-week-nav">
            <div class="gcal-week-stepper">
              <button type="button" class="ghost-btn small-btn" id="btn-tt-prev-week" ${hasPrev ? '' : 'disabled'} title="Tuần trước">‹</button>
              <select id="tt-week-select" class="split-select">
                ${meta.fullRange.map((w) => {
                  const rng = getIsoWeekDateRange(w, inferWeekYear(w, timetable));
                  const cnt = meta.validSlots.filter((s) => isSlotActiveInWeek(s, w)).length;
                  const mark = w === meta.currentWeek ? ' ★' : '';
                  return `<option value="${w}" ${!isAllWeeks && Number(meta.resolvedWeek) === w ? 'selected' : ''}>Tuần ${w} (${rng.startStr}–${rng.endStr}) · ${cnt} buổi${mark}</option>`;
                }).join('')}
                <option value="all" ${isAllWeeks ? 'selected' : ''}>Tất cả các tuần (${meta.validSlots.length} buổi)</option>
              </select>
              <button type="button" class="ghost-btn small-btn" id="btn-tt-next-week" ${hasNext ? '' : 'disabled'} title="Tuần sau">›</button>
            </div>
            <div class="planner-btn-row">
              ${!isCurrentWeek && meta.fullRange.includes(meta.currentWeek)
                ? `<button type="button" class="secondary-btn small-btn" id="btn-tt-today-week" data-week="${meta.currentWeek}">Tuần này (T${meta.currentWeek})</button>`
                : ''}
              <button type="button" class="ghost-btn small-btn ${isAllWeeks ? 'active-chip' : ''}" id="btn-tt-toggle-all">${isAllWeeks ? '✓ Đang xem tất cả' : 'Xem tất cả tuần'}</button>
            </div>
          </div>` : ''}

        ${meta.validSlots.length === 0
          ? '<p class="muted">Chưa có TKB. Bấm <strong>Đọc TKB</strong> để mở trang Thông tin SV và đồng bộ.</p>'
          : shownSlots.length === 0
            ? `<div class="gcal-empty-week">🎉 Tuần ${esc(meta.resolvedWeek)} không có lịch học. Bấm <strong>›</strong> để chuyển tuần kế tiếp hoặc chọn <strong>Xem tất cả tuần</strong>.</div>`
            : ui.timetableView === 'list'
              ? `<div class="clean-list">${shownSlots.map((c) => `
                  <div class="clean-list-row">
                    <div class="clean-list-main">
                      <span class="code-mono">${esc(c.courseCode)}</span>
                      <span>${esc(c.courseName || c.name || '')}${c.group ? ` <span class="muted">(${esc(c.group)})</span>` : ''}</span>
                    </div>
                    <div class="clean-list-meta">
                      <span class="clean-badge">Thứ ${c.day} · ${periodStartClock(c.startPeriod)}–${periodEndClock(c.endPeriod)}${c.room ? ` · ${esc(c.room)}` : ''}</span>
                    </div>
                  </div>`).join('')}</div>`
              : `
                <div class="gcal-wrap">
                  <div class="gcal-header-row">
                    <div class="gcal-time-col-head">Giờ</div>
                    ${days.map((d) => `<div class="gcal-day-head ${(isCurrentWeek || isAllWeeks) && d === todayBkDay ? 'today' : ''}">${dayNames[d]}${(isCurrentWeek || isAllWeeks) && d === todayBkDay ? ' · Hôm nay' : ''}</div>`).join('')}
                  </div>
                  <div class="gcal-body" style="height:${totalRows * rowHeight}px;">
                    <div class="gcal-time-axis">
                      ${Array.from({ length: totalRows }, (_, i) => minP + i).map((p) => `
                        <div class="gcal-time-slot" style="height:${rowHeight}px;">
                          <strong>${periodStartClock(p)}</strong>
                          <span>T${p}</span>
                        </div>`).join('')}
                    </div>
                    ${days.map((d) => {
                      const dayEvents = layoutDayOverlapLanes(
                        shownSlots.filter((c) => Number(c.day) === d),
                        minP,
                        maxP
                      );
                      return `
                        <div class="gcal-day-col ${(isCurrentWeek || isAllWeeks) && d === todayBkDay ? 'today' : ''}">
                          ${Array.from({ length: totalRows }, (_, i) => `<div class="gcal-hour-cell" style="height:${rowHeight}px;"></div>`).join('')}
                          ${showNowLine && d === todayBkDay ? `<div class="gcal-now-line" style="top:${nowTopPx.toFixed(1)}px;"><span class="gcal-now-dot"></span></div>` : ''}
                          ${dayEvents.map(({ ev, sP, eP, lane, laneCount }) => {
                            const topPx = (sP - minP) * rowHeight + 2;
                            const heightPx = Math.max(rowHeight - 4, (eP - sP + 1) * rowHeight - 4);
                            const clr = colorForCourse(ev.courseCode);
                            const evId = String(ev.id || `${ev.courseCode}-${ev.day}-${ev.startPeriod}`);
                            const isSel = ui.selectedTtId === evId;
                            const widthPct = 100 / laneCount;
                            const leftPct = lane * widthPct;
                            const horizStyle = laneCount > 1
                              ? `left:calc(${leftPct.toFixed(2)}% + 2px);right:auto;width:calc(${widthPct.toFixed(2)}% - 4px);`
                              : '';
                            return `
                              <button type="button" class="gcal-event ${isSel ? 'selected' : ''}" data-tt-id="${esc(evId)}" style="top:${topPx}px;height:${heightPx}px;${horizStyle}background:${clr.bg};border-left:3px solid ${clr.border};color:${clr.text};">
                                <div class="gcal-ev-top">
                                  <strong>${esc(ev.courseCode)}</strong>
                                  ${ev.room ? `<span class="gcal-ev-room">${esc(ev.room)}</span>` : ''}
                                </div>
                                <div class="gcal-ev-name">${esc(ev.courseName || ev.name || '')}</div>
                                ${heightPx >= 60 ? `<div class="gcal-ev-meta">${periodStartClock(sP)}–${periodEndClock(eP)}${ev.group ? ` · ${esc(ev.group)}` : ''}</div>` : ''}
                              </button>`;
                          }).join('')}
                        </div>`;
                    }).join('')}
                  </div>
                </div>
                ${selectedEvent ? `
                  <div class="gcal-event-detail">
                    <div>
                      <strong>${esc(selectedEvent.courseCode)} — ${esc(selectedEvent.courseName || selectedEvent.name || '')}</strong>
                      <div class="muted" style="margin-top:3px;">
                        Thứ ${selectedEvent.day} · T${selectedEvent.startPeriod}–${selectedEvent.endPeriod} (${periodStartClock(selectedEvent.startPeriod)}–${periodEndClock(selectedEvent.endPeriod)})
                        ${selectedEvent.group ? ` · ${esc(selectedEvent.group)}` : ''}
                        ${selectedEvent.room ? ` · ${esc(selectedEvent.room)}` : ''}
                        ${selectedEvent.lecturer ? ` · ${esc(selectedEvent.lecturer)}` : ''}
                        ${Array.isArray(selectedEvent.weeks) && selectedEvent.weeks.length ? ` · Tuần: ${esc(formatWeeksCompact(selectedEvent.weeks))}` : ''}
                      </div>
                    </div>
                    <button type="button" class="ghost-btn small-btn" id="btn-close-tt-detail">✕</button>
                  </div>` : ''}
              `}
      </div>
    `;
  }

  async function refresh() {
    const payload = await window.mybk.plannerGetState();
    if (payload) {
      ui.data = payload;
      syncMenuStateFromData();
      render();
    }
  }

  function syncMenuStateFromData() {
    if (!ui.data || !ui.data.state) return;
    if (dom.chkMenuAutoSync) {
      dom.chkMenuAutoSync.checked = Boolean(ui.data.state.learningProfile && ui.data.state.learningProfile.autoSyncOnStartup);
    }
  }

  function renderTabs() {
    if (!dom.tabBar) return;
    for (const btn of dom.tabBar.querySelectorAll('.planner-tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tab === ui.activeTab);
    }
  }

  function render() {
    renderTabs();
    syncMenuStateFromData();
    if (!dom.content || !ui.data) return;
    dom.content.classList.remove('tab-enter');
    void dom.content.offsetWidth;
    dom.content.classList.add('tab-enter');
    if (ui.activeTab === 'overview') renderOverview();
    else if (ui.activeTab === 'courses') renderCourses();
    else if (ui.activeTab === 'roadmap') renderRoadmap();
    else if (ui.activeTab === 'dkmh') renderDkmh();
    else if (ui.activeTab === 'reminders') renderReminders();
  }

  // --- TAB 1: TỔNG QUAN (GỌN SẠCH — BẤM VÀO THẺ MỚI BUNG MƯỢT) ---
  function renderOverview() {
    const { state, progress, learningAnalysis } = ui.data;
    const rules = state.customRoadmapRules || {};
    const la = learningAnalysis || {};
    const pct = Math.min(100, Math.round(((progress.completedCredits || 0) / (progress.totalRequired || 132)) * 100));

    const nowMs = Date.now();
    const allDeadlines = Array.isArray(state.deadlines) ? state.deadlines : [];
    const upcomingDeadlines = allDeadlines
      .filter((d) => !d.completed && d.dueAt && new Date(d.dueAt).getTime() >= nowMs)
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
    const pastDeadlines = allDeadlines
      .filter((d) => d.completed || !d.dueAt || new Date(d.dueAt).getTime() < nowMs)
      .sort((a, b) => new Date(b.dueAt || 0).getTime() - new Date(a.dueAt || 0).getTime());
    const shownDeadlines = (ui.deadlineFilter === 'past' ? pastDeadlines : upcomingDeadlines).slice(0, 10);

    const timetable = state.timetable || [];
    const weekMeta = getTimetableWeekMeta(timetable);
    const jsDay = new Date().getDay();
    const todayBkDay = jsDay === 0 ? 8 : jsDay + 1;
    const todayClasses = weekMeta.validSlots.filter((c) => Number(c.day) === todayBkDay && isSlotActiveInWeek(c, weekMeta.currentWeek));
    const thisWeekClasses = weekMeta.filteredSlots;
    const bottlenecks = progress.bottleneckCourses || [];
    const retakeSet = new Set(rules.retakeCodes || []);

    const expandedHtml =
      ui.overviewPanel === 'gpa'
        ? renderGpaInteractiveCard(progress, la)
        : ui.overviewPanel === 'timetable'
          ? renderGcalTimetableCard(timetable)
          : ui.overviewPanel === 'insights'
            ? `
              <div class="planner-reveal-panel">
                <div class="planner-card-head">
                  <h3>Phân tích học tập & Nút cổ chai</h3>
                  <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
                </div>
                <ul class="planner-insights-list">
                  ${(la.insights || ['Đồng bộ bảng điểm để phân tích nhịp học thực tế của bạn.']).map((line) => `<li>${esc(line)}</li>`).join('')}
                </ul>
                ${bottlenecks.length ? `<div class="muted" style="margin-top:10px;font-size:12px;">Môn nút cổ chai cần học sớm: <strong>${bottlenecks.slice(0, 6).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ')}</strong></div>` : ''}
                ${(la.retakeCandidates || []).length > 0 ? `
                  <div class="planner-retake-bar">
                    <span class="muted">Gợi ý cải thiện điểm:</span>
                    <div class="summary-tags">
                      ${la.retakeCandidates.slice(0, 6).map((c) => `
                        <button type="button" class="roadmap-course-chip btn-toggle-retake ${retakeSet.has(c.code) ? 'retake-active' : ''}" data-code="${esc(c.code)}">
                          ${retakeSet.has(c.code) ? '✓ ' : ''}${esc(c.code)} (${c.letter || c.grade10 || 'F'})
                        </button>`).join('')}
                    </div>
                  </div>` : ''}
              </div>`
            : ui.overviewPanel === 'manual'
              ? `
                <div class="planner-reveal-panel">
                  <div class="planner-card-head">
                    <h3>Nhập / Dán dữ liệu thủ công</h3>
                    <button type="button" class="ghost-btn small-btn btn-close-overview-panel">Thu gọn</button>
                  </div>
                  <div class="planner-manual-row">
                    <select id="planner-manual-kind" class="split-select">
                      <option value="transcript">Bảng điểm</option>
                      <option value="dkmh">Danh sách lớp ĐKMH</option>
                    </select>
                    <button type="button" id="btn-planner-manual-import" class="primary-btn small-btn">Nhập dữ liệu</button>
                  </div>
                  <textarea id="planner-manual-text" class="planner-textarea" rows="3" placeholder="Dán bảng điểm hoặc bảng nhóm lớp ĐKMH vào đây..."></textarea>
                </div>`
              : '';

    dom.content.innerHTML = `
      <div class="planner-kpi-strip">
        <button type="button" class="kpi-tile ${ui.overviewPanel === 'insights' ? 'active' : ''}" data-open-panel="insights">
          <div class="kpi-tile-head">
            <span class="kpi-label">Tiến độ</span>
            <span class="kpi-chevron">▾</span>
          </div>
          <strong class="kpi-val">${progress.completedCredits || 0} <small>/ ${progress.totalRequired || 132} TC</small></strong>
          <div class="kpi-bar"><span style="width:${pct}%"></span></div>
        </button>

        <button type="button" class="kpi-tile ${ui.overviewPanel === 'gpa' ? 'active' : ''}" data-open-panel="gpa">
          <div class="kpi-tile-head">
            <span class="kpi-label">GPA tích lũy</span>
            <span class="kpi-chevron">▾</span>
          </div>
          <strong class="kpi-val">${progress.gpa4 != null ? Number(progress.gpa4).toFixed(2) : '—'} <small>/ 4.0</small></strong>
          <span class="kpi-sub">Hệ 10: ${progress.gpa10 != null ? Number(progress.gpa10).toFixed(2) : '—'}</span>
        </button>

        <button type="button" class="kpi-tile ${ui.overviewPanel === 'timetable' ? 'active' : ''}" data-open-panel="timetable">
          <div class="kpi-tile-head">
            <span class="kpi-label">Lịch học</span>
            <span class="kpi-chevron">▾</span>
          </div>
          <strong class="kpi-val">${todayClasses.length > 0 ? `${todayClasses.length} buổi` : `${thisWeekClasses.length} buổi`}</strong>
          <span class="kpi-sub">${todayClasses.length > 0 ? `Hôm nay (Tuần ${weekMeta.currentWeek})` : (weekMeta.resolvedWeek === 'all' ? 'Tất cả tuần' : `Tuần ${weekMeta.resolvedWeek}`)}</span>
        </button>

        <div class="kpi-tile static">
          <div class="kpi-tile-head">
            <span class="kpi-label">Deadline</span>
          </div>
          <strong class="kpi-val">${upcomingDeadlines.length}</strong>
          <span class="kpi-sub">${upcomingDeadlines.length > 0 ? 'Sắp tới hạn' : 'Đang trống'}</span>
        </div>
      </div>

      ${renderTodayClassesStrip(timetable)}

      ${expandedHtml}

      <div class="planner-section-clean">
        <div class="planner-section-head">
          <h3>${ui.deadlineFilter === 'past' ? 'Deadline đã qua' : 'Deadline sắp tới'}</h3>
          <div class="planner-btn-row">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.deadlineFilter === 'upcoming' ? 'active' : ''} btn-dl-filter" data-filter="upcoming">Sắp tới (${upcomingDeadlines.length})</button>
              <button type="button" class="seg-btn ${ui.deadlineFilter === 'past' ? 'active' : ''} btn-dl-filter" data-filter="past">Đã qua (${pastDeadlines.length})</button>
            </div>
            ${pastDeadlines.length > 0 ? '<button type="button" class="ghost-btn small-btn" id="btn-clear-deadlines" title="Xóa các bài đã quá hạn">Dọn cũ</button>' : ''}
          </div>
        </div>
        ${shownDeadlines.length === 0
          ? `<div class="clean-empty">${ui.deadlineFilter === 'past' ? 'Không có bài quá hạn.' : 'Không có deadline sắp tới.'}</div>`
          : `<div class="clean-list">${shownDeadlines.map((d) => {
              const validCode = isValidHcmutCode(d.courseCode) ? d.courseCode : '';
              const subLabel = [d.courseName && d.courseName !== d.title ? d.courseName : '', formatDateShort(d.dueAt)].filter(Boolean).join(' · ');
              const diffHrs = d.dueAt ? (new Date(d.dueAt).getTime() - nowMs) / 3600000 : -1;
              const pillCls = diffHrs < 0 ? 'clean-badge danger' : (diffHrs <= 24 ? 'clean-badge warn' : 'clean-badge');
              return `
                <div class="clean-list-row">
                  <div class="clean-list-main">
                    ${validCode ? `<span class="code-mono">${esc(validCode)}</span>` : ''}
                    <span><strong>${esc(d.title)}</strong>${subLabel ? ` <span class="muted">· ${esc(subLabel)}</span>` : ''}</span>
                  </div>
                  <div class="clean-list-meta">
                    <span class="${pillCls}">${daysLeftLabel(d.dueAt)}</span>
                  </div>
                </div>`;
            }).join('')}</div>`}
      </div>
    `;

    // Today strip opens Timetable directly
    const todayBtn = document.getElementById('btn-today-open-tt');
    if (todayBtn) {
      todayBtn.addEventListener('click', () => {
        ui.overviewPanel = ui.overviewPanel === 'timetable' ? '' : 'timetable';
        if (ui.overviewPanel === 'timetable' && weekMeta.fullRange.includes(weekMeta.currentWeek)) {
          ui.selectedWeek = weekMeta.currentWeek;
        }
        renderOverview();
      });
    }

    // KPI Tile expand/collapse toggle
    dom.content.querySelectorAll('.kpi-tile[data-open-panel]').forEach((tile) => {
      tile.addEventListener('click', () => {
        const panel = tile.dataset.openPanel;
        ui.overviewPanel = ui.overviewPanel === panel ? '' : panel;
        renderOverview();
      });
    });

    dom.content.querySelectorAll('.btn-close-overview-panel').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.overviewPanel = '';
        renderOverview();
      });
    });

    // GPA Chart listeners (per-term curve + cumulative toggle + live smooth slider!)
    const btnToggleCum = document.getElementById('btn-gpa-toggle-cum');
    if (btnToggleCum) {
      btnToggleCum.addEventListener('click', () => {
        ui.gpaShowCumulative = !ui.gpaShowCumulative;
        renderOverview();
      });
    }

    dom.content.querySelectorAll('.btn-gpa-scale').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextScale = btn.dataset.scale;
        if (nextScale !== ui.gpaScale) {
          ui.gpaScale = nextScale;
          ui.gpaSimGrade = nextScale === '4' ? 3.7 : 8.5;
          renderOverview();
        }
      });
    });

    const btnTermEditor = document.getElementById('btn-toggle-term-editor');
    if (btnTermEditor) {
      btnTermEditor.addEventListener('click', () => {
        ui.gpaShowTermEditor = !ui.gpaShowTermEditor;
        renderOverview();
      });
    }

    const btnRetakeSim = document.getElementById('btn-toggle-retake-sim');
    if (btnRetakeSim) {
      btnRetakeSim.addEventListener('click', () => {
        ui.gpaShowRetakeSim = !ui.gpaShowRetakeSim;
        renderOverview();
      });
    }
    const selRetakeCourse = document.getElementById('sel-retake-course');
    if (selRetakeCourse) {
      selRetakeCourse.addEventListener('change', () => {
        const code = selRetakeCourse.value;
        if (!code) return;
        ui.retakeOverrides = ui.retakeOverrides || {};
        if (ui.retakeOverrides[code] === undefined) ui.retakeOverrides[code] = 8.5;
        renderOverview();
      });
    }
    const btnRetakeReset = document.getElementById('btn-retake-reset');
    if (btnRetakeReset) {
      btnRetakeReset.addEventListener('click', () => {
        ui.retakeOverrides = {};
        renderOverview();
      });
    }
    dom.content.querySelectorAll('.inp-retake-grade').forEach((inp) => {
      inp.addEventListener('change', () => {
        const code = inp.dataset.code;
        const val = Math.max(0, Math.min(10, Number(inp.value) || 0));
        ui.retakeOverrides = ui.retakeOverrides || {};
        ui.retakeOverrides[code] = val;
        renderOverview();
      });
    });
    dom.content.querySelectorAll('.btn-retake-remove').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (ui.retakeOverrides) delete ui.retakeOverrides[btn.dataset.code];
        renderOverview();
      });
    });

    dom.content.querySelectorAll('.sel-assign-course-sem').forEach((sel) => {
      sel.addEventListener('change', async () => {
        if (!sel.value) return;
        const res = await window.mybk.plannerUpdateCourse(sel.dataset.code, { semesterTaken: sel.value });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã gán ${sel.dataset.code} vào ${sel.value}`, 'success');
          renderOverview();
        }
      });
    });

    const tooltip = document.getElementById('gpa-chart-tooltip');
    const guideLine = document.getElementById('gpa-hover-guide');
    dom.content.querySelectorAll('.gpa-point-group').forEach((el) => {
      el.addEventListener('mouseenter', (e) => {
        if (guideLine && el.dataset.x) {
          guideLine.setAttribute('x1', el.dataset.x);
          guideLine.setAttribute('x2', el.dataset.x);
          guideLine.setAttribute('opacity', '1');
        }
        if (!tooltip) return;
        const { label, term, cum, tc } = el.dataset;
        tooltip.innerHTML = `<strong>${esc(label)}</strong> · GPA kỳ <strong>${esc(term)}</strong> · Tích lũy <strong>${esc(cum)}</strong> (${esc(tc)} TC)`;
        tooltip.classList.remove('hidden');
        const rect = el.closest('.gpa-svg-wrap').getBoundingClientRect();
        const x = Math.max(8, Math.min(rect.width - 260, e.clientX - rect.left - 90));
        const y = Math.max(6, e.clientY - rect.top - 42);
        tooltip.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      });
      el.addEventListener('mouseleave', () => {
        if (guideLine) guideLine.setAttribute('opacity', '0');
        if (tooltip) tooltip.classList.add('hidden');
      });
      el.addEventListener('click', () => {
        if (el.dataset.sim === '1' || el.dataset.termId === 'CURRENT') return;
        ui.gpaSelectedTerm = ui.gpaSelectedTerm === el.dataset.termId ? '' : el.dataset.termId;
        renderOverview();
      });
    });

    const closeGpaDrawer = document.getElementById('btn-close-gpa-drawer');
    if (closeGpaDrawer) {
      closeGpaDrawer.addEventListener('click', () => {
        ui.gpaSelectedTerm = '';
        renderOverview();
      });
    }

    const simTcInput = document.getElementById('gpa-sim-tc');
    const simGradeInput = document.getElementById('gpa-sim-grade');
    if (simTcInput) {
      simTcInput.addEventListener('input', () => {
        ui.gpaSimCredits = Number(simTcInput.value) || 16;
        updateGpaChartInPlace();
      });
    }
    if (simGradeInput) {
      simGradeInput.addEventListener('input', () => {
        ui.gpaSimGrade = Number(simGradeInput.value);
        updateGpaChartInPlace();
      });
    }

    // Weekly Timetable navigation listeners
    const weekSelect = document.getElementById('tt-week-select');
    if (weekSelect) {
      weekSelect.addEventListener('change', () => {
        ui.selectedWeek = weekSelect.value === 'all' ? 'all' : Number(weekSelect.value);
        ui.selectedTtId = '';
        renderOverview();
      });
    }
    const prevWeekBtn = document.getElementById('btn-tt-prev-week');
    if (prevWeekBtn) {
      prevWeekBtn.addEventListener('click', () => {
        const idx = weekMeta.fullRange.indexOf(Number(weekMeta.resolvedWeek));
        if (idx > 0) {
          ui.selectedWeek = weekMeta.fullRange[idx - 1];
          ui.selectedTtId = '';
          renderOverview();
        }
      });
    }
    const nextWeekBtn = document.getElementById('btn-tt-next-week');
    if (nextWeekBtn) {
      nextWeekBtn.addEventListener('click', () => {
        const idx = weekMeta.fullRange.indexOf(Number(weekMeta.resolvedWeek));
        if (idx >= 0 && idx < weekMeta.fullRange.length - 1) {
          ui.selectedWeek = weekMeta.fullRange[idx + 1];
          ui.selectedTtId = '';
          renderOverview();
        }
      });
    }
    const todayWeekBtn = document.getElementById('btn-tt-today-week');
    if (todayWeekBtn) {
      todayWeekBtn.addEventListener('click', () => {
        ui.selectedWeek = Number(todayWeekBtn.dataset.week);
        ui.selectedTtId = '';
        renderOverview();
      });
    }
    const toggleAllBtn = document.getElementById('btn-tt-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', () => {
        if (weekMeta.resolvedWeek === 'all') {
          ui.selectedWeek = weekMeta.fullRange.includes(weekMeta.currentWeek)
            ? weekMeta.currentWeek
            : (weekMeta.activeWeeks[0] || 'all');
        } else {
          ui.selectedWeek = 'all';
        }
        ui.selectedTtId = '';
        renderOverview();
      });
    }

    dom.content.querySelectorAll('.btn-tt-view').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.timetableView = btn.dataset.view;
        renderOverview();
      });
    });

    dom.content.querySelectorAll('.gcal-event').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedTtId = ui.selectedTtId === btn.dataset.ttId ? '' : btn.dataset.ttId;
        renderOverview();
      });
    });

    const closeTtDetail = document.getElementById('btn-close-tt-detail');
    if (closeTtDetail) {
      closeTtDetail.addEventListener('click', () => {
        ui.selectedTtId = '';
        renderOverview();
      });
    }

    dom.content.querySelectorAll('.btn-dl-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.deadlineFilter = btn.dataset.filter;
        renderOverview();
      });
    });

    const btnClearDl = document.getElementById('btn-clear-deadlines');
    if (btnClearDl) {
      btnClearDl.addEventListener('click', async () => {
        const res = await window.mybk.plannerClearDeadlines('past');
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã dọn các bài quá hạn.', 'success');
          renderOverview();
        }
      });
    }

    const btnOpenWatch = document.getElementById('btn-open-stinfo-watch');
    if (btnOpenWatch) {
      btnOpenWatch.addEventListener('click', () => toggleSyncWindow(true));
    }

    dom.content.querySelectorAll('.btn-toggle-retake').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const code = btn.dataset.code;
        const res = await window.mybk.plannerUpdateRoadmapRules({ toggleRetakeCode: code });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã cập nhật học cải thiện ${code}`, 'success');
          renderOverview();
        }
      });
    });

    const btnImport = document.getElementById('btn-planner-manual-import');
    if (btnImport) {
      btnImport.addEventListener('click', async () => {
        const kind = document.getElementById('planner-manual-kind').value;
        const text = document.getElementById('planner-manual-text').value;
        if (!text.trim()) {
          showToast('Hãy dán dữ liệu trước.', 'warning');
          return;
        }
        const res = await window.mybk.plannerImportManual(kind, text);
        if (res.ok) {
          ui.data = res.data;
          ui.overviewPanel = '';
          showToast('Đã nhập dữ liệu thành công!', 'success');
          render();
        } else {
          showToast(res.error || 'Không thể phân tích dữ liệu.', 'error');
        }
      });
    }
  }

  // --- TAB 2: TÓM TẮT MÔN HỌC (2-CỘT MASTER-DETAIL THEO TÌNH TRẠNG HỌC THẬT) ---
  function resolveCredits(...candidates) {
    for (const c of candidates) {
      if (c !== null && c !== undefined && c !== '' && Number.isFinite(Number(c))) {
        return Number(c);
      }
    }
    return 3;
  }

  function cleanUiCourseName(rawName) {
    let n = String(rawName || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
    n = n.replace(/^Course\s*name\s*:?\s*/i, '').trim();
    if (!n) return '';
    const codeMatch = n.match(/\(([A-Z]{2}\d{4})\)/i);
    if (codeMatch) {
      const firstIdx = n.indexOf(codeMatch[0]);
      const secondIdx = n.indexOf(codeMatch[0], firstIdx + codeMatch[0].length);
      if (secondIdx > firstIdx + 6) {
        const prefixBeforeCode = n.slice(0, firstIdx).trim();
        if (prefixBeforeCode.length >= 4) {
          const dupStart = n.indexOf(prefixBeforeCode, firstIdx + 1);
          if (dupStart > firstIdx) {
            n = n.slice(0, dupStart).trim();
          }
        }
      }
    }
    if (n.length >= 40) {
      const probe = n.slice(0, 22).trim();
      if (probe.length >= 16) {
        const dupIdx = n.indexOf(probe, 22);
        if (dupIdx > 22) n = n.slice(0, dupIdx).trim();
      }
    }
    return n.replace(/\s*(?:\.{3}|…)\s*$/, '').trim();
  }

  function inferUiCredits(code, name, recCredits, catCredits) {
    if (catCredits != null && Number(catCredits) > 0 && (recCredits == null || recCredits === '' || Number(recCredits) <= 0)) {
      return Number(catCredits);
    }
    if (recCredits != null && recCredits !== '' && Number.isFinite(Number(recCredits))) {
      const num = Number(recCredits);
      if (num > 0) return num;
      if (/^(PE|MI|SA|SK)\d/i.test(code)) return 0;
    }
    if (/^(PE|MI|SA|SK)\d/i.test(code)) return 0;
    if (/(?:\(lab\)|thí\s*nghiệm|thực\s*hành)/i.test(String(name || ''))) return 1;
    if (catCredits != null && Number.isFinite(Number(catCredits))) return Number(catCredits);
    return 3;
  }

  function buildMergedCourseList() {
    const { state, curriculum } = ui.data;
    const coursesMap = state.courses || {};
    const lmsCourses = Array.isArray(state.lmsCourses) ? state.lmsCourses : [];
    const timetable = Array.isArray(state.timetable) ? state.timetable : [];
    const catalogList = Array.isArray(curriculum.courses) ? curriculum.courses : [];
    const catalogByCode = new Map(catalogList.map((c) => [c.code, c]));

    const merged = new Map();

    // 1. Add all real courses from transcript/state.courses (including non-curriculum & 0-credit courses)
    for (const [code, rec] of Object.entries(coursesMap)) {
      if (!rec || typeof rec !== 'object') continue;
      const cat = catalogByCode.get(code);
      const cleanName = cleanUiCourseName(rec.name || '');
      const displayName = (cat && cat.name && (!cleanName || cleanName === code || /_[A-Z0-9]{2,}/.test(cleanName)))
        ? cat.name
        : (cleanName || (cat && cat.name) || code);
      const semTag = rec.semesterTaken || rec.semester || (cat && cat.semester) || 'Ngoài khung';
      merged.set(code, {
        code,
        name: displayName,
        credits: inferUiCredits(code, displayName, rec.credits, cat && cat.credits),
        semester: semTag,
        status: rec.status || 'not_started',
        grade10: rec.grade10 ?? null,
        letter: rec.letter || '',
        prerequisites: (cat && cat.prerequisites) || [],
        inCatalog: Boolean(cat),
        lms: null,
      });
    }

    // 2. Merge active BK-LMS courses
    for (const lc of lmsCourses) {
      const code = String(lc.courseCode || lc.code || '').toUpperCase();
      if (!isValidHcmutCode(code)) continue;
      const cat = catalogByCode.get(code);
      const prev = merged.get(code);
      const cleanLmsName = cleanUiCourseName(lc.name || '');
      const prevRealName = prev && prev.name && prev.name !== code ? cleanUiCourseName(prev.name) : '';
      const displayName = (cat && cat.name) || (prevRealName && !/_[A-Z0-9]{2,}/.test(prevRealName) ? prevRealName : '') || cleanLmsName || prevRealName || code;
      const prevRealSem = prev && prev.semester && prev.semester !== 'Ngoài khung' ? prev.semester : '';
      merged.set(code, {
        code,
        name: displayName,
        credits: inferUiCredits(code, displayName, prev && prev.credits, cat && cat.credits),
        semester: lc.semester || prevRealSem || (cat && cat.semester) || 'Kỳ này',
        status: (prev && prev.status === 'completed') ? 'completed' : 'in_progress',
        grade10: prev ? prev.grade10 : null,
        letter: prev ? prev.letter : '',
        prerequisites: (cat && cat.prerequisites) || [],
        inCatalog: Boolean(cat),
        lms: { ...lc, name: cleanLmsName || lc.name },
      });
    }

    // 3. Merge active Timetable courses
    for (const tt of timetable) {
      const code = String(tt.courseCode || tt.code || '').toUpperCase();
      if (!isValidHcmutCode(code)) continue;
      const cat = catalogByCode.get(code);
      const prev = merged.get(code);
      if (!prev) {
        const displayName = (cat && cat.name) || cleanUiCourseName(tt.courseName || tt.name || '') || code;
        merged.set(code, {
          code,
          name: displayName,
          credits: inferUiCredits(code, displayName, null, cat && cat.credits),
          semester: tt.semester || (cat && cat.semester) || 'Kỳ này',
          status: 'in_progress',
          grade10: null,
          letter: '',
          prerequisites: (cat && cat.prerequisites) || [],
          inCatalog: Boolean(cat),
          lms: null,
        });
      }
    }

    // 4. Add remaining catalog courses for 'catalog' filter
    for (const cat of catalogList) {
      if (!merged.has(cat.code)) {
        merged.set(cat.code, {
          code: cat.code,
          name: cat.name,
          credits: resolveCredits(cat.credits, 3),
          semester: cat.semester,
          status: 'not_started',
          grade10: null,
          letter: '',
          prerequisites: cat.prerequisites || [],
          inCatalog: true,
          lms: null,
        });
      }
    }

    return Array.from(merged.values());
  }

  function renderCourses() {
    const { state } = ui.data;
    const summaries = state.summaries || {};
    const allDeadlines = Array.isArray(state.deadlines) ? state.deadlines : [];
    const rawAllCourses = buildMergedCourseList();

    // Detect if student has already passed at least 1 PE1 (Học phần 1) or PE2 (Học phần 2) course
    const isPe1 = (c) => /^PE1\d{3}$/i.test(c.code) || (/^PE\d{4}$/i.test(c.code) && /học\s*phần\s*1/i.test(c.name || ''));
    const isPe2 = (c) => /^PE2\d{3}$/i.test(c.code) || (/^PE\d{4}$/i.test(c.code) && /học\s*phần\s*2/i.test(c.name || ''));
    const hasPassedPe1 = rawAllCourses.some((c) => isPe1(c) && c.status === 'completed');
    const hasPassedPe2 = rawAllCourses.some((c) => isPe2(c) && c.status === 'completed');

    let hiddenPeCount = 0;
    const allCourses = rawAllCourses.filter((c) => {
      const redundantPe =
        c.status !== 'completed' &&
        ((hasPassedPe1 && isPe1(c)) || (hasPassedPe2 && isPe2(c)));
      if (redundantPe && !ui.showHiddenPe) {
        hiddenPeCount += 1;
        return false;
      }
      return true;
    });

    const inProgList = allCourses.filter((c) => c.status === 'in_progress');
    const compList = allCourses.filter((c) => c.status === 'completed' || c.status === 'failed');
    const mineList = allCourses.filter((c) => c.status !== 'not_started');

    // Auto fallback to catalog only on first load if student has 0 synced courses yet
    if (!ui.courseFilterUserSet && ui.courseFilter === 'mine' && mineList.length === 0) {
      ui.courseFilter = 'catalog';
    }

    const statusBadge = (c) => {
      if (c.status === 'in_progress') return '<span class="course-st-badge st-active">Đang học</span>';
      if (c.status === 'completed') return `<span class="course-st-badge st-done">Đã qua${c.grade10 != null ? ` · ${c.grade10}` : ''}</span>`;
      if (c.status === 'failed') return '<span class="course-st-badge st-fail">Học lại</span>';
      return '<span class="course-st-badge st-none">Chưa học</span>';
    };

    dom.content.innerHTML = `
      <div class="planner-filter-bar">
        <div class="semester-pills">
          <button type="button" class="semester-pill${ui.courseFilter === 'in_progress' ? ' active' : ''}" data-cfilter="in_progress">🔥 Đang học (${inProgList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'completed' ? ' active' : ''}" data-cfilter="completed">✅ Đã học (${compList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'mine' ? ' active' : ''}" data-cfilter="mine">📚 Của tôi (${mineList.length})</button>
          <button type="button" class="semester-pill${ui.courseFilter === 'catalog' ? ' active' : ''}" data-cfilter="catalog">📖 Toàn bộ CTĐT (${allCourses.length})</button>
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          ${(hiddenPeCount > 0 || ui.showHiddenPe) ? `<button type="button" id="btn-toggle-hidden-pe" class="clean-link-btn">${ui.showHiddenPe ? 'Ẩn môn TDTT đã đủ' : `Hiện ${hiddenPeCount} môn TDTT đã ẩn`}</button>` : ''}
          <input type="search" id="planner-course-search" class="subject-search-input" value="${esc(ui.courseSearch)}" placeholder="Tìm mã hoặc tên môn..." />
        </div>
      </div>

      <div class="course-master-detail">
        <div class="course-master-list" id="planner-course-master-list"></div>
        <div class="course-detail-pane" id="planner-course-detail-pane"></div>
      </div>
    `;

    const btnTogglePe = document.getElementById('btn-toggle-hidden-pe');
    if (btnTogglePe) {
      btnTogglePe.addEventListener('click', () => {
        ui.showHiddenPe = !ui.showHiddenPe;
        renderCourses();
      });
    }

    const renderMasterAndDetail = () => {
      const listEl = document.getElementById('planner-course-master-list');
      const detailEl = document.getElementById('planner-course-detail-pane');
      if (!listEl || !detailEl) return;

      const q = ui.courseSearch.trim().toLowerCase();
      const baseList =
        ui.courseFilter === 'in_progress'
          ? inProgList
          : ui.courseFilter === 'completed'
            ? compList
            : ui.courseFilter === 'mine'
              ? mineList
              : allCourses;

      const filtered = baseList.filter((c) => {
        if (!q) return true;
        return `${c.code} ${c.name} ${c.semester}`.toLowerCase().includes(q);
      });

      const activeCourse = filtered.find((c) => c.code === ui.selectedCourseCode) || filtered[0] || null;
      if (activeCourse) ui.selectedCourseCode = activeCourse.code;

      listEl.innerHTML = filtered.length === 0
        ? '<div class="muted" style="padding:16px;">Chưa có môn nào trong mục này. Hãy bấm <strong>⚡ Đồng bộ nhanh</strong> hoặc chuyển sang tab <em>Toàn bộ CTĐT</em>.</div>'
        : filtered.map((c) => `
            <button type="button" class="course-list-item${activeCourse && activeCourse.code === c.code ? ' active' : ''}" data-code="${esc(c.code)}">
              <div class="course-list-item-top">
                <span class="course-code-badge">${esc(c.code)}</span>
                ${statusBadge(c)}
              </div>
              <div class="course-list-item-name">${esc(c.name)}</div>
              <div class="muted" style="font-size:11px;">${c.credits} TC · ${esc(c.semester)}${summaries[c.code] ? ' · ✨ Đã có tóm tắt AI' : ''}</div>
            </button>`).join('');

      const activeSum = activeCourse ? summaries[activeCourse.code] : null;
      const activeDeadlines = activeCourse
        ? allDeadlines.filter((d) => d.courseCode === activeCourse.code && !d.completed).slice(0, 5)
        : [];

      detailEl.innerHTML = activeCourse ? `
        <div class="course-detail-head">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
              <span class="course-code-badge">${esc(activeCourse.code)}</span>
              ${statusBadge(activeCourse)}
              ${!activeCourse.inCatalog ? '<span class="planner-pill">Môn ngoài khung CTĐT</span>' : ''}
            </div>
            <h2 style="margin:0;font-size:18px;">${esc(activeCourse.name)}</h2>
            <div class="muted" style="margin-top:4px;">${activeCourse.credits} tín chỉ · ${esc(activeCourse.semester)}${activeCourse.prerequisites.length ? ` · Điều kiện: ${activeCourse.prerequisites.map((p) => `${p.code} (${p.type})`).join(', ')}` : ''}</div>
          </div>
          <div class="planner-btn-row">
            <select class="split-select" id="detail-course-status" data-code="${esc(activeCourse.code)}">
              <option value="not_started" ${activeCourse.status === 'not_started' ? 'selected' : ''}>Chưa học</option>
              <option value="in_progress" ${activeCourse.status === 'in_progress' ? 'selected' : ''}>Đang học</option>
              <option value="completed" ${activeCourse.status === 'completed' ? 'selected' : ''}>Đã qua${activeCourse.grade10 != null ? ` (${activeCourse.grade10})` : ''}</option>
              <option value="failed" ${activeCourse.status === 'failed' ? 'selected' : ''}>Chưa đạt / Học lại</option>
            </select>
            <button type="button" class="primary-btn small-btn" id="btn-detail-sum-course" data-code="${esc(activeCourse.code)}">✨ ${activeSum ? 'Cập nhật tóm tắt AI' : 'Tóm tắt môn bằng AI'}</button>
          </div>
        </div>

        ${activeDeadlines.length > 0 ? `
          <div class="course-detail-section">
            <h4>⏰ Deadline sắp tới trên BK-LMS</h4>
            <div class="planner-list">
              ${activeDeadlines.map((d) => `
                <div class="planner-list-row">
                  <span>${esc(d.title)}</span>
                  <span class="planner-pill">${formatDateShort(d.dueAt)} · ${daysLeftLabel(d.dueAt)}</span>
                </div>`).join('')}
            </div>
          </div>` : ''}

        ${activeCourse.lms && Array.isArray(activeCourse.lms.sections) && activeCourse.lms.sections.length > 0 ? `
          <div class="course-detail-section">
            <h4>📂 Nội dung thực tế từ BK-LMS (${activeCourse.lms.sections.length} tuần/chương)</h4>
            <div class="summary-tags">
              ${activeCourse.lms.sections.slice(0, 10).map((sec) => `<span>${esc(sec.title)}</span>`).join('')}
            </div>
          </div>` : ''}

        <div class="course-detail-section">
          <h4>✨ Tóm tắt cốt lõi & Mẹo học tập (AI)</h4>
          ${activeSum ? `
            <div class="course-summary-rich">
              ${activeSum.difficulty ? `<div class="muted" style="margin-bottom:6px;">Độ khó: <strong>${esc(activeSum.difficulty)}</strong></div>` : ''}
              <p class="course-summary-overview">${esc(activeSum.overview || '')}</p>
              ${Array.isArray(activeSum.keyTopics) && activeSum.keyTopics.length ? `
                <div style="margin-top:10px;">
                  <div class="muted" style="margin-bottom:6px;">Chủ đề trọng tâm:</div>
                  <div class="summary-tags">${activeSum.keyTopics.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
                </div>` : ''}
              ${Array.isArray(activeSum.studyTips) && activeSum.studyTips.length ? `
                <div style="margin-top:12px;">
                  <div class="muted" style="margin-bottom:6px;">💡 Mẹo học & ôn thi:</div>
                  <ul class="planner-insights-list">${activeSum.studyTips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>
                </div>` : ''}
            </div>` : '<p class="muted">Chưa có tóm tắt AI cho môn này. Bấm nút <strong>✨ Tóm tắt môn bằng AI</strong> ở góc trên để tạo tóm tắt theo nội dung BK-LMS và đề cương môn học.</p>'}
        </div>
      ` : '<p class="muted">Chọn một môn học ở cột bên trái để xem chi tiết.</p>';

      listEl.querySelectorAll('.course-list-item').forEach((btn) => {
        btn.addEventListener('click', () => {
          ui.selectedCourseCode = btn.dataset.code;
          renderMasterAndDetail();
        });
      });

      const statusSel = document.getElementById('detail-course-status');
      if (statusSel) {
        statusSel.addEventListener('change', async () => {
          const res = await window.mybk.plannerUpdateCourse(statusSel.dataset.code, { status: statusSel.value });
          if (res && res.ok) {
            ui.data = res.data;
            showToast(`Đã cập nhật trạng thái ${statusSel.dataset.code}`, 'success');
            renderCourses();
          } else {
            showToast((res && res.error) || 'Không thể cập nhật môn học.', 'error');
          }
        });
      }

      const sumBtn = document.getElementById('btn-detail-sum-course');
      if (sumBtn) {
        sumBtn.addEventListener('click', async () => {
          const origLabel = sumBtn.textContent;
          sumBtn.disabled = true;
          sumBtn.textContent = '✨ Đang tóm tắt...';
          const res = await window.mybk.plannerSummarizeCourse(sumBtn.dataset.code, []);
          if (res && res.ok) {
            ui.data = res.data;
            showToast(`Đã lưu tóm tắt AI cho ${sumBtn.dataset.code}!`, 'success');
            renderCourses();
          } else {
            sumBtn.disabled = false;
            sumBtn.textContent = origLabel;
            showToast((res && res.error) || 'Không thể tóm tắt môn học.', 'error');
          }
        });
      }
    };

    renderMasterAndDetail();

    dom.content.querySelectorAll('[data-cfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.courseFilterUserSet = true;
        ui.courseFilter = btn.dataset.cfilter;
        renderCourses();
      });
    });

    const searchEl = document.getElementById('planner-course-search');
    if (searchEl) {
      searchEl.addEventListener('input', () => {
        ui.courseSearch = searchEl.value;
        renderMasterAndDetail();
      });
    }
  }

  // --- TAB 3: LỘ TRÌNH CÁ NHÂN (TOOLBAR GỌN + DRAWER TÙY CHỈNH & KHO MÔN ẨN/HIỆN) ---
  function renderRoadmap() {
    const { state, curriculum, progress, personalizedPlan } = ui.data;
    const roadmap = state.roadmap;
    const lp = state.learningProfile || {};
    const rules = state.customRoadmapRules || {};
    const tracksRaw = curriculum.tracks || [];
    const trackList = Array.isArray(tracksRaw)
      ? tracksRaw
      : Object.entries(tracksRaw).map(([id, v]) => ({ id, ...(v || {}) }));
    const activeTrackId = (roadmap && roadmap.track) || (personalizedPlan && personalizedPlan.track) || 'balanced';
    const bottlenecks = progress.bottleneckCourses || [];
    const plan = personalizedPlan || { semesters: [], warnings: [], pinWarnings: [], dockCompulsory: [], electiveCatalog: {} };
    const activeMode = plan.mode || lp.roadmapMode || 'ai';
    const startSem = plan.startSemester || lp.startSemester || 'HK252';
    const semLabels = (plan.semesters || []).map((s) => s.semester);
    const dockComp = Array.isArray(plan.dockCompulsory) ? plan.dockCompulsory : [];
    const elecCat = plan.electiveCatalog || {};

    const startSemOptions = ['HK242', 'HK243', 'HK251', 'HK252', 'HK253', 'HK261', 'HK262', 'HK263', 'HK271', 'HK272', 'HK273', 'HK281'];
    if (!startSemOptions.includes(startSem)) startSemOptions.unshift(startSem);

    const existingIds = new Set((plan.semesters || []).map((s) => String(s.id || s.semester).slice(0, 5).toUpperCase()));
    const allMainChoices = [];
    const allSummerChoices = [];
    for (let y = 25; y <= 31; y += 1) {
      allMainChoices.push(`HK${y}1`, `HK${y}2`);
      allSummerChoices.push(`HK${y}3`);
    }
    const availMain = allMainChoices.filter((id) => !existingIds.has(id));
    const availSummer = allSummerChoices.filter((id) => !existingIds.has(id));
    const totalPlannedTc = (plan.semesters || []).reduce((s, x) => s + (x.totalCredits || 0), 0);

    const renderElectiveGroup = (grp) => {
      if (!grp) return '';
      const totalCovered = (grp.completedCredits || 0) + (grp.inProgressCredits || 0) + (grp.plannedCredits || 0);
      return `
        <div class="elective-group-box">
          <div class="elective-group-head">
            <strong>${esc(grp.label)}</strong>
            <span class="clean-badge">${totalCovered} / ${grp.requiredCredits || 0} TC</span>
          </div>
          <div class="dock-chips-grid">
            ${(grp.courses || []).length === 0
              ? '<span class="muted" style="font-size:12px;">Chưa có môn — thêm trong ⚙️ Tùy chỉnh.</span>'
              : grp.courses.map((c) => {
                  const isDone = c.status === 'completed' || c.status === 'in_progress';
                  const isPlanned = c.status === 'planned';
                  const cls = isDone ? 'elec-done' : (isPlanned ? 'elec-planned' : 'elec-avail');
                  const icon = c.status === 'completed' ? '✅ ' : (c.status === 'in_progress' ? '🔥 ' : (isPlanned ? '📌 ' : '➕ '));
                  return `
                    <button type="button" ${!isDone ? 'draggable="true"' : ''} class="roadmap-course-chip dock-chip ${cls} ${!isDone ? 'btn-pin-course' : ''}" data-code="${esc(c.code)}" data-from-dock="1" ${isDone ? 'disabled' : ''} title="${esc(c.name)} (${c.credits} TC)">
                      <span class="chip-code">${icon}${esc(c.code)}</span>
                      <span class="chip-name">${esc(c.name)}</span>
                      <span class="chip-tc">${c.credits}TC</span>
                    </button>`;
                }).join('')}
          </div>
        </div>`;
    };

    const settingsDrawerHtml = ui.roadmapDrawer === 'settings' ? `
      <div class="planner-reveal-panel roadmap-drawer-panel">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>⚙️ Tùy chỉnh phong cách học & Kỳ học</h3>
            <div class="planner-btn-row">
              <button type="button" id="btn-save-learning-profile" class="primary-btn small-btn">Lưu & Tối ưu</button>
              <button type="button" id="btn-reset-roadmap" class="ghost-btn small-btn" title="Đặt lại các môn tự ghim">Đặt lại</button>
              <button type="button" class="ghost-btn small-btn btn-close-roadmap-drawer" aria-label="Đóng">✕</button>
            </div>
          </div>

          <div class="learning-profile-grid">
            <label class="lp-field">
              <span>Bắt đầu từ học kỳ</span>
              <select id="lp-start-semester" class="split-select">
                ${startSemOptions.map((s) => `<option value="${s}" ${startSem === s ? 'selected' : ''}>${s}${s.endsWith('3') ? ' (Hè)' : ''}</option>`).join('')}
              </select>
            </label>
            <label class="lp-field">
              <span>Định hướng TKVM</span>
              <select id="roadmap-track" class="split-select">
                ${trackList.map((t) => `<option value="${esc(t.id)}" ${activeTrackId === t.id ? 'selected' : ''}>${esc(t.label || t.id)}</option>`).join('')}
              </select>
            </label>
            <label class="lp-field">
              <span>Đại cương / Chính trị</span>
              <select id="lp-gened-strategy" class="split-select">
                <option value="flexible" ${lp.genEdStrategy === 'flexible' ? 'selected' : ''}>Linh hoạt</option>
                <option value="defer" ${lp.genEdStrategy === 'defer' ? 'selected' : ''}>Đẩy về kỳ cuối</option>
                <option value="spread" ${lp.genEdStrategy === 'spread' ? 'selected' : ''}>Rải đều (≤ 2 môn/kỳ)</option>
                <option value="early" ${lp.genEdStrategy === 'early' ? 'selected' : ''}>Học sớm</option>
              </select>
            </label>
            <label class="lp-field">
              <span>Mục tiêu tốt nghiệp</span>
              <select id="lp-grad-goal" class="split-select">
                <option value="standard" ${lp.graduationGoal === 'standard' ? 'selected' : ''}>Đúng hạn (4 năm)</option>
                <option value="early" ${lp.graduationGoal === 'early' ? 'selected' : ''}>Sớm (3.5 năm)</option>
                <option value="high_gpa" ${lp.graduationGoal === 'high_gpa' ? 'selected' : ''}>Giữ GPA cao</option>
              </select>
            </label>
            <label class="lp-field">
              <span>TC mục tiêu / kỳ chính</span>
              <input type="number" id="roadmap-credits" class="planner-num-input" min="10" max="24" value="${lp.targetCreditsMainTerm || 16}" />
            </label>
            <label class="lp-field">
              <span>Tối đa môn nặng / kỳ</span>
              <input type="number" id="lp-max-heavy" class="planner-num-input" min="1" max="5" value="${lp.maxHeavyPerTerm || 2}" />
            </label>
          </div>

          <div class="roadmap-settings-extra">
            <label class="planner-inline-toggle">
              <input type="checkbox" id="lp-enable-summer" ${lp.enableSummerTerm ? 'checked' : ''} />
              <span>Tự sinh Kỳ Hè hàng năm</span>
              <input type="number" id="lp-summer-credits" class="planner-num-input" min="2" max="12" value="${lp.targetCreditsSummer || 6}" style="width:58px;" />
              <span class="muted">TC</span>
            </label>
            <div class="planner-btn-row">
              <select id="add-extra-sem-select" class="split-select">
                <optgroup label="Học kỳ chính">
                  ${availMain.map((s) => `<option value="${s}">📘 ${s}</option>`).join('')}
                </optgroup>
                <optgroup label="Học kỳ Hè">
                  ${availSummer.map((s) => `<option value="${s} (Hè)">☀️ ${s} (Hè)</option>`).join('')}
                </optgroup>
              </select>
              <button type="button" id="btn-add-extra-term" class="secondary-btn small-btn">+ Thêm học kỳ</button>
            </div>
          </div>

          <input type="text" id="roadmap-goal" class="planner-text-input" style="margin-top:10px;width:100%;" value="${esc(lp.customNotes || '')}" placeholder="Ghi chú riêng cho AI (VD: Ưu tiên môn RTL trước năm 3, rải đại cương sang kỳ Hè...)" />

          <div class="roadmap-custom-course-sub">
            <div class="muted" style="font-size:12px;font-weight:600;margin-bottom:6px;">➕ Thêm môn ngoài khung / Tự chọn tự do</div>
            <div class="planner-manual-row">
              <input type="text" id="custom-course-code" class="planner-text-input" style="max-width:120px;" placeholder="Mã (CO2003)" />
              <input type="text" id="custom-course-name" class="planner-text-input" placeholder="Tên môn học..." />
              <input type="number" id="custom-course-tc" class="planner-num-input" min="0" max="10" value="3" style="width:62px;" />
              <input type="text" id="custom-course-sem" class="planner-text-input" style="max-width:140px;" placeholder="Kỳ (HK263 (Hè))" />
              <button type="button" id="btn-add-custom-course" class="secondary-btn small-btn">Thêm</button>
            </div>
            ${(rules.customCourses || []).length > 0 ? `
              <div class="summary-tags" style="margin-top:8px;">
                ${rules.customCourses.map((c) => `
                  <span class="roadmap-course-chip custom-course">
                    ✨ ${esc(c.code)} — ${esc(c.name)} (${c.credits} TC${c.targetSemester ? ` · ${esc(c.targetSemester)}` : ''})
                    <button type="button" class="btn-del-custom-course" data-code="${esc(c.code)}" title="Xóa">✕</button>
                  </span>`).join('')}
              </div>` : ''}
          </div>
        </div>
      </div>` : '';

    const dockDrawerHtml = ui.roadmapDrawer === 'dock' ? `
      <div class="planner-reveal-panel roadmap-drawer-panel">
        <div class="planner-card roadmap-dock-card" id="roadmap-course-dock">
          <div class="planner-card-head">
            <div class="segmented-pill-group">
              <button type="button" class="seg-btn ${ui.dockTab === 'compulsory' ? 'active' : ''} btn-dock-tab" data-dock-tab="compulsory">Bắt buộc (${dockComp.length})</button>
              <button type="button" class="seg-btn ${ui.dockTab === 'electives' ? 'active' : ''} btn-dock-tab" data-dock-tab="electives">Tự chọn CTĐT</button>
            </div>
            <button type="button" class="ghost-btn small-btn btn-close-roadmap-drawer" aria-label="Đóng">✕</button>
          </div>
          ${ui.dockTab === 'compulsory'
            ? (dockComp.length === 0
                ? '<p class="muted" style="font-size:12.5px;">Tất cả môn bắt buộc đã được xếp vào các học kỳ bên dưới. Kéo môn vào đây để tạm gỡ ra.</p>'
                : `<div class="dock-chips-grid">
                    ${dockComp.map((c) => `
                      <button type="button" draggable="true" class="roadmap-course-chip dock-chip btn-pin-course" data-code="${esc(c.code)}" data-from-dock="1" title="${esc(c.name)} (${c.credits} TC · Gợi ý ${esc(c.catalogSemester)})">
                        <span class="chip-code">${esc(c.code)}</span>
                        <span class="chip-name">${esc(c.name)}</span>
                        <span class="chip-tc">${c.credits}TC</span>
                      </button>`).join('')}
                  </div>`)
            : `<div class="elective-groups-stack">
                ${renderElectiveGroup(elecCat.groupA)}
                ${renderElectiveGroup(elecCat.groupB)}
                ${renderElectiveGroup(elecCat.groupC)}
                ${renderElectiveGroup(elecCat.free)}
              </div>`}
        </div>
      </div>` : '';

    dom.content.innerHTML = `
      <div class="roadmap-toolbar-clean">
        <div class="segmented-pill-group">
          <button type="button" class="seg-btn ${activeMode === 'ai' ? 'active' : ''} btn-roadmap-mode" data-mode="ai">AI tối ưu</button>
          <button type="button" class="seg-btn ${activeMode === 'curriculum' ? 'active' : ''} btn-roadmap-mode" data-mode="curriculum">CTĐT mẫu</button>
          <button type="button" class="seg-btn ${activeMode === 'manual' ? 'active' : ''} btn-roadmap-mode" data-mode="manual">Tự kéo-thả</button>
        </div>

        <div class="planner-btn-row">
          <button type="button" class="secondary-btn small-btn btn-roadmap-drawer ${ui.roadmapDrawer === 'settings' ? 'active' : ''}" data-drawer="settings">⚙️ Tùy chỉnh</button>
          <button type="button" class="secondary-btn small-btn btn-roadmap-drawer ${ui.roadmapDrawer === 'dock' ? 'active' : ''}" data-drawer="dock">📦 Kho môn${dockComp.length ? ` (${dockComp.length})` : ''}</button>
          <div class="roadmap-add-sem-menu-wrap" id="roadmap-add-sem-wrap">
            <button type="button" id="btn-roadmap-add-sem-trigger" class="secondary-btn small-btn">+ Thêm học kỳ ▾</button>
            <div class="roadmap-add-sem-popover" id="roadmap-add-sem-popover">
              <div class="add-sem-group-label">Học kỳ chính</div>
              <div class="add-sem-grid">
                ${availMain.slice(0, 8).map((s) => `<button type="button" class="add-sem-opt-btn" data-add-sem="${esc(s)}">${esc(s)}</button>`).join('')}
              </div>
              <div class="add-sem-group-label" style="margin-top:8px;">Học kỳ Hè</div>
              <div class="add-sem-grid">
                ${availSummer.slice(0, 6).map((s) => `<button type="button" class="add-sem-opt-btn summer" data-add-sem="${esc(s)} (Hè)">☀️ ${esc(s)}</button>`).join('')}
              </div>
            </div>
          </div>
          <button type="button" id="btn-gen-roadmap" class="primary-btn small-btn">✨ AI</button>
        </div>
      </div>

      ${settingsDrawerHtml}
      ${dockDrawerHtml}

      <div class="roadmap-canvas-meta">
        <span><strong>${(plan.semesters || []).length} học kỳ</strong> · ${totalPlannedTc} tín chỉ · Bắt đầu ${esc(startSem)}</span>
        ${bottlenecks.length ? `<span class="clean-badge warn">Nút cổ chai: ${bottlenecks.slice(0, 4).map((b) => esc(typeof b === 'string' ? b : b.code)).join(', ')}</span>` : ''}
      </div>

      ${(plan.warnings || []).length ? `<div class="planner-warn-banner" style="margin-bottom:10px;">${plan.warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>` : ''}

      ${(() => {
        if (!ui.movingCourseCode) return '';
        let currentSem = '';
        for (const s of plan.semesters || []) {
          if ((s.courseDetails || []).some((x) => x.code === ui.movingCourseCode)) {
            currentSem = s.semester;
            break;
          }
        }
        return `
          <div class="roadmap-quick-move-bar">
            <span>Chuyển <strong>${esc(ui.movingCourseCode)}</strong> sang:</span>
            <select id="quick-move-sem-sel" class="split-select">
              ${semLabels.map((lbl) => `<option value="${esc(lbl)}" ${lbl === currentSem ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}
            </select>
            <button type="button" id="btn-confirm-quick-move" class="primary-btn small-btn">Chuyển</button>
            <button type="button" id="btn-unschedule-quick-move" class="secondary-btn small-btn">Về Kho</button>
            <button type="button" id="btn-unpin-quick-move" class="ghost-btn small-btn">Bỏ ghim</button>
            <button type="button" id="btn-cancel-quick-move" class="ghost-btn small-btn">✕</button>
          </div>`;
      })()}

      ${(() => {
        const pinWarnByCode = new Map();
        for (const pw of Array.isArray(plan.pinWarnings) ? plan.pinWarnings : []) {
          if (pw && pw.code) {
            const list = pinWarnByCode.get(pw.code) || [];
            list.push(pw.message || 'Vi phạm điều kiện TQ/SHT');
            pinWarnByCode.set(pw.code, list);
          }
        }
        return `
      <div class="roadmap-sem-grid">
        ${(plan.semesters || []).map((sem) => `
          <div class="roadmap-sem-card ${sem.isSummer ? 'summer' : ''}" data-drop-sem="${esc(sem.semester)}">
            <div class="roadmap-sem-head">
              <strong>${sem.isSummer ? '☀️ ' : ''}${esc(sem.semester)}</strong>
              <div class="planner-btn-row">
                <span class="clean-badge">${sem.totalCredits || 0} TC</span>
                ${(sem.courseDetails || []).length === 0 ? `<button type="button" class="btn-remove-sem" data-sem="${esc(sem.semester)}" title="Xóa học kỳ trống">✕</button>` : ''}
              </div>
            </div>
            <div class="roadmap-course-list">
              ${(sem.courseDetails || []).length === 0
                ? '<div class="roadmap-empty-drop">Kéo môn vào đây</div>'
                : (sem.courseDetails || []).map((c) => {
                    const warns = pinWarnByCode.get(c.code) || [];
                    const warnTitle = warns.length ? `\n⚠️ ${warns.join(' · ')}` : '';
                    const isMoving = ui.movingCourseCode === c.code;
                    return `
                    <button type="button" draggable="true" class="roadmap-course-chip btn-pin-course ${c.pinned ? 'pinned' : ''} ${c.isRetake ? 'retake-active' : ''} ${c.isCustom ? 'custom-course' : ''} ${c.electiveGroup ? 'elec-planned' : ''} ${warns.length ? 'chip-warn' : ''} ${isMoving ? 'moving-selected' : ''}" data-code="${esc(c.code)}" data-sem="${esc(sem.semester)}" title="${esc(c.name)} (${c.credits} TC)${esc(warnTitle)}">
                      <span class="chip-code">${warns.length ? '⚠️ ' : ''}${c.pinned ? '📌 ' : ''}${c.isRetake ? '🔄 ' : ''}${c.isCustom ? '✨ ' : ''}${esc(c.code)}</span>
                      <span class="chip-name">${esc(c.name)}</span>
                      <span class="chip-tc">${c.credits}TC</span>
                    </button>`;
                  }).join('')}
            </div>
          </div>`).join('')}
      </div>`;
      })()}

      ${roadmap && roadmap.summary ? `
        <div class="planner-card" style="margin-top:14px;">
          <div class="planner-card-head">
            <h3>✨ Nhận xét từ AI</h3>
          </div>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.55;">${esc(roadmap.summary)}</p>
          ${Array.isArray(roadmap.styleAdvice) && roadmap.styleAdvice.length ? `<ul class="planner-insights-list">${roadmap.styleAdvice.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        </div>` : ''}
    `;

    const readVal = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? el.value : fallback;
    };
    const readChecked = (id, fallback) => {
      const el = document.getElementById(id);
      return el ? Boolean(el.checked) : Boolean(fallback);
    };

    const collectProfilePatch = (modeOverride) => ({
      roadmapMode: modeOverride || activeMode,
      track: readVal('roadmap-track', activeTrackId),
      startSemester: readVal('lp-start-semester', startSem),
      targetCreditsMainTerm: Number(readVal('roadmap-credits', lp.targetCreditsMainTerm || 16)) || 16,
      enableSummerTerm: readChecked('lp-enable-summer', lp.enableSummerTerm),
      targetCreditsSummer: Number(readVal('lp-summer-credits', lp.targetCreditsSummer || 6)) || 6,
      genEdStrategy: readVal('lp-gened-strategy', lp.genEdStrategy || 'flexible'),
      graduationGoal: readVal('lp-grad-goal', lp.graduationGoal || 'standard'),
      maxHeavyPerTerm: Number(readVal('lp-max-heavy', lp.maxHeavyPerTerm || 2)) || 2,
      customNotes: String(readVal('roadmap-goal', lp.customNotes || '')).trim(),
    });

    const moveCourseToSemester = async (code, targetSem) => {
      const res = await window.mybk.plannerUpdateRoadmapRules({
        pinCourse: { code, semester: targetSem },
      });
      if (res && res.ok) {
        ui.data = res.data;
        ui.movingCourseCode = '';
        showToast(targetSem ? `Đã xếp ${code} vào ${targetSem}` : `Đã bỏ ghim ${code}`, 'success');
        renderRoadmap();
      }
    };

    const unscheduleCourseToDock = async (code) => {
      const res = await window.mybk.plannerUpdateRoadmapRules({ unscheduleCourse: code });
      if (res && res.ok) {
        ui.data = res.data;
        ui.movingCourseCode = '';
        showToast(`Đã đưa ${code} về Kho môn`, 'info');
        renderRoadmap();
      }
    };

    const addSemesterByLabel = async (semLbl) => {
      if (!semLbl) return;
      const res = await window.mybk.plannerUpdateRoadmapRules({ addExtraSemester: semLbl });
      if (res && res.ok) {
        ui.data = res.data;
        showToast(`Đã thêm học kỳ ${semLbl}`, 'success');
        renderRoadmap();
      }
    };

    dom.content.querySelectorAll('.btn-roadmap-drawer').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = btn.dataset.drawer;
        ui.roadmapDrawer = ui.roadmapDrawer === d ? '' : d;
        renderRoadmap();
      });
    });

    dom.content.querySelectorAll('.btn-close-roadmap-drawer').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.roadmapDrawer = '';
        renderRoadmap();
      });
    });

    dom.content.querySelectorAll('.btn-roadmap-mode').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextMode = btn.dataset.mode;
        const res = await window.mybk.plannerUpdateLearningProfile(collectProfilePatch(nextMode));
        if (res && res.ok) {
          ui.data = res.data;
          if (nextMode === 'manual') {
            ui.dockTab = 'compulsory';
            ui.roadmapDrawer = 'dock';
          }
          showToast(
            nextMode === 'curriculum'
              ? 'Đã chuyển sang CTĐT mẫu'
              : nextMode === 'manual'
                ? 'Chế độ Tự kéo-thả — kéo môn từ Kho môn vào kỳ'
                : 'Đã chuyển sang chế độ AI tối ưu',
            'success'
          );
          renderRoadmap();
        }
      });
    });

    if (ui._addSemOutsideHandler) {
      document.removeEventListener('click', ui._addSemOutsideHandler);
      ui._addSemOutsideHandler = null;
    }

    const addSemWrap = document.getElementById('roadmap-add-sem-wrap');
    const addSemTrigger = document.getElementById('btn-roadmap-add-sem-trigger');
    if (addSemWrap && addSemTrigger) {
      addSemTrigger.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !addSemWrap.classList.contains('open');
        addSemWrap.classList.toggle('open', willOpen);
        if (ui._addSemOutsideHandler) {
          document.removeEventListener('click', ui._addSemOutsideHandler);
          ui._addSemOutsideHandler = null;
        }
        if (willOpen) {
          ui._addSemOutsideHandler = (ev) => {
            if (!addSemWrap.contains(ev.target)) {
              addSemWrap.classList.remove('open');
              document.removeEventListener('click', ui._addSemOutsideHandler);
              ui._addSemOutsideHandler = null;
            }
          };
          setTimeout(() => {
            if (ui._addSemOutsideHandler) {
              document.addEventListener('click', ui._addSemOutsideHandler);
            }
          }, 0);
        }
      });
      dom.content.querySelectorAll('.add-sem-opt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          addSemWrap.classList.remove('open');
          addSemesterByLabel(btn.dataset.addSem);
        });
      });
    }

    const startSemSel = document.getElementById('lp-start-semester');
    if (startSemSel) {
      startSemSel.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile(collectProfilePatch());
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã đặt học kỳ bắt đầu từ ${startSemSel.value}`, 'success');
          renderRoadmap();
        }
      });
    }

    const addExtraBtn = document.getElementById('btn-add-extra-term');
    if (addExtraBtn) {
      addExtraBtn.addEventListener('click', () => {
        const sel = document.getElementById('add-extra-sem-select');
        if (sel && sel.value) addSemesterByLabel(sel.value);
      });
    }

    const resetBtn = document.getElementById('btn-reset-roadmap');
    if (resetBtn) {
      resetBtn.addEventListener('click', async () => {
        if (!window.confirm('Đặt lại tất cả các môn tự ghim và bố cục lộ trình về mặc định?')) return;
        const res = await window.mybk.plannerUpdateRoadmapRules({ resetLayout: true });
        if (res && res.ok) {
          ui.data = res.data;
          ui.movingCourseCode = '';
          showToast('Đã đặt lại bố cục lộ trình', 'info');
          renderRoadmap();
        }
      });
    }

    dom.content.querySelectorAll('.btn-remove-sem').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateRoadmapRules({ removeSemester: btn.dataset.sem });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã xóa ${btn.dataset.sem}`, 'info');
          renderRoadmap();
        }
      });
    });

    dom.content.querySelectorAll('.btn-dock-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.dockTab = btn.dataset.dockTab;
        renderRoadmap();
      });
    });

    const saveLpBtn = document.getElementById('btn-save-learning-profile');
    if (saveLpBtn) {
      saveLpBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile(collectProfilePatch());
        if (res && res.ok) {
          ui.data = res.data;
          ui.roadmapDrawer = '';
          showToast('Đã lưu và tối ưu lại lộ trình', 'success');
          renderRoadmap();
        }
      });
    }

    const genBtn = document.getElementById('btn-gen-roadmap');
    if (genBtn) {
      genBtn.addEventListener('click', async () => {
        genBtn.disabled = true;
        genBtn.textContent = '✨ Đang chạy...';
        const patch = collectProfilePatch();
        await window.mybk.plannerUpdateLearningProfile(patch);
        const res = await window.mybk.plannerGenerateRoadmap({
          track: readVal('roadmap-track', activeTrackId),
          targetCreditsPerTerm: patch.targetCreditsMainTerm,
          goal: patch.customNotes,
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('AI đã cập nhật lộ trình học', 'success');
          renderRoadmap();
        } else {
          genBtn.disabled = false;
          genBtn.textContent = '✨ AI';
          showToast((res && res.error) || 'Không thể lập lộ trình AI.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('.btn-pin-course').forEach((chip) => {
      chip.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', chip.dataset.code);
        chip.classList.add('dragging');
      });
      chip.addEventListener('dragend', () => chip.classList.remove('dragging'));
      chip.addEventListener('click', () => {
        ui.movingCourseCode = ui.movingCourseCode === chip.dataset.code ? '' : chip.dataset.code;
        renderRoadmap();
      });
    });

    dom.content.querySelectorAll('.roadmap-sem-card[data-drop-sem]').forEach((card) => {
      card.addEventListener('dragover', (e) => {
        e.preventDefault();
        card.classList.add('drop-hover');
      });
      card.addEventListener('dragleave', (e) => {
        if (!card.contains(e.relatedTarget)) {
          card.classList.remove('drop-hover');
        }
      });
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drop-hover');
        const code = e.dataTransfer.getData('text/plain');
        const targetSem = card.dataset.dropSem;
        if (code && targetSem) {
          moveCourseToSemester(code, targetSem);
        }
      });
    });

    const dockCard = document.getElementById('roadmap-course-dock');
    if (dockCard) {
      dockCard.addEventListener('dragover', (e) => {
        e.preventDefault();
        dockCard.classList.add('drop-hover');
      });
      dockCard.addEventListener('dragleave', (e) => {
        if (!dockCard.contains(e.relatedTarget)) {
          dockCard.classList.remove('drop-hover');
        }
      });
      dockCard.addEventListener('drop', (e) => {
        e.preventDefault();
        dockCard.classList.remove('drop-hover');
        const code = e.dataTransfer.getData('text/plain');
        if (code) unscheduleCourseToDock(code);
      });
    }

    const btnConfirmMove = document.getElementById('btn-confirm-quick-move');
    if (btnConfirmMove) {
      btnConfirmMove.addEventListener('click', () => {
        const sem = document.getElementById('quick-move-sem-sel').value;
        moveCourseToSemester(ui.movingCourseCode, sem);
      });
    }
    const btnUnschedMove = document.getElementById('btn-unschedule-quick-move');
    if (btnUnschedMove) {
      btnUnschedMove.addEventListener('click', () => unscheduleCourseToDock(ui.movingCourseCode));
    }
    const btnUnpinMove = document.getElementById('btn-unpin-quick-move');
    if (btnUnpinMove) {
      btnUnpinMove.addEventListener('click', () => moveCourseToSemester(ui.movingCourseCode, ''));
    }
    const btnCancelMove = document.getElementById('btn-cancel-quick-move');
    if (btnCancelMove) {
      btnCancelMove.addEventListener('click', () => {
        ui.movingCourseCode = '';
        renderRoadmap();
      });
    }

    const addCustomBtn = document.getElementById('btn-add-custom-course');
    if (addCustomBtn) {
      addCustomBtn.addEventListener('click', async () => {
        const code = document.getElementById('custom-course-code').value.trim();
        const name = document.getElementById('custom-course-name').value.trim();
        const credits = Number(document.getElementById('custom-course-tc').value);
        const targetSemester = document.getElementById('custom-course-sem').value.trim();
        if (!code) {
          showToast('Vui lòng nhập mã môn học.', 'warning');
          return;
        }
        const res = await window.mybk.plannerAddCustomCourse({ code, name: name || code, credits, targetSemester });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(`Đã thêm môn ${code.toUpperCase()}`, 'success');
          renderRoadmap();
        } else {
          showToast((res && res.error) || 'Không thể thêm môn.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('.btn-del-custom-course').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerRemoveCustomCourse(btn.dataset.code);
        if (res && res.ok) {
          ui.data = res.data;
          renderRoadmap();
        }
      });
    });
  }

  // --- TAB 4: XẾP LỊCH ĐKMH ---
  function renderTimetableGrid(slots) {
    const days = [2, 3, 4, 5, 6, 7];
    const dayLabels = { 2: 'Thứ 2', 3: 'Thứ 3', 4: 'Thứ 4', 5: 'Thứ 5', 6: 'Thứ 6', 7: 'Thứ 7' };
    const maxUsed = Math.max(14, ...(slots || []).map((s) => Number(s.endPeriod) || 14));
    const maxPeriod = Math.min(16, maxUsed);
    return `
      <div class="tt-grid">
        <div class="tt-head">Tiết</div>
        ${days.map((d) => `<div class="tt-head">${dayLabels[d]}</div>`).join('')}
        ${Array.from({ length: maxPeriod }, (_, i) => i + 1).map((p) => `
          <div class="tt-period">T${p}</div>
          ${days.map((d) => {
            const hit = (slots || []).find((s) => Number(s.day) === d && p >= Number(s.startPeriod) && p <= Number(s.endPeriod));
            if (!hit) return '<div class="tt-cell"></div>';
            const clr = colorForCourse(hit.courseCode);
            const tip = `${hit.courseCode}${hit.courseName || hit.name ? ` — ${hit.courseName || hit.name}` : ''}${hit.group ? ` (${hit.group})` : ''}${hit.room ? ` · ${hit.room}` : ''} · T${hit.startPeriod}–T${hit.endPeriod}`;
            if (p === Number(hit.startPeriod)) {
              return `<div class="tt-cell filled" style="background:${clr.bg};border-left:3px solid ${clr.border};color:${clr.text};" title="${esc(tip)}"><strong>${esc(hit.courseCode)}</strong><span>${esc(hit.group || '')} ${esc(hit.room || '')}</span></div>`;
            }
            return `<div class="tt-cell filled cont" style="background:${clr.bg};border-left:3px solid ${clr.border};" title="${esc(tip)}"></div>`;
          }).join('')}
        `).join('')}
      </div>
    `;
  }

  function renderDkmh() {
    const { state, personalizedPlan } = ui.data;
    const sections = state.dkmhSections || [];
    const savedPlans = Array.isArray(state.dkmhPlans) ? state.dkmhPlans : [];
    const uniqueCodes = Array.from(new Set(sections.map((s) => s.courseCode).filter(Boolean)));
    if (ui.dkmhTargets.length === 0 && uniqueCodes.length > 0) {
      ui.dkmhTargets = uniqueCodes.slice(0, 6);
    }

    // Build clickable picker list from synced ĐKMH + next roadmap term
    const nextTermCodes =
      personalizedPlan && Array.isArray(personalizedPlan.semesters) && personalizedPlan.semesters[0]
        ? (personalizedPlan.semesters[0].courseDetails || []).map((c) => c.code)
        : [];
    const pickerCodes = Array.from(new Set([...uniqueCodes, ...nextTermCodes])).slice(0, 24);
    const targetSet = new Set(ui.dkmhTargets.map((c) => String(c).toUpperCase()));

    const opts = (ui.dkmhResult && ui.dkmhResult.options) || [];
    const activeOpt = opts[ui.dkmhActiveOptionIdx] || opts[0] || null;
    const resultWarnings = (ui.dkmhResult && Array.isArray(ui.dkmhResult.warnings)) ? ui.dkmhResult.warnings : [];
    const unscheduled = (ui.dkmhResult && Array.isArray(ui.dkmhResult.unscheduled)) ? ui.dkmhResult.unscheduled : [];
    const conflicts = (ui.dkmhResult && Array.isArray(ui.dkmhResult.conflicts)) ? ui.dkmhResult.conflicts : [];
    const freeDays = (activeOpt && Array.isArray(activeOpt.freeDays)) ? activeOpt.freeDays : [];

    dom.content.innerHTML = `
      <div class="planner-card">
        <div class="planner-card-head">
          <h3>🗓️ Bộ xếp Thời khóa biểu ĐKMH (${sections.length} nhóm lớp mở)</h3>
          <div class="planner-btn-row">
            <button type="button" class="secondary-btn small-btn" id="btn-sync-dkmh-quick">🔄 Đồng bộ ĐKMH</button>
            <button type="button" class="primary-btn small-btn" id="btn-build-dkmh">⚡ Xếp 2–3 phương án TKB</button>
          </div>
        </div>
        <div class="planner-pref-row">
          <label><input type="checkbox" id="pref-p1" ${ui.dkmhPrefs.avoidPeriod1 ? 'checked' : ''} /> Né tiết 1 (6h sáng)</label>
          <label><input type="checkbox" id="pref-sat" ${ui.dkmhPrefs.avoidSaturday ? 'checked' : ''} /> Né Thứ 7</label>
          <label><input type="checkbox" id="pref-compact" ${ui.dkmhPrefs.compactDays ? 'checked' : ''} /> Gom buổi trống ngày</label>
          <select id="pref-campus" class="split-select">
            <option value="ANY" ${ui.dkmhPrefs.preferredCampus === 'ANY' ? 'selected' : ''}>Cơ sở: Bất kỳ</option>
            <option value="CS1" ${ui.dkmhPrefs.preferredCampus === 'CS1' ? 'selected' : ''}>Ưu tiên CS1 (LTK)</option>
            <option value="CS2" ${ui.dkmhPrefs.preferredCampus === 'CS2' ? 'selected' : ''}>Ưu tiên CS2 (Dĩ An)</option>
          </select>
        </div>
        <input type="text" id="dkmh-target-input" class="planner-text-input" style="margin-top:8px;width:100%;" value="${esc(ui.dkmhTargets.join(', '))}" placeholder="Mã môn muốn xếp lịch (VD: EE3201, EE3203, EE3205) — bấm chip bên dưới để chọn nhanh" />
        ${pickerCodes.length > 0 ? `
          <div class="dkmh-picker-row">
            ${pickerCodes.map((code) => `
              <button type="button" class="dkmh-picker-chip ${targetSet.has(code) ? 'active' : ''}" data-pick-code="${esc(code)}">
                ${targetSet.has(code) ? '✓ ' : '+ '}${esc(code)}
              </button>`).join('')}
          </div>` : ''}
      </div>

      ${(resultWarnings.length > 0 || unscheduled.length > 0 || conflicts.length > 0) ? `
        <div class="planner-warn-banner" style="margin-bottom:10px;">
          ${resultWarnings.map((w) => `<div>⚠️ ${esc(w)}</div>`).join('')}
          ${unscheduled.length ? `<div>ℹ️ Chưa có nhóm lớp mở: <strong>${unscheduled.map((c) => esc(c)).join(', ')}</strong></div>` : ''}
          ${conflicts.length ? `<div>⛔ Xung đột lịch không thể xếp chung: ${conflicts.map((c) => esc(typeof c === 'string' ? c : (c.message || c.code || ''))).join(' · ')}</div>` : ''}
        </div>` : ''}

      ${activeOpt ? `
        <div class="planner-card">
          <div class="planner-card-head">
            <div class="planner-btn-row">
              ${opts.map((o, idx) => `<button type="button" class="semester-pill${idx === ui.dkmhActiveOptionIdx ? ' active' : ''} btn-pick-opt" data-idx="${idx}">Phương án ${o.rank} (${o.totalCredits} TC · ${o.score}đ)</button>`).join('')}
            </div>
            <div class="planner-btn-row">
              <button type="button" class="secondary-btn small-btn" id="btn-save-dkmh-plan">💾 Lưu phương án</button>
              <button type="button" class="secondary-btn small-btn" id="btn-copy-dkmh">📋 Copy mã lớp</button>
              <button type="button" class="secondary-btn small-btn" id="btn-highlight-dkmh">🎨 Highlight ĐKMH</button>
              <button type="button" class="secondary-btn small-btn" id="btn-ai-dkmh">✨ AI nhận xét</button>
            </div>
          </div>
          ${freeDays.length ? `<div class="muted" style="font-size:12px;margin-bottom:8px;">🌿 Ngày trống lịch: <strong>${freeDays.map((d) => `Thứ ${d}`).join(', ')}</strong></div>` : ''}
          ${ui.dkmhAiAdvice ? `
            <div class="planner-warn-banner" style="margin-bottom:10px;">
              <div>✨ <strong>AI cố vấn:</strong> ${esc(ui.dkmhAiAdvice.commentary || '')}</div>
              ${Array.isArray(ui.dkmhAiAdvice.tips) && ui.dkmhAiAdvice.tips.length ? `<ul class="planner-insights-list" style="margin-top:6px;">${ui.dkmhAiAdvice.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
            </div>` : ''}
          ${renderTimetableGrid(activeOpt.slots)}
        </div>` : '<div class="planner-card"><p class="muted">Mở cổng ĐKMH (hoặc dán danh sách nhóm lớp ở tab Tổng quan), chọn sở thích rồi bấm <strong>⚡ Xếp 2–3 phương án TKB</strong>.</p></div>'}

      ${savedPlans.length > 0 ? `
        <div class="planner-card" style="margin-top:12px;">
          <div class="planner-card-head">
            <h3>💾 Phương án ĐKMH đã lưu (${savedPlans.length})</h3>
          </div>
          <div class="clean-list">
            ${savedPlans.map((p) => `
              <div class="clean-list-row">
                <div class="clean-list-main">
                  <strong>${esc(p.name || 'Phương án ĐKMH')}</strong>
                  <span class="muted">· ${p.totalCredits || 0} TC · ${(p.courses || []).map((c) => `${esc(c.courseCode)}(${esc(c.group || '')})`).join(', ')}</span>
                </div>
                <div class="planner-btn-row">
                  <button type="button" class="secondary-btn small-btn btn-load-dkmh-plan" data-plan-id="${esc(p.id)}">Xem</button>
                  <button type="button" class="danger-ghost-btn small-btn btn-del-dkmh-plan" data-plan-id="${esc(p.id)}">Xóa</button>
                </div>
              </div>`).join('')}
          </div>
        </div>` : ''}
    `;

    const captureDkmhInputs = () => {
      const p1 = document.getElementById('pref-p1');
      const sat = document.getElementById('pref-sat');
      const cmp = document.getElementById('pref-compact');
      const campus = document.getElementById('pref-campus');
      const inp = document.getElementById('dkmh-target-input');
      if (p1) ui.dkmhPrefs.avoidPeriod1 = p1.checked;
      if (sat) ui.dkmhPrefs.avoidSaturday = sat.checked;
      if (cmp) ui.dkmhPrefs.compactDays = cmp.checked;
      if (campus) ui.dkmhPrefs.preferredCampus = campus.value;
      if (inp) {
        ui.dkmhTargets = inp.value.split(/[\s,;]+/).map((s) => s.trim().toUpperCase()).filter(Boolean);
      }
    };

    const syncBtn = document.getElementById('btn-sync-dkmh-quick');
    if (syncBtn) syncBtn.addEventListener('click', () => triggerSync('dkmh'));

    dom.content.querySelectorAll('.dkmh-picker-chip[data-pick-code]').forEach((chip) => {
      chip.addEventListener('click', () => {
        captureDkmhInputs();
        const code = chip.dataset.pickCode.toUpperCase();
        const set = new Set(ui.dkmhTargets);
        if (set.has(code)) set.delete(code);
        else set.add(code);
        ui.dkmhTargets = Array.from(set);
        renderDkmh();
      });
    });

    const buildBtn = document.getElementById('btn-build-dkmh');
    if (buildBtn) {
      buildBtn.addEventListener('click', async () => {
        captureDkmhInputs();
        const res = await window.mybk.plannerBuildDkmhSchedules({
          targetCourses: ui.dkmhTargets,
          preferences: ui.dkmhPrefs,
          maxOptions: 3,
        });
        if (res && res.ok && res.result) {
          ui.dkmhResult = res.result;
          ui.dkmhActiveOptionIdx = 0;
          ui.dkmhAiAdvice = null;
          if (res.result.options.length > 0) {
            showToast(`Đã tìm thấy ${res.result.options.length} phương án TKB không trùng lịch!`, 'success');
          } else {
            showToast('Không xếp được phương án nào không trùng lịch — xem cảnh báo bên dưới.', 'warning');
          }
          renderDkmh();
        } else {
          showToast((res && res.error) || 'Chưa có đủ dữ liệu nhóm lớp mở để xếp lịch.', 'warning');
        }
      });
    }

    dom.content.querySelectorAll('.btn-pick-opt').forEach((b) => {
      b.addEventListener('click', () => {
        captureDkmhInputs();
        ui.dkmhActiveOptionIdx = Number(b.dataset.idx);
        renderDkmh();
      });
    });

    const savePlanBtn = document.getElementById('btn-save-dkmh-plan');
    if (savePlanBtn && activeOpt) {
      savePlanBtn.addEventListener('click', async () => {
        captureDkmhInputs();
        const res = await window.mybk.plannerSaveDkmhPlan({
          name: `Phương án ${activeOpt.rank} (${activeOpt.totalCredits} TC · ${new Date().toLocaleDateString('vi-VN')})`,
          totalCredits: activeOpt.totalCredits,
          score: activeOpt.score,
          courses: activeOpt.courses || [],
          slots: activeOpt.slots || [],
          highlights: activeOpt.highlights || [],
          freeDays: activeOpt.freeDays || [],
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã lưu phương án ĐKMH!', 'success');
          renderDkmh();
        }
      });
    }

    dom.content.querySelectorAll('.btn-load-dkmh-plan').forEach((btn) => {
      btn.addEventListener('click', () => {
        captureDkmhInputs();
        const found = savedPlans.find((p) => p.id === btn.dataset.planId);
        if (!found) return;
        ui.dkmhResult = {
          options: [{ rank: 1, totalCredits: found.totalCredits || 0, score: found.score || 100, courses: found.courses || [], slots: found.slots || [], highlights: found.highlights || [], freeDays: found.freeDays || [] }],
          warnings: [],
          unscheduled: [],
          conflicts: [],
        };
        ui.dkmhActiveOptionIdx = 0;
        ui.dkmhAiAdvice = null;
        renderDkmh();
        showToast(`Đang xem: ${found.name}`, 'info');
      });
    });

    dom.content.querySelectorAll('.btn-del-dkmh-plan').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerDeleteDkmhPlan(btn.dataset.planId);
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã xóa phương án đã lưu.', 'info');
          renderDkmh();
        }
      });
    });

    const copyBtn = document.getElementById('btn-copy-dkmh');
    if (copyBtn && activeOpt) {
      copyBtn.addEventListener('click', async () => {
        const text = activeOpt.courses.map((c) => `${c.courseCode} - ${c.group}`).join('\n');
        await navigator.clipboard.writeText(text);
        showToast('Đã copy danh sách mã môn & nhóm lớp!', 'success');
      });
    }

    const hlBtn = document.getElementById('btn-highlight-dkmh');
    if (hlBtn && activeOpt) {
      hlBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerHighlightDkmh(activeOpt.highlights || []);
        if (res.ok && res.applied > 0) {
          showToast('Đã tô sáng gợi ý trực tiếp trên bảng ĐKMH!', 'success');
        } else {
          showToast('Hãy mở cổng ĐKMH trước (hoặc dùng Split View) để thấy gợi ý tô sáng.', 'info');
        }
      });
    }

    const aiBtn = document.getElementById('btn-ai-dkmh');
    if (aiBtn && opts.length > 0) {
      aiBtn.addEventListener('click', async () => {
        captureDkmhInputs();
        aiBtn.disabled = true;
        aiBtn.textContent = '✨ Đang phân tích...';
        const res = await window.mybk.plannerAnalyzeDkmh({ options: opts, preferences: ui.dkmhPrefs });
        if (res && res.ok) {
          ui.dkmhAiAdvice = res.advice;
          renderDkmh();
        } else {
          aiBtn.disabled = false;
          aiBtn.textContent = '✨ AI nhận xét';
          showToast((res && res.error) || 'Không thể phân tích AI.', 'error');
        }
      });
    }
  }

  // --- TAB 5: NHẮC NHỞ & ĐIỆN THOẠI ---
  function renderReminders() {
    const { state, telegram } = ui.data;
    const rs = state.reminderSettings || {};
    const qh = rs.quietHours || { enabled: true, start: '23:00', end: '06:30' };
    const ntfy = rs.ntfy || { enabled: false, serverUrl: 'https://ntfy.sh', topic: '' };
    const tg = rs.telegram || { enabled: false };
    const reminders = state.reminders || [];
    const tgConfigured = Boolean(telegram && telegram.configured);

    dom.content.innerHTML = `
      <div class="planner-two-col">
        <div class="planner-card">
          <div class="planner-card-head">
            <h3>📱 Thông báo về Điện thoại (ntfy.sh & Telegram)</h3>
            <div class="planner-btn-row">
              <button type="button" class="secondary-btn small-btn" id="btn-save-rem-settings">💾 Lưu cấu hình</button>
              <button type="button" class="primary-btn small-btn" id="btn-test-mobile">🔔 Gửi thử</button>
            </div>
          </div>

          <div class="planner-form-stack">
            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-quiet-en" ${qh.enabled !== false ? 'checked' : ''} /> Giờ yên tĩnh ban đêm (vẫn báo deadline gấp &lt;3h)</label>
              <div class="planner-manual-row" style="margin-top:6px;align-items:center;">
                <span class="muted" style="font-size:12px;">Từ</span>
                <input type="time" id="rem-quiet-start" class="split-select" value="${esc(qh.start || '23:00')}" />
                <span class="muted" style="font-size:12px;">đến</span>
                <input type="time" id="rem-quiet-end" class="split-select" value="${esc(qh.end || '06:30')}" />
              </div>
            </div>

            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-ntfy-en" ${ntfy.enabled ? 'checked' : ''} /> <strong>ntfy.sh</strong> (Nhanh — cài app ntfy trên Android/iOS)</label>
              <div class="planner-manual-row" style="margin-top:6px;">
                <input type="text" id="rem-ntfy-topic" class="planner-text-input" value="${esc(ntfy.topic || '')}" placeholder="Tên kênh bí mật (VD: mybk-tkvm-2026)" />
              </div>
            </div>

            <div class="planner-subbox">
              <label><input type="checkbox" id="rem-tg-en" ${tg.enabled ? 'checked' : ''} /> <strong>Telegram Bot</strong> (Mã hóa DPAPI · ${tgConfigured ? `Đã lưu Chat ${esc(telegram.chatId)}` : 'Chưa cài'})</label>
              <div class="planner-manual-row" style="margin-top:6px;">
                <input type="password" id="rem-tg-token" class="planner-text-input" placeholder="${tgConfigured ? '•••••••• (nhập mới để đổi)' : 'Bot Token từ @BotFather'}" />
                <input type="text" id="rem-tg-chat" class="planner-text-input" value="${esc((telegram && telegram.chatId) || '')}" placeholder="Chat ID" />
                <button type="button" class="secondary-btn small-btn" id="btn-save-tg">Lưu Bot</button>
                ${tgConfigured ? '<button type="button" class="danger-ghost-btn small-btn" id="btn-clear-tg">Ngắt kết nối</button>' : ''}
              </div>
            </div>
          </div>
        </div>

        <div class="planner-card">
          <div class="planner-card-head">
            <h3>🔔 Nhắc nhở cá nhân</h3>
          </div>
          <div class="planner-manual-row" style="margin-bottom:10px;">
            <input type="text" id="new-rem-title" class="planner-text-input" placeholder="Nội dung nhắc nhở..." />
            <input type="datetime-local" id="new-rem-time" class="split-select" />
            <button type="button" class="primary-btn small-btn" id="btn-add-rem">Thêm</button>
          </div>
          ${reminders.length === 0
            ? '<p class="muted">Chưa có nhắc nhở riêng. Các deadline BK-LMS (3 ngày / 24h / 3h), đợt ĐKMH và lịch thi được nhắc tự động.</p>'
            : `<div class="planner-list">${reminders.map((r) => `
                <div class="planner-list-row">
                  <div>
                    <strong>${esc(r.title)}</strong>
                    <div class="muted">${formatDateShort(r.remindAt)}</div>
                  </div>
                  <button type="button" class="danger-ghost-btn small-btn btn-del-rem" data-id="${esc(r.id)}">Xóa</button>
                </div>`).join('')}</div>`}
        </div>
      </div>
    `;

    const saveRemBtn = document.getElementById('btn-save-rem-settings');
    if (saveRemBtn) {
      saveRemBtn.addEventListener('click', async () => {
        const res = await window.mybk.plannerUpdateReminderSettings({
          quietHours: {
            enabled: document.getElementById('rem-quiet-en').checked,
            start: document.getElementById('rem-quiet-start').value || qh.start || '23:00',
            end: document.getElementById('rem-quiet-end').value || qh.end || '06:30',
          },
          ntfy: {
            enabled: document.getElementById('rem-ntfy-en').checked,
            serverUrl: ntfy.serverUrl || 'https://ntfy.sh',
            topic: document.getElementById('rem-ntfy-topic').value.trim(),
          },
          telegram: { enabled: document.getElementById('rem-tg-en').checked },
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã lưu cài đặt nhắc nhở!', 'success');
        } else {
          showToast((res && res.error) || 'Không thể lưu cấu hình nhắc nhở.', 'error');
        }
      });
    }

    const saveTgBtn = document.getElementById('btn-save-tg');
    if (saveTgBtn) {
      saveTgBtn.addEventListener('click', async () => {
        const botToken = document.getElementById('rem-tg-token').value.trim();
        const chatId = document.getElementById('rem-tg-chat').value.trim();
        if (!botToken || !chatId) {
          showToast('Vui lòng nhập đầy đủ Bot Token và Chat ID.', 'warning');
          return;
        }
        const res = await window.mybk.plannerSaveTelegram({ botToken, chatId });
        if (res && res.ok) {
          await window.mybk.plannerUpdateReminderSettings({ telegram: { enabled: true } });
          ui.data = await window.mybk.plannerGetState();
          showToast('Đã mã hóa và lưu Telegram Bot thành công!', 'success');
          renderReminders();
        } else {
          showToast((res && res.error) || 'Không thể lưu Telegram Bot.', 'error');
        }
      });
    }

    const clearTgBtn = document.getElementById('btn-clear-tg');
    if (clearTgBtn) {
      clearTgBtn.addEventListener('click', async () => {
        if (!window.confirm('Ngắt kết nối và xóa cấu hình Telegram Bot đã lưu?')) return;
        const res = await window.mybk.plannerClearTelegram();
        if (res && res.ok) {
          await window.mybk.plannerUpdateReminderSettings({ telegram: { enabled: false } });
          ui.data = await window.mybk.plannerGetState();
          showToast('Đã ngắt kết nối Telegram Bot.', 'info');
          renderReminders();
        }
      });
    }

    const testBtn = document.getElementById('btn-test-mobile');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        testBtn.disabled = true;
        const res = await window.mybk.plannerTestMobilePush('both');
        testBtn.disabled = false;
        if (res && res.ok) {
          showToast('Đã gửi thông báo thử về điện thoại!', 'success');
        } else {
          showToast((res && res.error) || 'Chưa gửi được — hãy kiểm tra lại ntfy topic hoặc Telegram Bot.', 'warning');
        }
      });
    }

    const addRemBtn = document.getElementById('btn-add-rem');
    if (addRemBtn) {
      addRemBtn.addEventListener('click', async () => {
        const title = document.getElementById('new-rem-title').value.trim();
        const remindAt = document.getElementById('new-rem-time').value;
        if (!title || !remindAt) {
          showToast('Nhập nội dung và thời gian nhắc nhở.', 'warning');
          return;
        }
        const dt = new Date(remindAt);
        if (Number.isNaN(dt.getTime())) {
          showToast('Thời gian nhắc nhở không hợp lệ.', 'warning');
          return;
        }
        const res = await window.mybk.plannerUpsertReminder({ title, remindAt: dt.toISOString() });
        if (res && res.ok) {
          ui.data = res.data;
          showToast('Đã thêm nhắc nhở!', 'success');
          renderReminders();
        } else {
          showToast((res && res.error) || 'Không thể thêm nhắc nhở.', 'error');
        }
      });
    }

    dom.content.querySelectorAll('.btn-del-rem').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await window.mybk.plannerDeleteReminder(btn.dataset.id);
        if (res && res.ok) {
          ui.data = res.data;
          renderReminders();
        }
      });
    });
  }

  function closeSyncMenu() {
    if (dom.syncMenuWrap) dom.syncMenuWrap.classList.remove('open');
    if (dom.btnSyncMenu) dom.btnSyncMenu.setAttribute('aria-expanded', 'false');
  }

  function updateSyncWindowButtons(visible, paused) {
    ui.syncWinVisible = Boolean(visible);
    ui.syncPaused = Boolean(paused);
    if (dom.lblToggleSyncWin) {
      dom.lblToggleSyncWin.textContent = ui.syncWinVisible ? 'Ẩn cửa sổ đồng bộ' : 'Xem cửa sổ đồng bộ';
    }
    if (dom.btnCaptureSync) {
      dom.btnCaptureSync.classList.toggle('hidden', !ui.syncWinVisible);
    }
    if (dom.btnPauseSync) {
      dom.btnPauseSync.textContent = ui.syncPaused ? '▶ Tiếp tục tự động' : '⏸ Tạm dừng';
    }
  }

  async function toggleSyncWindow(forceShow) {
    if (typeof window.mybk.plannerToggleSyncWindow !== 'function') return;
    const res = await window.mybk.plannerToggleSyncWindow(forceShow);
    if (res && res.ok) {
      updateSyncWindowButtons(res.visible, ui.syncPaused);
      if (res.visible) {
        showToast('Đã mở cửa sổ đồng bộ — bấm "📥 Đọc trang đang mở" khi tới trang TKB/Bảng điểm.', 'info');
      }
    }
  }

  async function captureCurrentSyncPage() {
    if (typeof window.mybk.plannerCaptureSyncPage !== 'function') return;
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đọc trang đang mở...';
    const res = await window.mybk.plannerCaptureSyncPage();
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đã đọc lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast(res.message || 'Đã đọc dữ liệu từ trang đang mở!', res.extractedCount > 0 ? 'success' : 'warning');
    } else {
      showToast((res && res.error) || 'Không thể đọc trang đang mở.', 'error');
    }
  }

  function renderSyncProgress(p) {
    if (!dom.syncProgress || !p) return;
    dom.syncProgress.classList.toggle('hidden', !p.running);
    if (p.windowVisible !== undefined || p.paused !== undefined) {
      updateSyncWindowButtons(
        p.windowVisible !== undefined ? p.windowVisible : ui.syncWinVisible,
        p.paused !== undefined ? p.paused : ui.syncPaused
      );
    }
    if (dom.syncProgressLabel && p.stepLabel) dom.syncProgressLabel.textContent = p.stepLabel;
    if (dom.syncProgressPct && p.percent !== undefined) dom.syncProgressPct.textContent = `${p.percent || 0}%`;
    if (dom.syncProgressBar && p.percent !== undefined) dom.syncProgressBar.style.width = `${p.percent || 0}%`;
    if (dom.syncPortalPills && p.portalStatus) {
      const labels = { stinfo: 'Thông tin SV', lms: 'BK-LMS', dkmh: 'ĐKMH', analysis: 'Phân tích' };
      const icons = { pending: '⏳', running: '🔄', done: '✅', empty: 'ℹ️', error: '⚠️' };
      dom.syncPortalPills.innerHTML = Object.entries(p.portalStatus)
        .map(([k, st]) => `<span class="planner-pill">${icons[st] || '•'} ${labels[k] || k}</span>`)
        .join('');
    }
    if (dom.btnSyncAll) dom.btnSyncAll.disabled = Boolean(p.running);
    if (dom.btnSyncDeep) dom.btnSyncDeep.disabled = Boolean(p.running);
    if (dom.btnResetSync) dom.btnResetSync.disabled = Boolean(p.running);
  }

  async function triggerResetAndSync(mode = 'quick') {
    if (typeof window.mybk.plannerResetAndSync !== 'function') {
      return triggerSyncAll(mode);
    }
    if (!window.confirm('Xóa toàn bộ dữ liệu điểm/môn/lịch đồng bộ cũ bị lỗi và tải mới 100% từ MyBK & BK-LMS? (Nhắc nhở & phương án ĐKMH đã lưu vẫn được giữ nguyên.)')) {
      return;
    }
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang làm sạch & đồng bộ lại...';
    const res = await window.mybk.plannerResetAndSync({ mode });
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lại lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast('Đã làm sạch dữ liệu cũ và đồng bộ mới 100%!', 'success');
    } else if (res && res.cancelled) {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đã hủy đồng bộ';
      showToast('Đã hủy tiến trình đồng bộ.', 'info');
    } else {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đồng bộ chưa hoàn tất';
      showToast((res && res.error) || 'Không thể làm sạch & đồng bộ lại.', 'error');
    }
  }

  async function triggerSyncAll(mode = 'quick') {
    if (dom.syncBadge) dom.syncBadge.textContent = mode === 'deep' ? 'Đang quét sâu + AI...' : 'Đang đồng bộ nhanh...';
    const res = await window.mybk.plannerSyncAll({ mode });
    if (res && res.data) {
      ui.data = res.data;
      render();
    }
    if (res && res.ok) {
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast(
        mode === 'deep'
          ? 'Đã đồng bộ sâu toàn bộ MyBK & cập nhật phân tích!'
          : 'Đã đồng bộ nhanh StInfo, BK-LMS & ĐKMH!',
        'success'
      );
    } else if (res && res.cancelled) {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đã hủy đồng bộ';
      showToast('Đã hủy tiến trình đồng bộ.', 'info');
    } else {
      if (dom.syncBadge) dom.syncBadge.textContent = 'Đồng bộ chưa hoàn tất';
      showToast((res && res.error) || 'Không thể đồng bộ toàn bộ.', 'error');
    }
  }

  async function triggerSync(portalId = 'all') {
    if (dom.syncBadge) dom.syncBadge.textContent = 'Đang đồng bộ...';
    const res = await window.mybk.plannerSyncPortal(portalId);
    if (res && res.ok) {
      ui.data = res.data;
      if (dom.syncBadge) dom.syncBadge.textContent = `Đồng bộ lúc ${new Date().toLocaleTimeString('vi-VN')}`;
      showToast('Đã đồng bộ dữ liệu từ cổng MyBK!', 'success');
      render();
    }
  }

  function bindEvents() {
    if (dom.tabBar) {
      dom.tabBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.planner-tab-btn');
        if (!btn) return;
        closeSyncMenu();
        ui.activeTab = btn.dataset.tab;
        render();
      });
    }

    if (dom.btnSyncMenu && dom.syncMenuWrap) {
      dom.btnSyncMenu.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !dom.syncMenuWrap.classList.contains('open');
        dom.syncMenuWrap.classList.toggle('open', willOpen);
        dom.btnSyncMenu.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
      document.addEventListener('click', (e) => {
        if (!dom.syncMenuWrap.contains(e.target)) {
          closeSyncMenu();
        }
      });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeSyncMenu();
      });
    }

    if (dom.btnSyncAll) {
      dom.btnSyncAll.addEventListener('click', () => {
        closeSyncMenu();
        triggerSyncAll('quick');
      });
    }
    if (dom.btnSyncDeep) {
      dom.btnSyncDeep.addEventListener('click', () => {
        closeSyncMenu();
        triggerSyncAll('deep');
      });
    }
    if (dom.btnResetSync) {
      dom.btnResetSync.addEventListener('click', () => {
        closeSyncMenu();
        triggerResetAndSync('quick');
      });
    }
    if (dom.btnToggleSyncWin) {
      dom.btnToggleSyncWin.addEventListener('click', () => {
        closeSyncMenu();
        toggleSyncWindow();
      });
    }
    if (dom.btnOpenManual) {
      dom.btnOpenManual.addEventListener('click', () => {
        closeSyncMenu();
        ui.activeTab = 'overview';
        ui.overviewPanel = 'manual';
        render();
      });
    }
    if (dom.chkMenuAutoSync) {
      dom.chkMenuAutoSync.addEventListener('change', async () => {
        const res = await window.mybk.plannerUpdateLearningProfile({
          autoSyncOnStartup: dom.chkMenuAutoSync.checked,
        });
        if (res && res.ok) {
          ui.data = res.data;
          showToast(
            dom.chkMenuAutoSync.checked ? 'Đã bật tự đồng bộ khi mở app' : 'Đã tắt tự đồng bộ khi mở app',
            'info'
          );
        }
      });
    }
    if (dom.btnCaptureSync) {
      dom.btnCaptureSync.addEventListener('click', () => captureCurrentSyncPage());
    }
    if (dom.btnCaptureSyncInline) {
      dom.btnCaptureSyncInline.addEventListener('click', () => captureCurrentSyncPage());
    }
    if (dom.btnPauseSync) {
      dom.btnPauseSync.addEventListener('click', async () => {
        if (typeof window.mybk.plannerSetSyncPaused !== 'function') return;
        const res = await window.mybk.plannerSetSyncPaused(!ui.syncPaused);
        if (res && res.ok) {
          updateSyncWindowButtons(ui.syncWinVisible, res.paused);
        }
      });
    }
    if (dom.btnCancelSync) {
      dom.btnCancelSync.addEventListener('click', () => {
        window.mybk.plannerCancelSync();
      });
    }
    if (dom.btnAiExtract) {
      dom.btnAiExtract.addEventListener('click', async () => {
        closeSyncMenu();
        dom.btnAiExtract.disabled = true;
        const res = await window.mybk.plannerAiExtractCurrentPage();
        dom.btnAiExtract.disabled = false;
        if (res.ok) {
          ui.data = res.data;
          showToast('AI đã đọc xong dữ liệu từ trang MyBK hiện tại!', 'success');
          render();
        } else {
          showToast(res.error || 'AI không thể đọc trang hiện tại.', 'error');
        }
      });
    }
    if (dom.btnExportIcs) {
      dom.btnExportIcs.addEventListener('click', async () => {
        closeSyncMenu();
        const opts = (ui.dkmhResult && ui.dkmhResult.options) || [];
        const activeOpt = opts[ui.dkmhActiveOptionIdx];
        const res = await window.mybk.plannerExportIcs({
          timetable: activeOpt ? activeOpt.slots : undefined,
        });
        if (res && res.ok) {
          showToast('Đã xuất lịch sang file .ics!', 'success');
        }
      });
    }

    window.mybk.onPlannerUpdated((payload) => {
      ui.data = payload;
      if (dom.root && !dom.root.classList.contains('hidden')) {
        render();
      }
    });
    window.mybk.onPlannerSyncStatus((st) => {
      if (!dom.syncBadge || !st) return;
      if (st.state === 'syncing') dom.syncBadge.textContent = `Đang đọc ${st.portalId}...`;
      else if (st.state === 'done') dom.syncBadge.textContent = `Đã đồng bộ ${st.portalId}`;
    });
    if (typeof window.mybk.onPlannerSyncProgress === 'function') {
      window.mybk.onPlannerSyncProgress((p) => renderSyncProgress(p));
    }
  }

  function setVisible(visible) {
    if (!dom.root) return;
    dom.root.classList.toggle('hidden', !visible);
    if (visible) {
      refresh();
    }
  }

  function openTab(tabId, panelKey = null) {
    if (tabId && ['overview', 'courses', 'roadmap', 'dkmh', 'reminders'].includes(tabId)) {
      ui.activeTab = tabId;
    }
    if (panelKey) {
      ui.overviewPanel = panelKey === 'schedule' ? 'timetable' : panelKey;
    }
    if (ui.data) render();
    else refresh();
  }

  bindEvents();

  return {
    refresh,
    setVisible,
    openTab,
    triggerSync: (mode = 'quick') => triggerSyncAll(mode),
  };
};
