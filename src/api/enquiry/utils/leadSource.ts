// Names whose spelling is more than a capital first letter.
const CHANNEL_NAMES = new Map([
  ['youtube', 'YouTube'],
  ['linkedin', 'LinkedIn'],
  ['whatsapp', 'WhatsApp'],
]);

const MAX_LENGTH = 50;

/**
 * CRM leadSource for a website lead:
 * HOME_PAGE -> MGPWEBSITE_HOME_PAGE, LANDING_PAGE -> the traffic source's name
 * (Facebook, Google, Direct, or the utm_source / referring site for anything else).
 * A landing page lead without a traffic source stays LANDING_PAGE.
 */
export function toCrmLeadSource(source: string, channel?: string): string {
  if (source === 'HOME_PAGE') return 'MGPWEBSITE_HOME_PAGE';
  const key = channel?.trim().toLowerCase();
  if (source !== 'LANDING_PAGE' || !key) return source;
  return CHANNEL_NAMES.get(key) ?? (key[0].toUpperCase() + key.slice(1)).slice(0, MAX_LENGTH);
}
