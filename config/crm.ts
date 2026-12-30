import type { Core } from '@strapi/strapi';

export default ({ env }: Core.Config.Shared.ConfigParams) => ({
  baseUrl: env('CRM_BASE_URL', ''),
  timeout: env.int('CRM_TIMEOUT', 10000),
  // true = send prefixed leadSource names: <SOURCE>_LANDING_PAGE and MGPWEBSITE_HOME_PAGE.
  leadSourcePrefix: env.bool('CRM_LEAD_SOURCE_PREFIX', false),
});
