/**
 * Lightweight, GPU-accelerated Neon Rainbow Liquid micro-interactions
 * injected into HCMUT web pages (MyBK, BK-LMS, Thông tin SV, Đăng ký Môn học).
 * - Multi-color liquid ripple + 7 micro neon sparks on pointerdown.
 * - Cursor-following neon spotlight on cards, buttons, and interactive items.
 * - Cleanly disabled when user switches to Original theme.
 */

function buildWebInteractionsScript(enabled) {
  const isEnabled = Boolean(enabled);

  return `(() => {
    try {
      window.__mybkNeonEnabled = ${isEnabled};
      if (window.__mybkNeonInstalled) return { status: 'updated', enabled: window.__mybkNeonEnabled };
      window.__mybkNeonInstalled = true;

      const COLORS = ['#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#22d3ee', '#fbbf24'];
      const INTERACTIVE_SEL = '.card, .dashboard-card, .activity-item, .panel, .block, .list-group-item, .btn, button, a.nav-link';

      const style = document.createElement('style');
      style.id = 'mybk-neon-fx-style';
      style.textContent = \`
        .mybk-fx-ripple {
          position: fixed;
          width: 24px;
          height: 24px;
          margin-left: -12px;
          margin-top: -12px;
          border-radius: 50%;
          pointer-events: none;
          z-index: 2147483646;
          background: radial-gradient(circle, rgba(255,255,255,0.65) 0%, rgba(56,189,248,0.45) 35%, rgba(192,132,252,0.32) 65%, transparent 78%);
          box-shadow: 0 0 18px rgba(56, 189, 248, 0.5), 0 0 28px rgba(244, 114, 182, 0.3);
          transform: scale(0.2);
          opacity: 0.95;
          animation: mybk-fx-ripple-go 0.52s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        @keyframes mybk-fx-ripple-go {
          to { transform: scale(4.2); opacity: 0; }
        }
        .mybk-fx-spark {
          position: fixed;
          width: 6px;
          height: 6px;
          margin-left: -3px;
          margin-top: -3px;
          border-radius: 50%;
          pointer-events: none;
          z-index: 2147483647;
          will-change: transform, opacity;
          animation: mybk-fx-spark-go 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes mybk-fx-spark-go {
          0% { transform: translate(0, 0) scale(1.1); opacity: 1; }
          100% { transform: translate(var(--dx), var(--dy)) scale(0.15); opacity: 0; }
        }
      \`;
      (document.head || document.documentElement).appendChild(style);

      document.addEventListener('pointerdown', (e) => {
        if (!window.__mybkNeonEnabled || e.button !== 0) return;

        const ripple = document.createElement('span');
        ripple.className = 'mybk-fx-ripple';
        ripple.style.left = e.clientX + 'px';
        ripple.style.top = e.clientY + 'px';
        document.documentElement.appendChild(ripple);
        setTimeout(() => ripple.remove(), 540);

        const count = 7;
        for (let i = 0; i < count; i++) {
          const spark = document.createElement('span');
          spark.className = 'mybk-fx-spark';
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
          const dist = 22 + Math.random() * 28;
          const color = COLORS[i % COLORS.length];
          spark.style.left = e.clientX + 'px';
          spark.style.top = e.clientY + 'px';
          spark.style.background = color;
          spark.style.boxShadow = '0 0 10px ' + color;
          spark.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
          spark.style.setProperty('--dy', Math.round(Math.sin(angle) * dist) + 'px');
          document.documentElement.appendChild(spark);
          setTimeout(() => spark.remove(), 520);
        }
      }, { passive: true });

      let rafPending = false;
      let lastEvent = null;
      document.addEventListener('pointermove', (e) => {
        if (!window.__mybkNeonEnabled) return;
        lastEvent = e;
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          if (!lastEvent) return;
          const target = lastEvent.target && lastEvent.target.closest
            ? lastEvent.target.closest(INTERACTIVE_SEL)
            : null;
          if (!target) return;
          const rect = target.getBoundingClientRect();
          target.style.setProperty('--mybk-mx', (lastEvent.clientX - rect.left) + 'px');
          target.style.setProperty('--mybk-my', (lastEvent.clientY - rect.top) + 'px');
        });
      }, { passive: true });

      return { status: 'installed', enabled: window.__mybkNeonEnabled };
    } catch (err) {
      return { status: 'exception', message: String(err && err.message ? err.message : err) };
    }
  })();`;
}

module.exports = {
  buildWebInteractionsScript,
};
