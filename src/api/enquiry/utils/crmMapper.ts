export interface EnquiryForCrm {
  name: string;
  mobile: string;
  email?: string;
  gender?: string;
  interestedInSWJ?: boolean;
  interestedInSWH?: boolean;
  interestedInMGP?: boolean;
  interestedInESwarna?: boolean;
  totalWtGms?: number;
  leadSource?: string;
  leadStatus?: string;
  losingReason?: string;
  followupDate?: string;
  remarks?: string;
  branchCode?: string;
  [key: string]: any;
}

export interface CrmLeadPayload {
  leadId: number;
  uniqCustId: string;
  name: string;
  gender: string;
  mobile: string;
  emailId: string;
  interestedInSWJ: boolean;
  interestedInSWH: boolean;
  interestedInMGP: boolean;
  interestedInESwarna: boolean;
  totalWtGms: number;
  leadSource: string;
  leadStatus: string;
  losingReason: string;
  followupDate: string;
  remarks: string;
  branchCode: string;
}

/** Pure mapping function matching Muthoot Exim CRM /ChannelLead/Upsert payload schema */
export const mapEnquiryToCrm = (enquiry: EnquiryForCrm): CrmLeadPayload => ({
  leadId: 0,
  uniqCustId: '',
  name: enquiry.name,
  gender: enquiry.gender ?? 'Male',
  mobile: enquiry.mobile,
  emailId: enquiry.email ?? '',
  // Website leads are for Muthoot Gold Point only: MGP on, the other products off unless a caller says otherwise.
  interestedInSWJ: enquiry.interestedInSWJ ?? false,
  interestedInSWH: enquiry.interestedInSWH ?? false,
  interestedInMGP: enquiry.interestedInMGP ?? true,
  interestedInESwarna: enquiry.interestedInESwarna ?? false,
  totalWtGms: enquiry.totalWtGms ?? 0,
  leadSource: enquiry.leadSource ?? '',
  leadStatus: enquiry.leadStatus ?? 'Open',
  losingReason: enquiry.losingReason ?? '',
  followupDate: enquiry.followupDate ?? new Date().toISOString(),
  remarks: enquiry.remarks ?? '',
  branchCode: enquiry.branchCode ?? '',
});
