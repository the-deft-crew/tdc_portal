// src/services/analyticsApi.js
// Business analytics (server: routes/analytics.routes.js): read-only figures from authoritative records.
// The server replies { success, data, requestId }; these return `data` and throw an Error with the message.
import api from "./api";

const unwrap = (request) =>
  request
    .then((res) => res.data?.data)
    .catch((e) => {
      const body = e.response?.data || {};
      const err = new Error(body.error?.message || body.message || e.message || "request failed");
      err.code = body.error?.code;
      err.status = e.response?.status;
      throw err;
    });

export const analyticsApi = {
  // range: { from: "YYYY-MM-DD", to: "YYYY-MM-DD" } (Karachi days)
  adminOverview: (range) => unwrap(api.get("/analytics/admin/overview", { params: range })),
  // the metrics + overview pages (one calculation). q: { preset: today|7d|30d|month } or { preset: "custom", from, to }
  adminMetrics: (q) => unwrap(api.get("/analytics/admin/metrics", { params: q })),
  // feat/app-growth: the app growth page (downloads, uninstalls, funnel, accounts, active, features, uninstall signal)
  appGrowth: (q) => unwrap(api.get("/analytics/admin/app-growth", { params: q })),
  // feat/admin-breakdown: students and feature use by university / city (by=university|city|campus_city, + range, university=, city=)
  breakdown: (q) => unwrap(api.get("/analytics/admin/breakdown", { params: q })),
  brandInsights: (range) => unwrap(api.get("/analytics/brands/me", { params: range })),
  employerResults: (range) => unwrap(api.get("/analytics/employers/me", { params: range })),
  // P3d: resume templates, applications with "my tdc resume", interviews, hires, public pages (analytics.view)
  resumeMetrics: () => unwrap(api.get("/analytics/admin/resume-metrics")),
  // feat/coach-guide: the resume coach page (counts only). q: { from, to, university, role }
  coachAnalytics: (q) => unwrap(api.get("/analytics/admin/coach", { params: q })),
};

const day = (d) => new Date(d.getTime() + 5 * 3600e3).toISOString().slice(0, 10); // Karachi date
export const defaultRange = () => ({ from: day(new Date(Date.now() - 29 * 864e5)), to: day(new Date()) });

/** rows [[section, metric, value]] -> a CSV download */
export function downloadCsv(name, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const text = rows.map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default analyticsApi;
