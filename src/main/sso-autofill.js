/**
 * Safe, transparent client-side scripts for HCMUT CAS SSO and BK-LMS login handoff.
 * - Never bypasses CAPTCHA or 2FA: if detected, stops immediately and lets user interact.
 * - Never loops on invalid credentials: stops if an error banner is visible on the page.
 */

function buildSsoAutofillScript(username, password) {
  const safeUser = JSON.stringify(String(username || ''));
  const safePass = JSON.stringify(String(password || ''));

  return `(() => {
    try {
      const captchaSelectors = [
        'iframe[src*="recaptcha"]',
        'iframe[src*="hcaptcha"]',
        'iframe[src*="turnstile"]',
        '.g-recaptcha',
        '.h-captcha',
        'input[name*="captcha" i]',
        'input[id*="captcha" i]',
        'input[name*="otp" i]',
        'input[name*="token" i]:not([name="execution"]):not([type="hidden"])'
      ];
      for (const sel of captchaSelectors) {
        if (document.querySelector(sel)) {
          return { status: 'manual_required', reason: 'captcha_or_2fa' };
        }
      }

      const errorEl = document.querySelector('#msg.errors, .errors, .alert-danger, .error-message');
      if (errorEl && errorEl.textContent && errorEl.textContent.trim().length > 0) {
        return { status: 'error_present', message: errorEl.textContent.trim() };
      }

      const userInput = document.querySelector('#username, input[name="username"]');
      const passInput = document.querySelector('#password, input[name="password"]');
      if (!userInput || !passInput) {
        return { status: 'no_form' };
      }

      const setNativeValue = (el, val) => {
        const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (descriptor && descriptor.set) {
          descriptor.set.call(el, val);
        } else {
          el.value = val;
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };

      setNativeValue(userInput, ${safeUser});
      setNativeValue(passInput, ${safePass});

      const form = userInput.closest('form') || document.querySelector('#fm1') || document.querySelector('form');
      const submitBtn = (form || document).querySelector(
        'input[name="submit"], button[name="submit"], button[type="submit"], input[type="submit"], .btn-submit'
      );

      if (submitBtn) {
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
      const ssoLink = document.querySelector(
        'a[href*="sso.hcmut.edu.vn"], a[href*="/auth/cas/"], a[href*="cas/login"], .login-identityprovider-btn'
      );
      if (ssoLink) {
        ssoLink.click();
        return { status: 'clicked_sso' };
      }
      return { status: 'no_sso_button' };
    } catch (err) {
      return { status: 'exception', message: String(err && err.message ? err.message : err) };
    }
  })();`;
}

module.exports = {
  buildSsoAutofillScript,
  buildLmsSsoRedirectScript,
};
