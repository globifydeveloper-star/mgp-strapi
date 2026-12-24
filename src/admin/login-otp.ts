/**
 * Admin login OTP prompt (pairs with src/utils/admin-login-otp.ts on the server).
 *
 * Strapi's login page cannot be extended, so this wraps window.fetch: when POST /admin/login
 * comes back with OTP_REQUIRED, it shows a code dialog and re-sends the same login with `otp`
 * added. The login page only ever sees the final response (success or a normal error message).
 */

type DialogResult = { otp: string } | { resend: true } | null;

const LOGIN_PATH = '/admin/login';

const isLoginRequest = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
  return method === 'POST' && new URL(url, window.location.href).pathname.endsWith(LOGIN_PATH) && typeof init?.body === 'string';
};

/** Returns [code, message] when the response is one of the server's OTP errors. */
const readOtpError = async (res: Response): Promise<[string, string] | null> => {
  if (res.ok) return null;
  try {
    const message: unknown = (await res.clone().json())?.error?.message;
    if (typeof message !== 'string') return null;
    const match = message.match(/^(OTP_[A-Z_]+):\s*(.*)$/);
    return match ? [match[1], match[2]] : null;
  } catch {
    return null;
  }
};

const fakeErrorResponse = (message: string) =>
  new Response(JSON.stringify({ data: null, error: { status: 400, name: 'ApplicationError', message, details: {} } }), {
    status: 400,
    headers: { 'Content-Type': 'application/json' },
  });

/** Replaces the server's "OTP_EXPIRED: ..." text with just the readable part for the login page. */
const withReadableMessage = async (res: Response) => {
  const otpError = await readOtpError(res);
  return otpError ? fakeErrorResponse(otpError[1]) : res;
};

const askForCode = (info: string, error: string): Promise<DialogResult> =>
  new Promise((resolve) => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
      window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const bg = dark ? '#212134' : '#ffffff';
    const fg = dark ? '#ffffff' : '#32324d';
    const muted = dark ? '#a5a5ba' : '#666687';
    const border = dark ? '#4a4a6a' : '#dcdce4';

    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(33,33,52,.6);font-family:inherit';
    overlay.innerHTML = `
      <form style="background:${bg};color:${fg};width:360px;max-width:calc(100vw - 32px);padding:24px;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,.3)">
        <h2 style="margin:0 0 8px;font-size:18px;font-weight:600">Enter verification code</h2>
        <p data-info style="margin:0 0 16px;font-size:14px;color:${muted}"></p>
        <input name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required
          style="width:100%;box-sizing:border-box;padding:10px 12px;font-size:20px;letter-spacing:6px;text-align:center;border:1px solid ${border};border-radius:4px;background:transparent;color:${fg}" />
        <p data-error style="margin:8px 0 0;font-size:13px;color:#ee5e52;min-height:16px"></p>
        <div style="display:flex;gap:8px;justify-content:space-between;margin-top:16px">
          <button type="button" data-resend style="background:none;border:none;color:#7b79ff;cursor:pointer;font-size:14px;padding:0">Resend code</button>
          <span style="display:flex;gap:8px">
            <button type="button" data-cancel style="padding:8px 16px;border:1px solid ${border};border-radius:4px;background:transparent;color:${fg};cursor:pointer">Cancel</button>
            <button type="submit" style="padding:8px 16px;border:none;border-radius:4px;background:#4945ff;color:#fff;cursor:pointer;font-weight:600">Verify</button>
          </span>
        </div>
      </form>`;

    const form = overlay.querySelector('form')!;
    const input = overlay.querySelector('input')!;
    overlay.querySelector('[data-info]')!.textContent = info;
    overlay.querySelector('[data-error]')!.textContent = error;

    const close = (result: DialogResult) => {
      overlay.remove();
      resolve(result);
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const otp = input.value.replace(/\s+/g, '');
      if (otp) close({ otp });
    });
    overlay.querySelector('[data-cancel]')!.addEventListener('click', () => close(null));
    overlay.querySelector('[data-resend]')!.addEventListener('click', () => close({ resend: true }));
    overlay.addEventListener('keydown', (e) => e.key === 'Escape' && close(null));

    document.body.appendChild(overlay);
    input.focus();
  });

export const installAdminLoginOtpPrompt = () => {
  if (typeof window === 'undefined' || (window as any).__adminLoginOtpInstalled) return;
  (window as any).__adminLoginOtpInstalled = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const firstResponse = await originalFetch(input, init);
    if (!isLoginRequest(input, init)) return firstResponse;

    let otpError = await readOtpError(firstResponse);
    if (!otpError || otpError[0] !== 'OTP_REQUIRED') return withReadableMessage(firstResponse);

    const baseBody = JSON.parse(init!.body as string);
    const send = (extra: Record<string, unknown>) =>
      originalFetch(input, { ...init, body: JSON.stringify({ ...baseBody, ...extra }) });

    let info = otpError[1];
    let error = '';

    for (;;) {
      const choice = await askForCode(info, error);
      if (!choice) return fakeErrorResponse('Login cancelled: verification code not entered.');

      if ('resend' in choice) {
        const res = await send({});
        otpError = await readOtpError(res);
        if (!otpError || otpError[0] !== 'OTP_REQUIRED') return withReadableMessage(res);
        info = otpError[1];
        error = '';
        continue;
      }

      const res = await send({ otp: choice.otp });
      otpError = await readOtpError(res);
      if (otpError && otpError[0] === 'OTP_INVALID') {
        error = otpError[1];
        continue;
      }
      // Success, or an error that ends this attempt (expired, too many tries, rate limit...).
      return withReadableMessage(res);
    }
  };
};
