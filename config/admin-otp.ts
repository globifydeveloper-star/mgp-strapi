import type { Core } from '@strapi/strapi';

/**
 * Email OTP (second factor) for the Strapi admin panel login.
 * Read at runtime via strapi.config.get('admin-otp'). See src/utils/admin-login-otp.ts.
 */
const config = ({ env }: Core.Config.Shared.ConfigParams) => ({
  // On by default in production only, so local dev without SMTP still works.
  enabled: env.bool('ADMIN_OTP_ENABLED', env('NODE_ENV') === 'production'),
  // Number of digits in the code.
  length: env.int('ADMIN_OTP_LENGTH', 6),
  // How long a code stays valid.
  ttlMinutes: env.int('ADMIN_OTP_TTL_MINUTES', 5),
  // Wrong codes allowed before the code is discarded and the user must log in again.
  maxAttempts: env.int('ADMIN_OTP_MAX_ATTEMPTS', 5),
  // Minimum gap between two emails to the same user.
  resendCooldownSeconds: env.int('ADMIN_OTP_RESEND_COOLDOWN_SECONDS', 30),
});

export default config;
