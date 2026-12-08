/**
 * The CRM rejects a second lead with the same phone number on the same day.
 * Forms check this before sending an OTP or saving a lead, so the visitor is told
 * we already have their request instead of a lead that silently fails in the CRM.
 *
 * "Today" is the India calendar day (IST, UTC+5:30). Leads whose CRM push already
 * failed are ignored, so a visitor whose first lead never reached the CRM can try again.
 * Set LEAD_SAME_DAY_CHECK=false to turn the check off (e.g. when testing with one number).
 */

export const ALREADY_SUBMITTED_TODAY_CODE = 'ALREADY_SUBMITTED_TODAY';
export const ALREADY_SUBMITTED_TODAY_MESSAGE =
  "We've already received your request today. Our team will call you shortly.";

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of the current India calendar day, as a UTC Date. */
export function startOfIstDay(now = new Date()): Date {
  const istMs = now.getTime() + IST_OFFSET_MS;
  return new Date(Math.floor(istMs / DAY_MS) * DAY_MS - IST_OFFSET_MS);
}

export async function hasLeadToday(strapi: any, phone: string): Promise<boolean> {
  if (process.env.LEAD_SAME_DAY_CHECK === 'false') return false;

  try {
    const existing = await strapi.documents('api::all-lead.all-lead').findFirst({
      filters: {
        phone: { $eq: phone },
        createdAt: { $gte: startOfIstDay().toISOString() },
        crmPushStatus: { $ne: 'Failed' },
      },
      fields: ['id'],
    });
    return !!existing;
  } catch (err) {
    // Never block a lead because this lookup failed.
    strapi.log.error('[hasLeadToday] lookup failed, allowing submission:', err);
    return false;
  }
}
