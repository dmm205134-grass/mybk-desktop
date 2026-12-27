/**
 * Safe, reliable client-side scripts for HCMUT CAS SSO and BK-LMS login handoff.
 * - Case-insensitive matching for Moodle CAS links (e.g. ?authCAS=CAS, "Tài khoản HCMUT").
 * - Visibility check on error banners so hidden CAS placeholders never block auto-login.
 * - Never bypasses CAPTCHA or 2FA: if detected, stops immediately and lets user interact.
 */

function buildSsoAutofillScript(username, password) {
  const safeUser = JSON.stringify(String(username || ''));
  const safePass = JSON.stringify(String(password || ''));

  return `(() => {
    try {
      const isVisible = (el) => {
        if (!el) return false;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          return false;
        }
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      };

      const captchaSelectors = [
        'iframe[src*="recaptcha" i]',
        'iframe[src*="hcaptcha" i]',
        'iframe[src*="turnstile" i]',
        '.g-recaptcha',
        '.h-captcha',
        'input[name*="captcha" i]',
        'input[id*="captcha" i]',
        'input[name*="otp" i]',
        'input[name*="token" i]:not([name="execution"]):not([type="hidden"])'
      ];
      for (const sel of captchaSelectors) {
        const found = document.querySelector(sel);
        if (found && isVisible(found)) {
          return { status: 'manual_required', reason: 'captcha_or_2fa' };
        }
      }

      const errorEls = document.querySelectorAll('#msg.errors, .errors, .alert-danger, .error-message');
      for (const errorEl of errorEls) {
        if (isVisible(errorEl) && errorEl.textContent && errorEl.textContent.trim().length > 0) {
          return { status: 'error_present', message: errorEl.textContent.trim() };
        }
      }

      const userInput = document.querySelector('#username, input[name="username" i], input[type="email"]');
      const passInput = document.querySelector('#password, input[name="password" i], input[type="password"]');
      if (!userInput || !passInput) {
        return { status: 'no_form' };
      }

      const setNativeValue = (el, val) => {
        el.focus();
        const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (descriptor && descriptor.set) {
          descriptor.set.call(el, val);
        } else {
          el.value = val;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'a' }));
      };

      setNativeValue(userInput, ${safeUser});
      setNativeValue(passInput, ${safePass});

      const form = userInput.closest('form') || document.querySelector('#fm1') || document.querySelector('form');
      const submitBtn = (form || document).querySelector(
        'input[name="submit" i], button[name="submit" i], button[type="submit"], input[type="submit"], .btn-submit'
      );

      if (submitBtn && !submitBtn.disabled) {
        submitBtn.click();
        return { status: 'submitted' };
      }
      if (form) {
        form.submit();
        return { status: 'submitted' };
      }

      return { status: 'filled_only' };
    } catch (err) {
      return { status: 'exception', message: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function buildLmsSsoRedirectScript() {
  return `(() => {
    try {
      // 1. Direct selector match (case-insensitive for authCAS=CAS, /auth/cas/, sso.hcmut.edu.vn)
      const directSelectors = [
        'a[href*="authCAS" i]',
        'a[href*="sso.hcmut.edu.vn" i]',
        'a[href*="/auth/cas/" i]',
        'a[href*="cas/login" i]',
        '.login-identityprovider-btn',
        '.potentialidp a'
      ];
      for (const sel of directSelectors) {
        const el = document.querySelector(sel);
        if (el) {
          el.click();
          return { status: 'clicked_sso', matched: sel };
        }
      }

      // 2. Fallback text match for "Tài khoản HCMUT" / "HCMUT account" (skip navbar brand links)
      const candidates = document.querySelectorAll('a, button, input[type="button"], input[type="submit"]');
      for (const el of candidates) {
        if (el.closest('header, nav, .navbar, .navbar-brand')) continue;
        if (el.offsetParent === null) continue;
        const text = ((el.textContent || el.value || '')).trim().toLowerCase();
        if (
          text.includes('tài khoản hcmut') ||
          text.includes('hcmut account') ||
          text.includes('bknetid') ||
          (text.includes('hcmut') && (text.includes('đăng nhập') || text.includes('login') || text.includes('sso')))
        ) {
          el.click();
          return { status: 'clicked_sso', matched: 'text:' + text.slice(0, 32) };
        }
      }

      return { status: 'no_sso_button' };
    } catch (err) {
      return { status: 'exception', message: String(err && err.message ? err.message : err) };
    }
  })();`;
}

function buildMyBkLoginClickScript() {
  return `(() => {
    try {
      const links = document.querySelectorAll(
        'a[href*="sso.hcmut.edu.vn" i], a[href*="login" i], button[class*="login" i]'
      );
      for (const loginLink of links) {
        if (loginLink.offsetParent === null) continue;
        const text = (loginLink.textContent || '').trim().toLowerCase();
        if (
          text.includes('đăng nhập') ||
          text.includes('login') ||
          text.includes('sign in') ||
          (loginLink.href && loginLink.href.toLowerCase().includes('sso.hcmut.edu.vn'))
        ) {
          loginLink.click();
          return { status: 'clicked_login', clicked: true };
        }
      }
      return { status: 'already_logged_in_or_no_button', clicked: false };
    } catch (err) {
      return { status: 'exception', message: String(err && err.message ? err.message : err) };
    }
  })();`;
}

module.exports = {
  buildSsoAutofillScript,
  buildLmsSsoRedirectScript,
  buildMyBkLoginClickScript,
};
