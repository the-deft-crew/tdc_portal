// src/services/api.js
// Centralized API layer for the TDC Admin Portal.
// Every endpoint grouped by domain. Uses localStorage token `token`.

import axios from 'axios';
import { API_ORIGIN } from "../config/api";
import { guardAxios } from "../portal/suspension"; // feat/account-suspension: the suspended screen

// ─────────────────────────────────────────────
// Base configuration
// ─────────────────────────────────────────────
const API_BASE =
  
  `${API_ORIGIN}/api`;

const api = axios.create({
  baseURL: API_BASE,
  timeout: 900000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

guardAxios(api);

// Attach token from localStorage
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (err) => Promise.reject(err)
);

// Handle 401 → logout
api.interceptors.response.use(
  (res) => res,
  (err) => {
    // feat/admin-paging: a malformed id (server 400 INVALID_ID, e.g. an old link) is "not found" for every screen
    if (err.response?.status === 400 && err.response.data?.code === 'INVALID_ID') err.response.status = 404;
    if (err.response?.status === 401) {
      // Phase A: an admin session that ended (12 hours idle, signed out elsewhere): the sign-in page says why
      if (/^ADMIN_SESSION_/.test(err.response?.data?.code || "")) { try { sessionStorage.setItem('tdc.signoutReason', err.response.data.message || ""); } catch { /* private mode */ } }
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export default api;

// ═════════════════════════════════════════════
// CREW API
// ═════════════════════════════════════════════
// Push targeting phase 2 (pushTargeting): admin push campaigns (server routes/adminPush.routes.js, /api/admin/push)
const C = (id, rest = "") => `/admin/push/campaigns/${encodeURIComponent(id)}${rest}`;
export const pushCampaignsApi = {
  list: () => api.get('/admin/push/campaigns').then((r) => r.data),
  deepLinks: () => api.get('/admin/push/campaigns/deep-links').then((r) => r.data),
  audiences: () => api.get('/admin/push/audiences').then((r) => r.data),
  // important: counted with the daily / weekly marketing caps skipped (feat/push-reach-admin)
  count: (filters, category, important = false) => api.post('/admin/push/audience/count', { filters, category, campaign: true, important }).then((r) => r.data),
  // who can get a push at all, per role: { at, all, byRole: [{ role, total, reachable, noToken, oldBuild, pushOff }] }
  reach: () => api.get('/admin/push/reach').then((r) => r.data),
  create: (body) => api.post('/admin/push/campaigns', body).then((r) => r.data),
  get: (id) => api.get(C(id)).then((r) => r.data),
  update: (id, body) => api.put(C(id), body).then((r) => r.data),
  remove: (id) => api.delete(C(id)).then((r) => r.data),
  preview: (id, body = {}) => api.post(C(id, '/preview'), body).then((r) => r.data),
  test: (id) => api.post(C(id, '/test')).then((r) => r.data),
  action: (id, action, body = {}) => api.post(C(id, `/${action}`), body).then((r) => r.data), // submit, approve, send, reschedule, pause, resume, cancel
  results: (id) => api.get(C(id, '/results')).then((r) => r.data),
  resultsCsv: (id) => api.get(C(id, '/results.csv'), { responseType: 'blob' }).then((r) => r.data),
};

// feat/email-campaigns: admin e-mail campaigns (server: routes/adminEmail.routes.js; permission email.send)
const EC = (id, rest = "") => `/admin/email/campaigns/${encodeURIComponent(id)}${rest}`;
export const emailCampaignsApi = {
  status: () => api.get("/admin/email/status").then((r) => r.data),
  list: () => api.get("/admin/email/campaigns").then((r) => r.data),
  // audience: { mode: "filters", filters } | { mode: "people", userIds } | { mode: "emails", emails }; kind: news | important
  count: (audience, kind = "news") => api.post("/admin/email/audience/count", { audience, kind }).then((r) => r.data),
  people: (q, role) => api.get("/admin/email/people", { params: { q, ...(role ? { role } : {}) } }).then((r) => r.data),
  groups: () => api.get("/admin/email/groups").then((r) => r.data),
  preview: (content) => api.post("/admin/email/campaigns/preview", content).then((r) => r.data),
  create: (body) => api.post("/admin/email/campaigns", body).then((r) => r.data),
  get: (id) => api.get(EC(id)).then((r) => r.data),
  update: (id, body) => api.put(EC(id), body).then((r) => r.data),
  remove: (id) => api.delete(EC(id)).then((r) => r.data),
  test: (id) => api.post(EC(id, "/test")).then((r) => r.data),
  action: (id, action, body = {}) => api.post(EC(id, `/${action}`), body).then((r) => r.data), // send, pause, resume, cancel
  results: (id) => api.get(EC(id, "/results")).then((r) => r.data),
  // feat/email-campaigns-redesign: the list, read only, 50 a page: { page, limit, status, q } → { items, page, limit, total, pages }
  recipients: (id, params = {}) => api.get(EC(id, "/recipients"), { params }).then((r) => r.data),
};

export const crewApi = {
  // Inbox — pending posts + applications
  inbox: () => api.get('/admin/crew/inbox').then((r) => r.data),
  // feat/ambassador-popup: the new-student popup's counts (counts only)
  popupStats: () => api.get('/admin/crew/popup-stats').then((r) => r.data),

  // Partners
  // P2: optional { university } (a University id or name); none = every partner, as before
  partners: (params) => api.get('/admin/crew/partners', params ? { params } : undefined).then((r) => r.data),
  partner: (userId) => api.get(`/admin/crew/partners/${userId}`).then((r) => r.data),
  addPartner: (payload) => api.post('/admin/crew/partners', payload).then((r) => r.data),
  removePartner: (userId) => api.delete(`/admin/crew/partners/${userId}`),

  // Reviews
  reviewPost: (postId, status, reach) =>
    api.post(`/admin/crew/posts/${postId}/review`, { status, reach }).then((r) => r.data),
  // P2: an optional note to the student (shown in the app)
  reviewApplication: (appId, status, note) =>
    api.post(`/admin/crew/partners/applications/${appId}/review`, note ? { status, note } : { status }).then((r) => r.data),
  // the website form's applications (no account): the decision and an internal note
  reviewWebApplication: (id, status, note) =>
    api.post(`/admin/crew/web-applications/${id}/review`, note ? { status, note } : { status }).then((r) => r.data),

  // Campaigns
  campaigns: () => api.get('/admin/crew/campaigns').then((r) => r.data),
  createCampaign: (payload) =>
    api.post('/admin/crew/campaigns', payload).then((r) => r.data),
  updateCampaign: (id, payload) =>
    api.put(`/admin/crew/campaigns/${id}`, payload).then((r) => r.data),
  endCampaign: (id) => api.post(`/admin/crew/campaigns/${id}/end`).then((r) => r.data),
  deleteCampaign: (id) => api.delete(`/admin/crew/campaigns/${id}`),

  // Credentials
  credentials: () => api.get('/admin/crew/credentials').then((r) => r.data),
  issueCredential: (payload) =>
    api.post('/admin/crew/credentials', payload).then((r) => r.data),
  // feat/crew-admin-redesign: the checked revoke (404 for a wrong id; the old DELETE answered 204 / 500)
  revokeCredential: (id) => api.post(`/admin/crew/credentials/${id}/revoke`).then((r) => r.data),
  // the issue form's student search (name, e-mail, roll no or id; credentials.issue)
  searchStudents: (q) => api.get('/admin/crew/students', { params: { q } }).then((r) => r.data),
  // the create-campaign form's brand list (approved brands)
  brands: () => api.get('/engagement/brands').then((r) => r.data),
  // P2-5: a draft letter's text, approve (→ issued), the PDF (a Blob, drafts too)
  updateCredential: (id, payload) => api.put(`/admin/crew/credentials/${id}`, payload).then((r) => r.data),
  approveCredential: (id) => api.post(`/admin/crew/credentials/${id}/approve`).then((r) => r.data),
  credentialPdf: (id) => api.get(`/admin/crew/credentials/${id}/pdf`, { responseType: 'blob' }).then((r) => r.data),

  // Points & Badges
  adjustPoints: (userId, delta, note) =>
    api.post('/admin/crew/points/award', { userId, delta, note }).then((r) => r.data),
  awardBadge: (userId, badgeId) =>
    api.post('/admin/crew/badges/award', { userId, badgeId }).then((r) => r.data),

  // Settings
  settings: () => api.get('/admin/crew/settings').then((r) => r.data),
};

// P2: public crew calls (no sign-in): verify a credential (the QR on the PDF), and whether the web ambassador page
// sends students to the app (ambassadorV2 on for everyone)
export const crewPublicApi = {
  verify: (id) => api.get(`/crew/verify/${encodeURIComponent(id)}`).then((r) => r.data?.data),
  config: () => api.get('/crew/config').then((r) => r.data),
  // the web /ambassador form (no sign-in): kept for the admin Crew Inbox and e-mailed to HR by the server
  apply: (form) => api.post('/crew/web-applications', form).then((r) => r.data),
};

// ═════════════════════════════════════════════
// ENGAGEMENT API
// ═════════════════════════════════════════════
export const engagementApi = {
  
  // ─── Metrics ───
  metrics: (weeks = 8) =>
    api.get('/admin/engagement/metrics', { params: { weeks } }).then((r) => r.data),
  // N-6: the push report (tracked pushes only)
  pushReport: (days = 14) =>
    api.get('/admin/engagement/push-report', { params: { days } }).then((r) => r.data),
// ─── Drilldown (click a metric → see users) ───  🆕
  drilldown: (params = {}) =>
    api.get('/admin/engagement/drilldown', { params }).then((r) => r.data),
  // ─── Profiles ───
  profiles: (params = {}) =>
    api.get('/admin/engagement/profiles', { params }).then((r) => r.data),

  // ─── Drops ───
  listDrops: (from, to) =>
    api.get('/admin/engagement/drops', { params: { from, to } }).then((r) => r.data),
  getDrop: (dayKey) =>
    api.get(`/admin/engagement/drops/${dayKey}`).then((r) => r.data),
  createDrop: (payload) =>
    api.post('/admin/engagement/drops', payload).then((r) => r.data),
  updateDrop: (dayKey, payload) =>
    api.put(`/admin/engagement/drops/${dayKey}`, payload).then((r) => r.data),
  publishNow: (dayKey) =>
    api.post(`/admin/engagement/drops/${dayKey}/publish-now`).then((r) => r.data),
  deleteDrop: (dayKey) =>
    api.delete(`/admin/engagement/drops/${dayKey}`).then((r) => r.data),
  dropResults: (dayKey) =>
    api.get(`/admin/engagement/drops/${dayKey}/results`).then((r) => r.data),

  // ─── Rewards (admin) ───
listVoucherGroups: () => api.get('/admin/engagement/voucher-groups').then(r => r.data),
createVoucherGroup: (payload) => api.post('/admin/engagement/voucher-groups', payload).then(r => r.data),
updateVoucherGroup: (id, payload) => api.put(`/admin/engagement/voucher-groups/${id}`, payload).then(r => r.data),
deleteVoucherGroup: (id) => api.delete(`/admin/engagement/voucher-groups/${id}`).then(r => r.data),
listVoucherCampaigns: () => api.get('/admin/engagement/voucher-campaigns').then(r => r.data),
createVoucherCampaign: (payload) => api.post('/admin/engagement/voucher-campaigns', payload).then(r => r.data),
reviewVoucherCampaign: (id, action) => api.post(`/admin/engagement/voucher-campaigns/${id}/review`, { action }).then(r => r.data),
getVoucherCampaignReport: (id, params) => api.get(`/admin/engagement/voucher-campaigns/${id}/report`, { params }).then(r => r.data),
setVoucherCampaignActive: (id, active) => api.patch(`/admin/engagement/voucher-campaigns/${id}`, { active }).then(r => r.data),

listRewards: () =>
  api.get('/admin/engagement/rewards').then((r) => r.data),

listBrands: () =>
  api.get('/engagement/brands').then((r) => r.data),

rewardAudienceOptions: (brandId) =>
  api.get('/admin/engagement/reward-audience', { params: { brandId } }).then((r) => r.data),

previewRewardAudience: (audience) =>
  api.post('/admin/engagement/reward-audience/preview', { audience }).then((r) => r.data),

searchRewardStudents: (q, signal) =>
  api.get('/admin/engagement/reward-students', { params: { q }, signal }).then((r) => r.data),

createReward: (payload) =>
  api.post('/admin/engagement/rewards', payload).then((r) => r.data),

updateReward: (id, payload) =>
  api.put(`/admin/engagement/rewards/${id}`, payload).then((r) => r.data),

deleteReward: (id) =>
  api.delete(`/admin/engagement/rewards/${id}`).then((r) => r.data),

toggleReward: (id, active) =>
  api.put(`/admin/engagement/rewards/${id}`, { active }).then((r) => r.data),

rewardRedemptions: (id) =>
  api.get(`/admin/engagement/rewards/${id}/redemptions`).then((r) => r.data),

cancelRedemption: (id) =>
  api.post(`/admin/engagement/redemptions/${id}/cancel`).then((r) => r.data),

  // ─── Points / Badges ───
  adjustPoints: (userId, delta, note) =>
    api.post('/admin/engagement/points/adjust', { userId, delta, note }).then((r) => r.data),
  awardBadge: (userId, badgeId) =>
    api.post('/admin/engagement/badges/award', { userId, badgeId }).then((r) => r.data),
  userLedger: (userId, limit = 50) =>
    api.get(`/admin/engagement/users/${userId}/ledger`, { params: { limit } }).then((r) => r.data),

  // ─── Push — Test ───
  testPush: (payload) =>
    api.post('/admin/engagement/test-push', payload).then((r) => r.data),

  // ─── Push — Logs ───
  pushLogs: (params = {}) =>
    api.get('/admin/engagement/push-logs', { params }).then((r) => r.data),

  // ─── Push — Broadcasts ───
  broadcastAppUpdate: (payload) =>
    api.post('/admin/engagement/broadcast/app-update', payload).then((r) => r.data),
  broadcastFreezeReset: () =>
    api.post('/admin/engagement/broadcast/freeze-reset').then((r) => r.data),
  broadcastCustom: (payload) =>
    api.post('/admin/engagement/broadcast/custom', payload).then((r) => r.data),

  // ─── Push — Manual Nudges ───
  nudgeFeature: (userId) =>
    api.post(`/admin/engagement/nudge/feature/${userId}`).then((r) => r.data),
  nudgeWinBack: (userId, days = 7) =>
    api.post(`/admin/engagement/nudge/win-back/${userId}`, { days }).then((r) => r.data),
  // every inactive student / streak at risk, found and sent to by the server: kind win_back | streak
  nudgeTargets: (kind, limit = 50) =>
    api.get('/admin/engagement/nudge-targets', { params: { kind, limit } }).then((r) => r.data),
  nudgeBulk: (kind) =>
    api.post('/admin/engagement/nudge-bulk', { kind }).then((r) => r.data),
  nudgeStreak: (userId) =>
    api.post(`/admin/engagement/nudge/streak/${userId}`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// BRAND API
// ═════════════════════════════════════════════
export const brandApi = {
  campaigns: () => api.get('/brand/campaigns').then((r) => r.data),
  campaign: (id) => api.get(`/brand/campaigns/${id}`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// USERS API
// ═════════════════════════════════════════════
export const usersApi = {
  // Get all users
  all: () => api.get('/admin/users/all').then((r) => r.data),

  // Get users by role
  byRole: (role) => api.get(`/admin/users/${role}`).then((r) => r.data),

  // Get user details
  details: (id) => api.get(`/admin/users/details/${id}`).then((r) => r.data),

  // Credentials list (email + role)
  credentials: (role) =>
    api.get(`/admin/users/credentials/${role}`).then((r) => r.data),

  // Create user
  create: (payload) => api.post('/admin/users/create', payload).then((r) => r.data),

  // Update role
  updateRole: (id, role) =>
    api.put(`/admin/users/role/${id}`, { role }).then((r) => r.data),

  // Reset password
  resetPassword: (id, newPassword) =>
    api.post(`/admin/users/reset-password/${id}`, { newPassword }).then((r) => r.data),

  // Get password (admin only)
  getPassword: (id) =>
    api.get(`/admin/users/password/${id}`).then((r) => r.data),

  // Delete an account for good: preview (counts, the name to type, enabled) and the delete itself
  deletePreview: (id) =>
    api.get(`/admin/users/${id}/delete-preview`).then((r) => r.data),
  // reason: required by the server for employer and organizer accounts (preview.reasonRequired, reasonMin)
  deleteAccount: (id, confirmName, reason) =>
    api.delete(`/admin/users/${id}`, { data: reason ? { confirmName, reason } : { confirmName } }).then((r) => r.data),

  // Approve / toggle verification
  approveUser: (id) =>
    api.post(`/admin/approve-user/${id}`).then((r) => r.data),

  // Verify
  verifyUser: (targetUserId) =>
    api.patch(`/admin/verify-user/${targetUserId}`).then((r) => r.data),

  // Delete
  delete: (id) => api.delete(`/admin/users/${id}`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// OFFERS API
// ═════════════════════════════════════════════
export const offersApi = {
  // Get all offer images (approved brands only)
  imagesAll: (params = {}) =>
    api.get('/offers/images/all', { params }).then((r) => r.data),

  // Get single offer image
  image: (offerId) =>
    api.get(`/offers/${offerId}/image`).then((r) => r.data),

  // Brand offers
  byBrand: (brandId) =>
    api.get(`/offers/brand/${brandId}`).then((r) => r.data),

  // Promo info for a specific offer
  promoInfo: (offerId) =>
    api.get(`/offers/${offerId}/promo-info`).then((r) => r.data),

  // Claimed users for current brand
  claimedUsers: () => api.get('/offers/claimed-users').then((r) => r.data),

  // Savings report for current brand
  savingsReport: () => api.get('/offers/savings-report').then((r) => r.data),

  // Brand redemptions (admin view)
  brandRedemptions: (brandId) =>
    api.get(`/offers/brand/${brandId}/redemptions`).then((r) => r.data),

  // Admin — all brands revenue summary
  adminBrandsRevenue: () =>
    api.get('/offers/admin/brands-revenue').then((r) => r.data),

  // Public list of brands (with offers count)
  publicBrands: () => api.get('/offers/brandss').then((r) => r.data),
};

// ═════════════════════════════════════════════
// JOBS API
// ═════════════════════════════════════════════
export const jobsApi = {
  // Admin — all jobs
  all: (params = {}) => api.get('/jobs/all', { params }).then((r) => r.data),

  // My jobs (posted by current user)
  myJobs: () => api.get('/jobs/my-jobs').then((r) => r.data),

  // Public — all external jobs
  publicAll: (params = {}) =>
    api.get('/jobs/public/all', { params }).then((r) => r.data),

  // Public — TDC internal jobs
  publicTdc: (params = {}) =>
    api.get('/jobs/public/tdc', { params }).then((r) => r.data),

  // Single job
  publicJob: (id) => api.get(`/jobs/public/job/${id}`).then((r) => r.data),

  // Filters
  filters: () => api.get('/jobs/public/filters').then((r) => r.data),

  // Add job
  add: (payload) => api.post('/jobs/add', payload).then((r) => r.data),

  // Update job
  update: (id, payload) => api.put(`/jobs/update/${id}`, payload).then((r) => r.data),

  // Toggle active
  toggle: (id) => api.patch(`/jobs/toggle/${id}`).then((r) => r.data),

  // Delete
  delete: (id) => api.delete(`/jobs/delete/${id}`).then((r) => r.data),

  // Stats
  stats: () => api.get('/jobs/stats').then((r) => r.data),

  // Applications
  myApplications: () => api.get('/jobs/my-applications').then((r) => r.data),
  jobApplications: (jobId) =>
    api.get(`/jobs/job/${jobId}/applications`).then((r) => r.data),
  updateApplicationStatus: (id, status) =>
    api.patch(`/jobs/application/${id}/status`, { status }).then((r) => r.data),

  // Interviews
  interviewsAll: () => api.get('/jobs/interviews/all').then((r) => r.data),
  interviewsUpcoming: () => api.get('/jobs/interviews/upcoming').then((r) => r.data),
  scheduleInterview: (payload) =>
    api.post('/jobs/interviews/schedule', payload).then((r) => r.data),

  // Candidates
  candidatesAll: (params = {}) =>
    api.get('/jobs/candidates/all', { params }).then((r) => r.data),
  candidate: (id) => api.get(`/jobs/candidates/${id}`).then((r) => r.data),
  bulkUpdateStatus: (payload) =>
    api.patch('/jobs/candidates/bulk-status', payload).then((r) => r.data),

  // Bookmarks
  bookmarks: () => api.get('/jobs/bookmarks').then((r) => r.data),
  bookmarkJob: (jobId) => api.post(`/jobs/bookmarks/${jobId}`).then((r) => r.data),
  unbookmarkJob: (jobId) => api.delete(`/jobs/bookmarks/${jobId}`).then((r) => r.data),

  // Recommendations
  recommendations: (params = {}) =>
    api.get('/jobs/recommendations', { params }).then((r) => r.data),
  topRecommendations: (limit = 5) =>
    api.get('/jobs/recommendations/top', { params: { limit } }).then((r) => r.data),
  feed: (params = {}) => api.get('/jobs/feed', { params }).then((r) => r.data),
  similarJobs: (jobId, limit = 6) =>
    api.get(`/jobs/similar/${jobId}`, { params: { limit } }).then((r) => r.data),

  // Skill gap
  skillGap: (jobId, resumeId) =>
    api.get(`/jobs/${jobId}/skill-gap`, { params: { resumeId } }).then((r) => r.data),
  validateApplication: (jobId, resumeId) =>
    api.post(`/jobs/${jobId}/validate-application`, { resumeId }).then((r) => r.data),
  atsScore: (jobId) =>
    api.get(`/jobs/${jobId}/ats-score`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// EVENTS API
// ═════════════════════════════════════════════
export const eventsApi = {
  // Feed
  feed: (params = {}) => api.get('/events/feed', { params }).then((r) => r.data),
  latest: () => api.get('/events/latest').then((r) => r.data),
  search: (q) => api.get('/events/search', { params: { q } }).then((r) => r.data),
  byCategory: (category) =>
    api.get(`/events/category/${category}`).then((r) => r.data),

  // Single event
  event: (id) => api.get(`/events/${id}`).then((r) => r.data),

  // Create / update
  create: (payload) => api.post('/events/create', payload).then((r) => r.data),
  update: (id, payload) => api.put(`/events/${id}`, payload).then((r) => r.data),
  delete: (id) => api.delete(`/events/${id}`).then((r) => r.data),

  // Registrations
  register: (payload) => api.post('/events/register', payload).then((r) => r.data),
  cancelRegistration: (eventId) =>
    api.delete(`/events/register/${eventId}`).then((r) => r.data),
  myRegistrations: () => api.get('/events/my-registrations').then((r) => r.data),
  eventRegistrations: (eventId) =>
    api.get(`/events/registrations/${eventId}`).then((r) => r.data),

  // Notifications
  notifications: () => api.get('/events/notifications').then((r) => r.data),
  unreadCount: () => api.get('/events/notifications/unread/count').then((r) => r.data),
  markRead: (id) =>
    api.put(`/events/notifications/${id}/read`).then((r) => r.data),

  // Admin
  adminStats: () => api.get('/events/admin/stats').then((r) => r.data),
  adminModerate: (id, payload) =>
    api.patch(`/events/admin/moderate/${id}`, payload).then((r) => r.data),
  importCsv: (formData) =>
    api
      .post('/events/admin/import-csv', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data),
  sync: (provider) =>
    api.post('/events/sync', { provider }).then((r) => r.data),
  expire: () => api.patch('/events/expire').then((r) => r.data),
  deleteExpired: () => api.delete('/events/expired').then((r) => r.data),
};

// ═════════════════════════════════════════════
// EXCHANGE API (Scholarships / Programs)
// ═════════════════════════════════════════════
export const exchangeApi = {
  // Public
  all: () => api.get('/admin/exchange/all').then((r) => r.data),

  // Admin
  allAdmin: () => api.get('/admin/exchange/all-admin').then((r) => r.data),

  // Create
  add: (payload) => api.post('/admin/exchange/add', payload).then((r) => r.data),

  // Bulk import
  bulkImport: (formData) =>
    api
      .post('/admin/exchange/bulk-import', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data),

  // Update
  update: (id, payload) =>
    api.put(`/admin/exchange/update/${id}`, payload).then((r) => r.data),

  // Toggle active
  toggle: (id) =>
    api.patch(`/admin/exchange/toggle/${id}`).then((r) => r.data),

  // Delete
  delete: (id) => api.delete(`/admin/exchange/delete/${id}`).then((r) => r.data),

  // Applications
  applications: (programId) =>
    api.get(`/admin/exchange/applications/${programId}`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// TRAVEL / PACKAGES API
// ═════════════════════════════════════════════
export const travelApi = {
  // Packages
  packagesAll: () => api.get('/admin/packages/all').then((r) => r.data),
  createPackage: (formData) =>
    api
      .post('/admin/packages/create', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data),
  updatePackage: (id, formData) =>
    api
      .put(`/admin/packages/update/${id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data),
  deletePackage: (id) =>
    api.delete(`/admin/packages/delete/${id}`).then((r) => r.data),

  // Bookings
  bookingsAll: () => api.get('/admin/bookings/all').then((r) => r.data),
  updateBooking: (id, payload) =>
    api.put(`/admin/bookings/${id}`, payload).then((r) => r.data),
  deleteBooking: (id) =>
    api.delete(`/admin/bookings/${id}`).then((r) => r.data),
  bookingsStats: () => api.get('/admin/bookings/stats').then((r) => r.data),
};

// ═════════════════════════════════════════════
// CARDS / VIP MEMBERSHIP API
// ═════════════════════════════════════════════
export const cardsApi = {
  // Pending cards
  pendingCards: () => api.get('/admin/pending-cards').then((r) => r.data),
  pendingPayments: () => api.get('/admin/pending-payments').then((r) => r.data),

  // Stats
  stats: () => api.get('/admin/card-stats').then((r) => r.data),

  // Logistics
  logisticsByStatus: (status) =>
    api.get(`/admin/logistics/${status}`).then((r) => r.data),
  bulkUpdateStatus: (payload) =>
    api.post('/admin/bulk-update-status', payload).then((r) => r.data),

  // Payments
  approvePayment: (id) =>
    api.post(`/admin/approve-payment/${id}`).then((r) => r.data),
  rejectPayment: (id) =>
    api.post(`/admin/reject-payment/${id}`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// SLIDER / OFFERS API
// ═════════════════════════════════════════════
export const sliderApi = {
  all: (type) => api.get('/admin/all', { params: { type } }).then((r) => r.data),

  add: (formData) =>
    api
      .post('/admin/add', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data),

  toggle: (id) => api.patch(`/admin/toggle/${id}`).then((r) => r.data),

  delete: (id) => api.delete(`/admin/delete/${id}`).then((r) => r.data),
};

// ═════════════════════════════════════════════
// NOTIFICATIONS API
// ═════════════════════════════════════════════
export const notificationsApi = {
  send: (payload) => api.post('/notification/send', payload).then((r) => r.data),
  myNotifications: () => api.get('/notification/my-notifications').then((r) => r.data),
  unreadCount: () => api.get('/notification/unread-count').then((r) => r.data),
  markRead: (id) => api.patch(`/notification/mark-read/${id}`).then((r) => r.data),
  markAllRead: () => api.put('/notification/mark-all-read').then((r) => r.data),
  delete: (id) => api.delete(`/notification/delete/${id}`).then((r) => r.data),
  clearAll: () => api.delete('/notification/clear-all').then((r) => r.data),
};

// ═════════════════════════════════════════════
// SOCIAL / MODERATION API
// ═════════════════════════════════════════════
export const socialApi = {
  // Feed
  feed: (params = {}) => api.get('/social/feed', { params }).then((r) => r.data),

  // Reports
  reports: (params = {}) =>
    api.get('/social/admin/reports', { params }).then((r) => r.data),
  reportDetails: (reportId) =>
    api.get(`/social/admin/reports/${reportId}`).then((r) => r.data),
  updateReport: (reportId, payload) =>
    api.put(`/social/admin/reports/${reportId}`, payload).then((r) => r.data),
  takeAction: (reportId, payload) =>
    api.post(`/social/admin/reports/${reportId}/action`, payload).then((r) => r.data),
  reportsStats: () => api.get('/social/admin/reports/stats').then((r) => r.data),
  pendingReportsCount: () =>
    api.get('/social/admin/reports/pending-count').then((r) => r.data),

  // Blocked users
  blockedUsers: () => api.get('/social/user/blocked').then((r) => r.data),
};

// ═════════════════════════════════════════════
// HELPERS
// ═════════════════════════════════════════════
export const API_BASE_URL = API_BASE;