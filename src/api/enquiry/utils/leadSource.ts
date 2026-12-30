// The channel can be any utm_source or referrer host, so only known ones get their own CRM category.
const KNOWN_CHANNELS = new Set([
  'facebook', 'instagram', 'twitter', 'google', 'youtube', 'linkedin', 'bing', 'whatsapp', 'direct',
]);

/**
 * CRM leadSource for a website lead. With CRM_LEAD_SOURCE_PREFIX on:
 * HOME_PAGE -> MGPWEBSITE_HOME_PAGE, LANDING_PAGE + "facebook" -> FACEBOOK_LANDING_PAGE.
 */
export function toCrmLeadSource(strapi: any, source: string, channel?: string): string {
  if (!strapi.config.get('crm.leadSourcePrefix', false)) return source;
  if (source === 'HOME_PAGE') return 'MGPWEBSITE_HOME_PAGE';
  if (source !== 'LANDING_PAGE' || !channel) return source;
  const key = channel.trim().toLowerCase();
  return `${KNOWN_CHANNELS.has(key) ? key.toUpperCase() : 'OTHER'}_LANDING_PAGE`;
}
