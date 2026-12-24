import crypto from 'crypto';
import type { Core } from '@strapi/strapi';

/**
 * Email OTP second factor for the Strapi admin login (POST /admin/login).
 *
 * Wraps the admin auth service's checkCredentials, which the login's passport local strategy
 * calls after Strapi's own login rate limit. Once the password is verified:
 *  - no `otp` in the request body -> email a code and fail the login with OTP_REQUIRED
 *  - wrong `otp`                   -> fail with OTP_INVALID (code dropped after maxAttempts)
 *  - right `otp`                   -> let the normal login continue and issue the session
 * The admin UI (src/admin/app.tsx) recognises these messages and asks for the code.
 *
 * Messages are prefixed with a code so the admin UI can tell them apart from other login errors.
 */

type OtpConfig = {
  enabled: boolean;
  length: number;
  ttlMinutes: number;
  maxAttempts: number;
  resendCooldownSeconds: number;
};

type StoredOtp = {
  hash: string;
  expiresAt: number;
  sentAt: number;
  attempts: number;
};

type CredentialsResult = [unknown, any, { message: string }?];

const fail = (code: string, message: string): CredentialsResult => [null, false, { message: `${code}: ${message}` }];

const getConfig = (strapi: Core.Strapi): OtpConfig => ({
  enabled: false,
  length: 6,
  ttlMinutes: 5,
  maxAttempts: 5,
  resendCooldownSeconds: 30,
  ...(strapi.config.get('admin-otp', {}) as Partial<OtpConfig>),
});

const otpStore = (strapi: Core.Strapi) => strapi.store({ type: 'plugin', name: 'admin-login-otp' });

const hashOtp = (userId: string | number, code: string) =>
  crypto
    .createHmac('sha256', process.env.ADMIN_JWT_SECRET || process.env.APP_KEYS || 'admin-otp')
    .update(`${userId}:${code}`)
    .digest('hex');

const safeEqual = (a: string, b: string) => {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

async function sendOtp(strapi: Core.Strapi, user: any, cfg: OtpConfig): Promise<CredentialsResult> {
  const store = otpStore(strapi);
  const key = `user_${user.id}`;
  const now = Date.now();
  const existing = (await store.get({ key })) as StoredOtp | null;

  if (existing && existing.expiresAt > now && now - existing.sentAt < cfg.resendCooldownSeconds * 1000) {
    return fail('OTP_REQUIRED', 'A verification code was just sent to your email. Please wait before requesting another.');
  }

  const code = crypto.randomInt(0, 10 ** cfg.length).toString().padStart(cfg.length, '0');
  const record: StoredOtp = {
    hash: hashOtp(user.id, code),
    expiresAt: now + cfg.ttlMinutes * 60 * 1000,
    sentAt: now,
    attempts: 0,
  };
  await store.set({ key, value: record });

  const name = escapeHtml(user.firstname || user.username || 'there');
  try {
    await strapi.plugin('email').service('email').send({
      to: user.email,
      subject: `Your admin login code: ${code}`,
      text: `Hi ${user.firstname || ''},\n\nYour admin panel login code is ${code}. It expires in ${cfg.ttlMinutes} minutes.\n\nIf you did not try to log in, change your password now.`,
      html: `<p>Hi ${name},</p><p>Your admin panel login code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It expires in ${cfg.ttlMinutes} minutes.</p><p>If you did not try to log in, change your password now.</p>`,
    });
  } catch (err) {
    strapi.log.error(`[admin-otp] failed to email login code to admin user id=${user.id}`, err);
    await store.delete({ key });
    return fail('OTP_SEND_FAILED', 'Could not send the verification code email. Please try again later.');
  }

  strapi.log.info(`[admin-otp] login code sent to admin user id=${user.id}`);
  return fail('OTP_REQUIRED', 'A verification code has been sent to your email.');
}

async function verifyOtp(strapi: Core.Strapi, user: any, otp: string, cfg: OtpConfig): Promise<CredentialsResult | null> {
  const store = otpStore(strapi);
  const key = `user_${user.id}`;
  const record = (await store.get({ key })) as StoredOtp | null;

  if (!record || record.expiresAt <= Date.now()) {
    if (record) await store.delete({ key });
    return fail('OTP_EXPIRED', 'The verification code has expired. Please log in again.');
  }

  if (!safeEqual(record.hash, hashOtp(user.id, otp.trim()))) {
    const attempts = record.attempts + 1;
    if (attempts >= cfg.maxAttempts) {
      await store.delete({ key });
      strapi.log.warn(`[admin-otp] too many wrong codes for admin user id=${user.id}`);
      return fail('OTP_EXPIRED', 'Too many wrong codes. Please log in again.');
    }
    await store.set({ key, value: { ...record, attempts } });
    return fail('OTP_INVALID', `Wrong code. ${cfg.maxAttempts - attempts} attempt(s) left.`);
  }

  await store.delete({ key });
  return null; // verified
}

export function registerAdminLoginOtp(strapi: Core.Strapi) {
  const cfg = getConfig(strapi);
  if (!cfg.enabled) {
    strapi.log.info('[admin-otp] admin login OTP is disabled (ADMIN_OTP_ENABLED=false)');
    return;
  }

  const authService: any = strapi.service('admin::auth');
  const originalCheckCredentials = authService.checkCredentials.bind(authService);

  authService.checkCredentials = async (args: { email: string; password: string }): Promise<CredentialsResult> => {
    const result: CredentialsResult = await originalCheckCredentials(args);
    const [, user] = result;
    if (!user) return result; // bad password / inactive: keep Strapi's own error

    // Only gate the interactive password login, nothing else that might check credentials.
    const ctx: any = strapi.requestContext.get();
    if (!ctx || ctx.method !== 'POST' || !String(ctx.path).endsWith('/admin/login')) return result;

    const otp = ctx.request?.body?.otp;
    if (otp === undefined || otp === null || otp === '') return sendOtp(strapi, user, cfg);
    if (typeof otp !== 'string' || !/^\d+$/.test(otp.trim())) {
      return fail('OTP_INVALID', 'The code must contain digits only.');
    }

    const failure = await verifyOtp(strapi, user, otp, cfg);
    return failure ?? result;
  };

  strapi.log.info('[admin-otp] admin login OTP is enabled');
}
