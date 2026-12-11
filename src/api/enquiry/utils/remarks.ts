export interface RemarksParams {
  formType?: string;
  sourceForm?: string;
  enquiryType?: string;
  state?: string;
  city?: string;
  branch?: string;
  branchName?: string;
  branchCode?: string;
  purity?: string;
  weight?: string | number;
  message?: string;
  branchValidated?: boolean;
  /** Traffic source, e.g. facebook / twitter / direct */
  leadChannel?: string;
  utmCampaign?: string;
  /** When the user submitted the form. Defaults to now, since remarks are built at submission time. */
  submittedAt?: Date | string;
}

// e.g. "11-Dec-2026 02:32 PM IST". Always shown in IST, whatever the server's time zone.
function formatSubmittedAt(value: Date | string | undefined): string | undefined {
  const date = value === undefined ? new Date() : new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  return `${parts.day}-${parts.month}-${parts.year} ${parts.hour}:${parts.minute} ${String(parts.dayPeriod).toUpperCase()} IST`;
}

/**
 * Shared helper to format Muthoot CRM `remarks` field uniformly across all forms.
 * Pattern: "[<formType>] <sourceForm> | Submitted: <dd-Mon-yyyy hh:mm AM IST> | Service: <enquiryType> | <city>, <state> | Branch: <branchName> (<branchCode>) | Purity: x | Weight: y g | Msg: <message>"
 * Omit empty parts, cap length at 500 chars.
 */
export function buildRemarks(params: RemarksParams): string {
  const parts: string[] = [];

  // Prefix [formType] + sourceForm
  const headerParts: string[] = [];
  if (params.formType && params.formType.trim()) {
    headerParts.push(`[${params.formType.trim()}]`);
  }
  if (params.sourceForm && params.sourceForm.trim()) {
    headerParts.push(params.sourceForm.trim());
  }
  if (headerParts.length > 0) {
    parts.push(headerParts.join(' '));
  }

  // Submission time, near the front so the 500-char cap never cuts it off.
  // CRM retries can deliver a lead hours later; this keeps the real submission time.
  const submitted = formatSubmittedAt(params.submittedAt);
  if (submitted) {
    parts.push(`Submitted: ${submitted}`);
  }

  // Service / enquiryType
  if (
    params.enquiryType &&
    params.enquiryType.trim() &&
    params.enquiryType.trim() !== params.sourceForm?.trim() &&
    params.enquiryType.trim() !== 'Enquire Now' &&
    params.enquiryType.trim() !== 'Contact Us'
  ) {
    parts.push(`Service: ${params.enquiryType.trim()}`);
  }

  // City & State
  const locationParts = [params.city?.trim(), params.state?.trim()].filter(Boolean);
  if (locationParts.length > 0) {
    parts.push(locationParts.join(', '));
  }

  // Branch Name & Code
  const branchName = params.branchName?.trim() || params.branch?.trim();
  const branchCode = params.branchCode?.trim();
  if (branchName && branchCode) {
    parts.push(`Branch: ${branchName} (${branchCode})`);
  } else if (branchCode) {
    parts.push(`Branch: ${branchCode}`);
  } else if (branchName) {
    parts.push(`Branch: ${branchName}`);
  }

  // Purity
  if (params.purity && String(params.purity).trim()) {
    parts.push(`Purity: ${String(params.purity).trim()}`);
  }

  // Weight
  if (params.weight !== undefined && params.weight !== null && String(params.weight).trim() !== '') {
    parts.push(`Weight: ${String(params.weight).trim()}g`);
  }

  // Traffic source (ad attribution). Placed before the free-text message so it survives the 500-char cap.
  const channel = params.leadChannel?.trim();
  if (channel) {
    const campaign = params.utmCampaign?.trim();
    parts.push(`Lead Source: ${channel}${campaign ? ` (${campaign})` : ''}`);
  }

  // Message
  if (params.message && params.message.trim()) {
    parts.push(`Msg: ${params.message.trim()}`);
  }

  // Branch validation status
  if (params.branchValidated === false) {
    parts.push('Branch unverified');
  }

  const result = parts.join(' | ');
  if (result.length > 500) {
    return result.slice(0, 497) + '...';
  }
  return result;
}
