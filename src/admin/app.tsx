import React, { useState, useEffect } from 'react';
import { getFetchClient, type StrapiApp } from '@strapi/strapi/admin';
import { installAdminLoginOtpPrompt } from './login-otp';

// Email OTP prompt for the admin login (server side: src/utils/admin-login-otp.ts).
installAdminLoginOtpPrompt();

// Badge colours for Job Application status. Tinted backgrounds keep them readable in light and dark themes.
const APPLICATION_STATUS_COLORS: Record<string, string> = {
  New: '#4c7cf0',
  Shortlisted: '#d08a00',
  Rejected: '#e5484d',
  Hired: '#30a46c',
};

const ApplicationStatusBadge = ({ status }: { status?: string | null }) => {
  const label = status || 'New';
  const color = APPLICATION_STATUS_COLORS[label] || '#8e8ea9';
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: '12px',
        fontSize: '12px',
        fontWeight: 600,
        lineHeight: '18px',
        color,
        backgroundColor: `${color}26`,
        border: `1px solid ${color}66`,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
};

/**
 * strapi-plugin-content-manager-organizer (v2.0.3, latest) loads its sidebar config at admin
 * boot through its own bundled copy of the fetch client. That request can go out before Strapi
 * has refreshed the access token, so it gets a 401, the plugin falls back to its default
 * (ungrouped) menu and never retries.
 * Once Strapi's own client (which refreshes the token, and shares the refresh lock with the rest
 * of the admin) has a valid session, fire the plugin's own reload event so it fetches again.
 */
const ORGANIZER_CONFIG_EVENT = 'cmo:config-updated';
const AUTH_TOKEN_KEY = 'jwtToken';

const hasAdminToken = () =>
  typeof window !== 'undefined' &&
  (!!window.localStorage.getItem(AUTH_TOKEN_KEY) ||
    document.cookie.split(';').some((c) => c.trim().startsWith(`${AUTH_TOKEN_KEY}=`)));

const reloadOrganizerConfigOnceAuthenticated = () => {
  if (typeof window === 'undefined') return;
  const MAX_ATTEMPTS = 5;
  let done = false;
  let inFlight = false;
  let attempts = 0;

  const tryReload = async () => {
    // Only on admin pages with a session; never on the login screen.
    if (done || inFlight || !hasAdminToken() || window.location.pathname.includes('/auth/')) return;
    if (attempts >= MAX_ATTEMPTS) {
      window.clearInterval(timer);
      return;
    }
    attempts += 1;
    inFlight = true;
    try {
      await getFetchClient().get('/admin/users/me');
      done = true;
      window.clearInterval(timer);
      window.dispatchEvent(new CustomEvent(ORGANIZER_CONFIG_EVENT));
    } catch {
      // Not authenticated yet (or session expired: Strapi redirects to login itself). Retry later.
    } finally {
      inFlight = false;
    }
  };

  // Cheap check until the user is logged in, then a single authenticated request.
  const timer = window.setInterval(tryReload, 2000);
  window.setTimeout(tryReload, 500);
};

export default {
  config: {
    locales: [],
  },
  bootstrap(app: StrapiApp) {
    reloadOrganizerConfigOnceAuthenticated();

    const contentManager = app.getPlugin('content-manager');
    if (!contentManager) return;

    // Show Job Application status as a coloured badge in the list view
    app.registerHook('Admin/CM/pages/ListView/inject-column-in-table', ({ displayedHeaders, layout }: any) => {
      if (typeof window === 'undefined' || !window.location.pathname.includes('api::job-application.job-application')) {
        return { displayedHeaders, layout };
      }
      return {
        layout,
        displayedHeaders: displayedHeaders.map((header: any) =>
          header.name === 'applicationStatus'
            ? { ...header, cellFormatter: (row: any) => <ApplicationStatusBadge status={row.applicationStatus} /> }
            : header
        ),
      };
    });

    const downloadAdminFile = async (endpointPath: string, defaultFilename: string) => {
      const loaderId = `admin-download-loader-${Date.now()}`;
      try {
        if (typeof document !== 'undefined') {
          const loaderEl = document.createElement('div');
          loaderEl.id = loaderId;
          loaderEl.innerHTML = `
            <div style="position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0, 0, 0, 0.4); z-index: 99999; display: flex; justify-content: center; align-items: center; color: white; font-family: system-ui, sans-serif;">
              <div style="background: #181826; padding: 24px 40px; border-radius: 8px; box-shadow: 0 4px 24px rgba(0,0,0,0.3); display: flex; flex-direction: column; align-items: center; gap: 12px;">
                <div style="width: 28px; height: 28px; border: 3px solid rgba(255,255,255,0.2); border-top-color: #EBAF20; border-radius: 50%; animation: adminSpin 1s linear infinite;"></div>
                <div style="font-size: 15px; font-weight: 600;">Generating File...</div>
                <div style="font-size: 13px; color: #a5a5ba;">This may take a few moments.</div>
              </div>
              <style>@keyframes adminSpin { to { transform: rotate(360deg); } }</style>
            </div>
          `;
          document.body.appendChild(loaderEl);
        }

        const { get } = getFetchClient();
        const { data: blob, headers } = await get(endpointPath, { responseType: 'blob' } as any);

        const disposition = (headers as Headers).get?.('content-disposition') ?? '';
        let filename = defaultFilename;
        if (disposition) {
          const encodedMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
          const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
          const raw = encodedMatch?.[1] || plainMatch?.[1];
          if (raw) {
            try { filename = decodeURIComponent(raw); }
            catch { filename = raw; }
          }
        }

        const blobUrl = window.URL.createObjectURL(blob as Blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(blobUrl);
      } catch (err) {
        console.error('[Admin Export] Download error:', err);
        const status = (err as any)?.status;
        if (status === 403) {
          alert('Download failed: your admin role is not allowed to export this data. Ask a Super Admin to give your role full read access to this content type.');
        } else if (status === 404) {
          alert('Download failed: the record or file could not be found.');
        } else {
          alert('Download failed: ' + String(err));
        }
      } finally {
        if (typeof document !== 'undefined') {
          const el = document.getElementById(loaderId);
          if (el) el.remove();
        }
      }
    };

    // Injection for List View Actions (Top of list view)
    contentManager.injectComponent('listView', 'actions', {
      name: 'pdf-bulk-export-btn',
      Component: () => {
        if (typeof window === 'undefined') return null;
        const path = window.location.pathname;
        const isJobApp = path.includes('job-application');
        const isContactSub = path.includes('contact-submission');
        const isAllLeads = path.includes('all-lead');

        if (!isJobApp && !isContactSub && !isAllLeads) {
          return null;
        }

        // Parse initial date filter values from URL search params
        const getUrlDate = (keys: string[]) => {
          const params = new URLSearchParams(window.location.search);
          for (const key of keys) {
            const val = params.get(key);
            if (val) return val.slice(0, 10);
          }
          return '';
        };

        const initialFrom = getUrlDate([
          'fromDate',
          'from',
          'filters[$and][0][submittedAt][$gte]',
          'filters[submittedAt][$gte]',
        ]);
        const initialTo = getUrlDate([
          'toDate',
          'to',
          'filters[$and][1][submittedAt][$lte]',
          'filters[submittedAt][$lte]',
        ]);

        const [isFilterOpen, setIsFilterOpen] = useState(false);
        const [selectedTab, setSelectedTab] = useState<'date'>('date');
        const [fromDate, setFromDate] = useState(initialFrom);
        const [toDate, setToDate] = useState(initialTo);
        const [appliedFrom, setAppliedFrom] = useState(initialFrom);
        const [appliedTo, setAppliedTo] = useState(initialTo);

        const handleApplyDateFilter = (startVal = fromDate, endVal = toDate) => {
          const params = new URLSearchParams(window.location.search);

          // Clear previous date filter params
          const keysToDelete: string[] = [];
          params.forEach((_, key) => {
            if (
              key.includes('submittedAt') ||
              key === 'fromDate' ||
              key === 'toDate' ||
              key === 'from' ||
              key === 'to'
            ) {
              keysToDelete.push(key);
            }
          });
          keysToDelete.forEach((k) => params.delete(k));

          // Append after any Content Manager filters (status, job position…) instead of overwriting $and[0]/[1]
          let nextIndex = 0;
          params.forEach((_, key) => {
            const m = key.match(/^filters\[\$and\]\[(\d+)\]/);
            if (m) nextIndex = Math.max(nextIndex, Number(m[1]) + 1);
          });
          if (startVal) {
            params.set(`filters[$and][${nextIndex++}][submittedAt][$gte]`, `${startVal}T00:00:00.000Z`);
            params.set('fromDate', startVal);
          }
          if (endVal) {
            params.set(`filters[$and][${nextIndex++}][submittedAt][$lte]`, `${endVal}T23:59:59.999Z`);
            params.set('toDate', endVal);
          }

          params.set('page', '1');
          setAppliedFrom(startVal);
          setAppliedTo(endVal);
          setIsFilterOpen(false);

          window.location.href = `${window.location.pathname}?${params.toString()}`;
        };

        const handleClearFilter = () => {
          const params = new URLSearchParams(window.location.search);
          const keysToDelete: string[] = [];
          params.forEach((_, key) => {
            if (
              key.includes('submittedAt') ||
              key === 'fromDate' ||
              key === 'toDate' ||
              key === 'from' ||
              key === 'to'
            ) {
              keysToDelete.push(key);
            }
          });
          keysToDelete.forEach((k) => params.delete(k));

          setFromDate('');
          setToDate('');
          setAppliedFrom('');
          setAppliedTo('');
          setIsFilterOpen(false);

          window.location.href = `${window.location.pathname}?${params.toString()}`;
        };

        const handleQuickPreset = (preset: 'today' | '7days' | 'thisMonth') => {
          const now = new Date();
          const todayStr = now.toISOString().slice(0, 10);
          let startStr = todayStr;
          let endStr = todayStr;

          if (preset === '7days') {
            const d = new Date();
            d.setDate(d.getDate() - 6);
            startStr = d.toISOString().slice(0, 10);
          } else if (preset === 'thisMonth') {
            const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
            startStr = firstDay.toISOString().slice(0, 10);
          }

          setFromDate(startStr);
          setToDate(endStr);
          handleApplyDateFilter(startStr, endStr);
        };

        const handleExport = (e: any) => {
          const type = e.target.value;
          e.target.value = ''; // reset
          if (!type) return;

          // Export exactly what the list shows: carry over the Content Manager filters and search
          const q = new URLSearchParams();
          new URLSearchParams(window.location.search).forEach((value, key) => {
            if (key.startsWith('filters[') || key === '_q') q.append(key, value);
          });
          const activeFrom = appliedFrom || fromDate;
          const activeTo = appliedTo || toDate;
          if (activeFrom) q.set('fromDate', activeFrom);
          if (activeTo) q.set('toDate', activeTo);
          const queryStr = q.toString() ? `?${q.toString()}` : '';

          if (isJobApp) {
            if (type === 'pdf') downloadAdminFile(`/api/job-applications/export/pdf${queryStr}`, `Job_Applications_Export_${Date.now()}.pdf`);
            if (type === 'csv') downloadAdminFile(`/api/job-applications/export/csv${queryStr}`, `Job_Applications_Export_${Date.now()}.csv`);
            if (type === 'zip') downloadAdminFile(`/api/job-applications/export/zip${queryStr}`, `Job_Applications_Resumes_${Date.now()}.zip`);
          } else if (isContactSub) {
            if (type === 'pdf') downloadAdminFile(`/api/contact-submissions/export/pdf${queryStr}`, `Contact_Submissions_Export_${Date.now()}.pdf`);
            if (type === 'csv') downloadAdminFile(`/api/contact-submissions/export/csv${queryStr}`, `Contact_Submissions_Export_${Date.now()}.csv`);
          } else if (isAllLeads) {
            if (type === 'pdf') downloadAdminFile(`/api/all-leads/export/pdf${queryStr}`, `All_Leads_Export_${Date.now()}.pdf`);
            if (type === 'csv') downloadAdminFile(`/api/all-leads/export/csv${queryStr}`, `All_Leads_Export_${Date.now()}.csv`);
          }
        };

        const isFiltered = !!(appliedFrom || appliedTo);

        return (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', position: 'relative' }}>
            {/* Active Filter Indicator Badge */}
            {isFiltered && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: '#FEF9E7',
                  border: '1px solid #EBAF20',
                  borderRadius: '16px',
                  padding: '4px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  color: '#0B1536',
                }}
              >
                <span>📅 Filtered: {appliedFrom || 'Any'} to {appliedTo || 'Any'}</span>
                <button
                  type="button"
                  onClick={handleClearFilter}
                  title="Clear Date Filter"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#C0392B',
                    fontWeight: 700,
                    fontSize: '14px',
                    cursor: 'pointer',
                    padding: 0,
                    lineHeight: 1,
                  }}
                >
                  ✕
                </button>
              </div>
            )}

            {/* Filter Button */}
            <button
              type="button"
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                backgroundColor: isFiltered ? '#EBAF20' : '#0B1536',
                color: isFiltered ? '#0B1536' : '#FFFFFF',
                border: '1px solid #EBAF20',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                outline: 'none',
                boxShadow: isFiltered ? '0 0 8px rgba(235, 175, 32, 0.4)' : 'none',
              }}
            >
              <span>🔍 Filter Options</span>
              <span style={{ fontSize: '10px' }}>{isFilterOpen ? '▲' : '▼'}</span>
            </button>

            {/* Filter Dropdown Popover */}
            {isFilterOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: '110%',
                  right: 0,
                  zIndex: 9999,
                  width: '320px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E0E0E0',
                  borderRadius: '8px',
                  boxShadow: '0 10px 25px rgba(0, 0, 0, 0.15)',
                  padding: '16px',
                  color: '#333333',
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: '#0B1536' }}>
                    Filter Submissions
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsFilterOpen(false)}
                    style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#888' }}
                  >
                    ✕
                  </button>
                </div>

                {/* Filter Option Tab Header */}
                <div style={{ display: 'flex', borderBottom: '1px solid #EEE', marginBottom: '12px' }}>
                  <button
                    type="button"
                    onClick={() => setSelectedTab('date')}
                    style={{
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      border: 'none',
                      borderBottom: selectedTab === 'date' ? '2px solid #EBAF20' : 'none',
                      backgroundColor: 'transparent',
                      color: selectedTab === 'date' ? '#0B1536' : '#888',
                      cursor: 'pointer',
                    }}
                  >
                    📅 Date Range
                  </button>
                </div>

                {/* Date Option Controls */}
                {selectedTab === 'date' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#555', marginBottom: '4px' }}>
                        From Date
                      </label>
                      <input
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 10px',
                          fontSize: '12px',
                          border: '1px solid #CCC',
                          borderRadius: '4px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#555', marginBottom: '4px' }}>
                        To Date
                      </label>
                      <input
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '6px 10px',
                          fontSize: '12px',
                          border: '1px solid #CCC',
                          borderRadius: '4px',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>

                    {/* Quick Presets */}
                    <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
                      <button
                        type="button"
                        onClick={() => handleQuickPreset('today')}
                        style={{
                          flex: 1,
                          padding: '4px 6px',
                          fontSize: '10px',
                          fontWeight: 600,
                          backgroundColor: '#F4F6F8',
                          border: '1px solid #DDD',
                          borderRadius: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickPreset('7days')}
                        style={{
                          flex: 1,
                          padding: '4px 6px',
                          fontSize: '10px',
                          fontWeight: 600,
                          backgroundColor: '#F4F6F8',
                          border: '1px solid #DDD',
                          borderRadius: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        Last 7 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickPreset('thisMonth')}
                        style={{
                          flex: 1,
                          padding: '4px 6px',
                          fontSize: '10px',
                          fontWeight: 600,
                          backgroundColor: '#F4F6F8',
                          border: '1px solid #DDD',
                          borderRadius: '4px',
                          cursor: 'pointer',
                        }}
                      >
                        This Month
                      </button>
                    </div>

                    {/* Action Buttons */}
                    <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                      <button
                        type="button"
                        onClick={() => handleApplyDateFilter(fromDate, toDate)}
                        style={{
                          flex: 2,
                          backgroundColor: '#0B1536',
                          color: '#FFFFFF',
                          border: '1px solid #EBAF20',
                          borderRadius: '4px',
                          padding: '8px',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Apply Date Filter
                      </button>
                      <button
                        type="button"
                        onClick={handleClearFilter}
                        style={{
                          flex: 1,
                          backgroundColor: '#F5F5F5',
                          color: '#555',
                          border: '1px solid #CCC',
                          borderRadius: '4px',
                          padding: '8px',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Export Dropdown */}
            <select
              onChange={handleExport}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                backgroundColor: '#0B1536',
                color: '#FFFFFF',
                border: '1px solid #EBAF20',
                borderRadius: '4px',
                padding: '6px 12px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="" style={{ display: 'none' }}>⬇️ Export As...</option>
              <option value="pdf">📄 Export as PDF</option>
              <option value="csv">📊 Export as CSV</option>
              {isJobApp && <option value="zip">🗂️ Export CVs as ZIP</option>}
            </select>
          </div>
        );
      },
    });

    // Strapi 5 edit-view side panels receive the current document ID. The
    // legacy editView/right-links injection zone only receives the model slug.
    const contentManagerApis = contentManager.apis as {
      addEditViewSidePanel: (panels: any[]) => void;
    };

    contentManagerApis.addEditViewSidePanel([
      ({ model, document, documentId }: { model: string; document?: any; documentId?: string }) => {
        const isJobApp = model === 'api::job-application.job-application';
        const isContactSub = model === 'api::contact-submission.contact-submission';

        if (!isJobApp && !isContactSub) {
          return null;
        }

        const docId = documentId || document?.documentId || document?.id;
        if (!docId) return null;

        const handleSinglePdf = () => {
          if (isJobApp) {
            downloadAdminFile(`/api/job-applications/${docId}/pdf`, `Application_${docId}.pdf`);
          } else if (isContactSub) {
            downloadAdminFile(`/api/contact-submissions/${docId}/pdf`, `Contact_Submission_${docId}.pdf`);
          }
        };

        const handleResumeDownload = () => {
          downloadAdminFile(`/api/job-applications/${docId}/resume`, `Resume_${docId}.pdf`);
        };

        return {
          title: 'Downloads',
          content: (
            <div style={{ display: 'flex', width: '100%', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                onClick={handleSinglePdf}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '100%',
                  backgroundColor: '#4945FF',
                  color: '#FFFFFF',
                  border: '1px solid #4945FF',
                  borderRadius: '4px',
                  padding: '8px 12px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Download {isContactSub ? 'Contact Summary (PDF)' : 'Data Summary (PDF)'}
              </button>

              {isJobApp && (
                <button
                  type="button"
                  onClick={handleResumeDownload}
                  disabled={!document?.resume}
                  title={!document?.resume ? 'No CV/Resume was uploaded by this candidate' : undefined}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '100%',
                    backgroundColor: '#FFFFFF',
                    color: document?.resume ? '#4945FF' : '#8E8EA9',
                    border: `1px solid ${document?.resume ? '#4945FF' : '#DCDCE4'}`,
                    borderRadius: '4px',
                    padding: '8px 12px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: document?.resume ? 'pointer' : 'not-allowed',
                  }}
                >
                  Download Uploaded CV/Resume
                </button>
              )}
            </div>
          ),
        };
      },
    ]);
  },
};

