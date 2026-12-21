// src/screens/emailCampaigns/shared.js: words, tones and helpers the e-mail campaign screens share
// (feat/email-campaigns-redesign). No server calls here. Dates are Karachi time, written DD/MM/YYYY HH:mm.
import React from "react";
import { Pill } from "../../portal/kit";

export const STATUS = {
  draft: ["draft", "sand"], scheduled: ["scheduled", "blue"], preparing: ["preparing the list", "sky"], sending: ["sending", "sky"],
  paused: ["paused", "yellow"], sent: ["sent", "green"], cancelled: ["cancelled", "red"], failed: ["failed", "red"],
};
export const KIND = { news: ["news & offers", "blue"], important: ["important notice", "red"] };
export const USER_TYPES = [["student", "students"], ["brand", "brands"], ["employee", "employers"], ["organizer", "event organizers"], ["traveler", "travelers"]];
export const ROLE_WORD = { student: "student", brand: "brand", employee: "employer", organizer: "organizer", traveler: "traveler" };
export const UNI_TYPES = [["university", "universities"], ["college", "colleges"], ["school", "schools"]];
export const QUICK_CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad"];
export const LIMITS = { subject: 120, preheader: 140, heading: 120, body: 6000 };
export const PLACEHOLDERS = ["first_name", "university", "city"];
export const MAX_LIST = 2000;
export const EMPTY = { name: "", kind: "news", audience: { mode: "filters", filters: {}, userIds: [], emails: [] }, subject: "", preheader: "", heading: "", body: "", button: { label: "", url: "" }, imageUrl: "", replyTo: "", noticeReason: "", consentConfirmed: false };
// fix/email-campaign-safety: an important notice (email.notice) needs a reason and this typed confirm (the server's words)
export const NOTICE_CONFIRM = "send to unsubscribed";
export const NOTICE_MIN = 15;
// a recipient's status on the results page
export const RECIPIENT = { queued: ["still to send", "sky"], sent: ["sent", "green"], failed: ["failed", "red"], skipped: ["skipped", "yellow"] };

export const errText = (e) => e?.response?.data?.message || (e?.response ? "the server said no. try again in a moment." : "couldn't reach the server. check your connection and try again.");
export const fmtN = (n) => Number(n || 0).toLocaleString("en-US");
export const people = (n) => `${fmtN(n)} ${n === 1 ? "person" : "people"}`;

// ── Karachi time, DD/MM/YYYY ──
const PARTS = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const partsOf = (d) => Object.fromEntries(PARTS.formatToParts(d).map((p) => [p.type, p.value]));
const p2 = (n) => String(n).padStart(2, "0");
/** an ISO time → "21/12/2026 11:00" (Karachi) */
export const karachiText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = partsOf(d);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
};
/** the server's Karachi "2026-12-28 10:00" → "28/12/2026 10:00" */
export const ymdText = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(s || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : "";
};
/** now in Karachi as "YYYY-MM-DDTHH:mm" (compares as text with toScheduleAt's answer) */
export const karachiNowKey = () => { const p = partsOf(new Date()); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
/** typed "DD/MM/YYYY" + "HH:mm" → the "YYYY-MM-DDTHH:mm" Karachi time the server takes; null when it isn't a real date */
export const toScheduleAt = (date, time) => {
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(date || "").trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(String(time || "").trim());
  if (!d || !t) return null;
  const [day, mon, yr, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  if (mon < 1 || mon > 12 || day < 1 || h > 23 || mi > 59) return null;
  if (day > new Date(Date.UTC(yr, mon, 0)).getUTCDate()) return null;
  return `${yr}-${p2(mon)}-${p2(day)}T${p2(h)}:${p2(mi)}`;
};
/** "YYYY-MM-DD HH:mm" (or with T) → { date: "DD/MM/YYYY", time: "HH:mm" } */
export const splitSchedule = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(s || ""));
  return m ? { date: `${m[3]}/${m[2]}/${m[1]}`, time: `${m[4]}:${m[5]}` } : { date: "", time: "" };
};
/** typing a date: digits only, the slashes added (2112 → 21/12) */
export const maskDate = (v) => {
  const d = String(v || "").replace(/\D/g, "").slice(0, 8);
  return d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};
export const maskTime = (v) => {
  const d = String(v || "").replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};

/** pasted text → addresses (the server checks them again) */
export const parseEmails = (text) => [...new Set(String(text || "").split(/[\s,;]+/).map((x) => x.trim().replace(/^<|>$/g, "").toLowerCase()).filter(Boolean))];
export const looksLikeEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);

export function StatusPill({ status }) {
  const [label, tone] = STATUS[status] || [status, "sand"];
  return <Pill tone={tone}>{label}</Pill>;
}
export function KindPill({ kind }) {
  const [label, tone] = KIND[kind] || KIND.news;
  return <Pill tone={tone}>{label}</Pill>;
}

/** the audience a campaign row (or a loaded campaign) was saved with, as the body the server takes */
export const audienceBody = (a = {}) => (a.mode === "people" ? { mode: "people", userIds: (a.userIds || []).map(String) }
  : a.mode === "emails" ? { mode: "emails", emails: a.emails || [] } : { mode: "filters", filters: a.filters || {} });
/** which audience card a saved audience belongs to */
export const presetOf = (a = {}) => (a.mode === "people" ? "people" : a.mode === "emails" ? "list"
  : (a.filters?.universityIds || []).length ? "university" : (a.filters?.cities || []).length ? "city" : "all");
