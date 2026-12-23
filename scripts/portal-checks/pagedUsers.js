// scripts/portal-checks/pagedUsers.js — feat/admin-paging: the mock API's answer for the admin user lists, shaped
// like the server's (services/admin/userList.js): GET /api/admin/users/:role?page=… → one page with total, pages, the
// stat cards and the filter dropdowns; /ids → every matching account; no page → the old full array.
//   const { usersAnswer } = require("./pagedUsers");  usersAnswer(url, list) → the body, or undefined (not a list URL)
const NONE = "__none__";
const norm = (v) => String(v || "").trim().replace(/\s+/g, " ").toLowerCase();
const uniKey = (u) => { const id = u?.university?._id || (u?.university && typeof u.university !== "object" ? u.university : null); const n = norm(u?.universityName); return id ? String(id) : n ? `name:${n}` : NONE; };
const cityKey = (u) => { const c = norm(u?.city); return c ? `city:${c}` : NONE; };

function filtered(list, q) {
  const s = (q.get("q") || "").toLowerCase();
  const status = q.get("status"), ref = q.get("referral"), uni = q.get("university"), city = q.get("city");
  const out = list.filter((u) => {
    const rc = u.referralCount || 0;
    return (!s || [u.name, u.email, u.referralCode, u.brandName, u.companyName].some((x) => x?.toLowerCase().includes(s)))
      && (!status || (status === "verified" ? u.status === "Verified" : u.status !== "Verified"))
      && (!ref || (ref === "high" ? rc >= 10 : ref === "medium" ? rc >= 5 && rc < 10 : ref === "low" ? rc > 0 && rc < 5 : rc === 0))
      && (!uni || uniKey(u) === uni)
      && (!city || cityKey(u) === city);
  });
  const field = q.get("sort") || "name", dir = q.get("dir") === "desc" ? -1 : 1;
  return out.sort((a, b) => { const x = a[field] ?? "", y = b[field] ?? ""; return (typeof x === "string" ? x.localeCompare(String(y)) : x - y) * dir; });
}

function facets(list) {
  const count = (keyOf, labelOf) => {
    const m = new Map();
    for (const u of list) { const k = keyOf(u); const e = m.get(k) || { value: k, label: labelOf(u, k), count: 0 }; e.count++; m.set(k, e); }
    return [...m.values()].sort((a, b) => Number(a.value === NONE) - Number(b.value === NONE) || a.label.localeCompare(b.label));
  };
  return {
    universities: count(uniKey, (u, k) => (k === NONE ? "no university" : u.university?.name || u.universityName)),
    cities: count(cityKey, (u, k) => (k === NONE ? "No city set" : u.city.trim())),
  };
}

function stats(list) {
  const n = (f) => list.filter(f).length;
  const verified = n((u) => u.status === "Verified");
  return { total: list.length, verified, pending: list.length - verified, vip: n((u) => u.isVip), totalReferrals: list.reduce((t, u) => t + (u.referralCount || 0), 0), topReferrers: n((u) => (u.referralCount || 0) >= 10), withLogo: n((u) => u.logo) };
}

function usersAnswer(url, list) {
  const u = new URL(url, "http://mock");
  const m = u.pathname.match(/^\/api\/admin\/users\/(student|brand|employee|traveler|admin)(\/ids)?$/);
  if (!m) return undefined;
  const q = u.searchParams;
  if (m[2]) { const rows = filtered(list, q); return { ids: rows.map(({ _id, name, brandName, companyName, status, accountStatus, role }) => ({ _id, name, brandName, companyName, status, accountStatus, role })), total: rows.length, capped: false }; }
  if (!q.has("page")) return list;
  const rows = filtered(list, q);
  const pageSize = Math.min(100, Math.max(1, Number(q.get("pageSize")) || 50));
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(pages, Math.max(1, Number(q.get("page")) || 1));
  return { items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, pages, stats: stats(list), facets: m[1] === "student" ? facets(list) : { universities: [], cities: [] } };
}

module.exports = { usersAnswer };
