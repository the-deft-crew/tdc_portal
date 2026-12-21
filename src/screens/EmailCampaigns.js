// src/screens/EmailCampaigns.js — admin e-mail campaigns (feat/email-campaigns; permission email.send). The server
// (routes/adminEmail.routes.js) checks everything again; this page only shows and asks. No approval step.
//   list     status of e-mail on the server (provider set up, today's e-mails, the daily campaign limit), tabs (all /
//            drafts / scheduled / sending / sent), search by name, a table, an empty state with "new campaign"
//   editor   2 columns (steps left, the e-mail preview right; 1 column under 1100px):
//            1 audience: kind (news & offers / important account notice), who:
//                filters  user types (students, brands, employers, event organizers, travelers), cities, universities,
//                         type of place, a voucher group, more filters folded
//                people   search accounts by name / brand / company / e-mail and pick them (chips)
//                emails   paste addresses (one per line or separated by commas)
//              and the live count (about N e-mails, unsubscribed left out, how many days at the daily limit)
//            2 message: subject, preview line, heading, message (**bold**, [text](https://…), a blank line = new
//              paragraph), optional button (text + https link), optional image link, reply-to; placeholder chips
//            3 review & send: summary, save, send a test to me, send now / schedule (Karachi), pause / resume /
//              cancel; send now and cancel ask first
//            the preview is the server's own rendering (POST /campaigns/preview), shown in a sandboxed frame
//   results  sent / failed / skipped / still queued, % done, why it waits (the daily limit, the codes' reserve)
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { emailCampaignsApi } from "../services/api";
import { Button, Card, Checkbox, DateInput, EmptyState, Facts, Field, Input, PageHeader, Pill, SearchInput, Select, StatCard, Table, Tabs, Textarea, TypeToConfirm, toast, confirmDialog } from "../portal/kit";
import { useAdminCan } from "../portal/adminAccess";
import UniversitySearch from "./UniversitySearch";
import { SkeletonRows, StepCard, fmt, pct } from "./pushUi";
import "./styles/EmailCampaigns.css";

export const STATUS = {
  draft: ["draft", "sand"], scheduled: ["scheduled", "blue"], preparing: ["preparing the list", "sky"], sending: ["sending", "sky"],
  paused: ["paused", "yellow"], sent: ["sent", "green"], cancelled: ["cancelled", "red"], failed: ["failed", "red"],
};
export const USER_TYPES = [["student", "students"], ["brand", "brands"], ["employee", "employers"], ["organizer", "event organizers"], ["traveler", "travelers"]];
const ROLE_WORD = { student: "student", brand: "brand", employee: "employer", organizer: "organizer", traveler: "traveler" };
const UNI_TYPES = [["university", "universities"], ["college", "colleges"], ["school", "schools"]];
const QUICK_CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad"];
const LIMITS = { subject: 120, preheader: 140, heading: 120, body: 6000 };
const PLACEHOLDERS = ["first_name", "university", "city"];
const MAX_LIST = 2000;
const EMPTY = { name: "", kind: "news", audience: { mode: "filters", filters: {}, userIds: [], emails: [] }, subject: "", preheader: "", heading: "", body: "", button: { label: "", url: "" }, imageUrl: "", replyTo: "", noticeReason: "", consentConfirmed: false };
// fix/email-campaign-safety: an important notice (email.notice) needs a reason and this typed confirm (the server's words)
export const NOTICE_CONFIRM = "send to unsubscribed";
export const NOTICE_MIN = 15;
const errText = (e) => e?.response?.data?.message || (e?.response ? "the server said no. try again in a moment." : "couldn't reach the server. check your connection and try again.");
const KARACHI = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const karachiNow = () => KARACHI.format(new Date()).replace(" ", "T");
const karachiText = (iso) => (iso ? KARACHI.format(new Date(iso)) : "");
const splitList = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
/** pasted text → addresses (the server checks them again) */
export const parseEmails = (text) => [...new Set(String(text || "").split(/[\s,;]+/).map((x) => x.trim().replace(/^<|>$/g, "").toLowerCase()).filter(Boolean))];
export const looksLikeEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function StatusPill({ status }) {
  const [label, tone] = STATUS[status] || [status, "sand"];
  return <Pill tone={tone}>{label}</Pill>;
}

// ── audience: filters ──
function Filters({ filters, groups, onChange, disabled }) {
  const [picking, setPicking] = useState(false);
  const [names, setNames] = useState({});
  const set = (k, v) => { const f = { ...filters }; if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete f[k]; else f[k] = v; onChange(f); };
  const toggle = (k, v) => { const list = filters[k] || []; set(k, list.includes(v) ? list.filter((x) => x !== v) : [...list, v]); };
  const types = filters.userTypes || ["student"];
  const students = types.includes("student");
  const cities = filters.cities || [];
  const unis = filters.universityIds || [];
  const tri = (k) => (filters[k] === true ? "yes" : filters[k] === false ? "no" : "");
  const triSet = (k) => (e) => set(k, e.target.value === "yes" ? true : e.target.value === "no" ? false : undefined);
  return (
    <>
      <div>
        <div className="k-label" id="ec-types-label" style={{ marginBottom: 6 }}>who</div>
        <div className="pc-chips" role="group" aria-labelledby="ec-types-label">
          {USER_TYPES.map(([t, label]) => (
            <Button key={t} size="sm" disabled={disabled} variant={types.includes(t) ? "primary" : "secondary"} aria-pressed={types.includes(t)}
              onClick={() => { const next = types.includes(t) ? types.filter((x) => x !== t) : [...types, t]; if (next.length) set("userTypes", next.length === 1 && next[0] === "student" ? undefined : next); }}>{label}</Button>
          ))}
        </div>
      </div>
      <Field label="cities" hint="comma-separated, e.g. Lahore, Karachi. empty = every city" htmlFor="ec-cities">
        <Input id="ec-cities" disabled={disabled} value={cities.join(", ")} onChange={(e) => set("cities", splitList(e.target.value))} />
      </Field>
      <div className="pc-chips" role="group" aria-label="quick cities">
        {QUICK_CITIES.filter((c) => !cities.some((x) => x.toLowerCase() === c.toLowerCase())).map((c) => (
          <Button key={c} size="sm" variant="secondary" disabled={disabled} aria-label={`add ${c}`} onClick={() => set("cities", [...cities, c])}>+ {c}</Button>
        ))}
      </div>
      {students && (
        <>
          <div>
            <div className="k-label" style={{ marginBottom: 6 }}>universities</div>
            <div className="pc-chips" role="group" aria-label="universities picked">
              {unis.map((id) => <span key={id} className="pc-chip">{names[id] || "a saved university"}<button type="button" disabled={disabled} aria-label={`remove ${names[id] || "university"}`} onClick={() => set("universityIds", unis.filter((x) => x !== id))}>×</button></span>)}
              {!unis.length && <span className="k-hint">every university</span>}
              {!disabled && <Button size="sm" variant="secondary" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>{picking ? "done" : "add a university"}</Button>}
            </div>
            {picking && (
              <div style={{ marginTop: 8 }}>
                <UniversitySearch id="ec-add-uni" label="find a university" value={null} onChange={(u) => {
                  if (!u?.id || unis.includes(u.id)) return;
                  setNames((n) => ({ ...n, [u.id]: u.name }));
                  set("universityIds", [...unis, u.id]);
                }} />
              </div>
            )}
          </div>
          <div>
            <div className="k-label" id="ec-unitypes-label" style={{ marginBottom: 6 }}>type of place</div>
            <div className="pc-chips" role="group" aria-labelledby="ec-unitypes-label">
              {UNI_TYPES.map(([t, label]) => (
                <Button key={t} size="sm" disabled={disabled} variant={(filters.universityTypes || []).includes(t) ? "primary" : "secondary"} aria-pressed={(filters.universityTypes || []).includes(t)} onClick={() => toggle("universityTypes", t)}>{label}</Button>
              ))}
            </div>
          </div>
        </>
      )}
      {groups.length > 0 && (
        <Field label="only a group (voucher groups)" htmlFor="ec-group" hint="a group of students made on the vouchers page">
          <Select id="ec-group" disabled={disabled} value={(filters.includeGroupIds || [])[0] || ""} onChange={(e) => set("includeGroupIds", e.target.value ? [e.target.value] : undefined)}>
            <option value="">no group: everyone the filters match</option>
            {groups.map((g) => <option key={g._id} value={g._id}>{g.name}{g.size != null ? ` (${fmt(g.size)})` : ""}</option>)}
          </Select>
        </Field>
      )}
      {students && (
        <details className="pc-more">
          <summary>more filters</summary>
          <div className="pc-two">
            <Field label="gender" htmlFor="ec-gender">
              <Select id="ec-gender" disabled={disabled} value={(filters.genders || [])[0] || ""} onChange={(e) => set("genders", e.target.value ? [e.target.value] : undefined)}>
                <option value="">everyone</option><option value="Female">female</option><option value="Male">male</option>
              </Select>
            </Field>
            <Field label="active in the last (days)" htmlFor="ec-active">
              <Input id="ec-active" type="number" min={1} max={365} disabled={disabled} value={filters.activeWithinDays || ""} onChange={(e) => set("activeWithinDays", e.target.value ? Number(e.target.value) : undefined)} />
            </Field>
            <Field label="inactive for (days)" htmlFor="ec-inactive">
              <Input id="ec-inactive" type="number" min={1} max={365} disabled={disabled} value={filters.inactiveForDays || ""} onChange={(e) => set("inactiveForDays", e.target.value ? Number(e.target.value) : undefined)} />
            </Field>
            <Field label="signed up in the last (days)" htmlFor="ec-new">
              <Input id="ec-new" type="number" min={1} max={365} disabled={disabled} value={filters.newWithinDays || ""} onChange={(e) => set("newWithinDays", e.target.value ? Number(e.target.value) : undefined)} />
            </Field>
            {[["verified", "verified"], ["claimed", "claimed a discount"], ["hasEventTicket", "has an event ticket"], ["appliedToJob", "applied to a job"]].map(([k, label]) => (
              <Field key={k} label={label} htmlFor={`ec-${k}`}>
                <Select id={`ec-${k}`} disabled={disabled} value={tri(k)} onChange={triSet(k)}><option value="">any</option><option value="yes">yes</option><option value="no">no</option></Select>
              </Field>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

// ── audience: picked people ──
function People({ picked, onChange, disabled }) {
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [found, setFound] = useState(null);
  useEffect(() => {
    let live = true;
    if (!q.trim() && !role) { setFound(null); return undefined; }
    const t = setTimeout(() => {
      emailCampaignsApi.people(q.trim(), role).then((r) => { if (live) setFound(r.items || []); }).catch((e) => { if (live) setFound({ error: errText(e) }); });
    }, 350);
    return () => { live = false; clearTimeout(t); };
  }, [q, role]);
  const ids = new Set(picked.map((p) => String(p._id)));
  // one change for any number of people (each add would otherwise start from the same list)
  const add = (...ps) => { const fresh = ps.filter((p, i) => !ids.has(String(p._id)) && ps.findIndex((x) => String(x._id) === String(p._id)) === i); if (fresh.length) onChange([...picked, ...fresh].slice(0, MAX_LIST)); };
  return (
    <>
      <div className="pc-chips" role="group" aria-label="people picked" data-testid="people-picked">
        {picked.map((p) => <span key={p._id} className="pc-chip">{p.label || p.email}{p.role ? <span className="k-hint" style={{ marginLeft: 4 }}>{ROLE_WORD[p.role] || p.role}</span> : null}<button type="button" disabled={disabled} aria-label={`remove ${p.label || "person"}`} onClick={() => onChange(picked.filter((x) => String(x._id) !== String(p._id)))}>×</button></span>)}
        {!picked.length && <span className="k-hint">nobody picked yet</span>}
      </div>
      {!disabled && (
        <div className="pc-two">
          <Field label="find people" htmlFor="ec-people-q" hint="a name, brand, company, university or e-mail">
            <SearchInput id="ec-people-q" aria-label="find people" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Sample Cafe" />
          </Field>
          <Field label="only" htmlFor="ec-people-role">
            <Select id="ec-people-role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">everyone</option>
              {USER_TYPES.map(([t, label]) => <option key={t} value={t}>{label}</option>)}
            </Select>
          </Field>
        </div>
      )}
      {!disabled && found && (found.error ? <div className="k-note bad">{found.error}</div> : (
        <ul className="ec-found" aria-label="people found">
          {!found.length && <li className="k-hint">nobody matches</li>}
          {found.map((p) => (
            <li key={p._id}>
              <span><b>{p.label || p.name}</b> <span className="k-hint">{ROLE_WORD[p.role] || p.role}{p.university ? ` · ${p.university}` : ""}{p.email ? ` · ${p.email}` : ""}</span></span>
              <Button size="sm" variant={ids.has(String(p._id)) ? "ghost" : "secondary"} disabled={ids.has(String(p._id))} onClick={() => add(p)}>{ids.has(String(p._id)) ? "added" : "add"}</Button>
            </li>
          ))}
          {found.length > 1 && <li><Button size="sm" variant="ghost" onClick={() => add(...found)}>add all {found.length}</Button></li>}
        </ul>
      ))}
    </>
  );
}

/** the live count */
function LiveCount({ count, kind }) {
  return (
    <div className="pc-countbox" role="status" aria-live="polite" data-testid="live-count">
      {!count || count.loading ? <span className="k-hint">counting…</span>
        : count.error ? <span className="k-error">{count.error}</span>
        : <>
          <div className="pc-bigcount">about {fmt(count.sendable)} e-mails<span className="pc-bigcount-sub">will be sent</span></div>
          <span className="k-hint">
            {count.mode === "emails" ? `${fmt(count.total)} addresses` : `${fmt(count.total)} accounts · ${fmt(count.withEmail)} with an e-mail address`}
            {kind === "news" ? ` · ${fmt(count.unsubscribed)} unsubscribed (left out)` : " · important: unsubscribed people get it too"}
          </span>
          {count.sendable === 0 && <div className="k-note bad" role="note">nobody gets this e-mail with this audience.</div>}
          {count.days > 1 && <div className="k-note warn" role="note">at {fmt(count.dailyLimit)} campaign e-mails a day this takes about {fmt(count.days)} days. the rest wait for the next day on their own.</div>}
        </>}
    </div>
  );
}

/** the server's own rendering of the e-mail, in a sandboxed frame (no scripts, no links followed inside the page) */
function EmailPreview({ preview }) {
  return (
    <Card title="preview" pad={false}>
      {!preview ? <div style={{ padding: 16 }}><span className="k-hint">preview loading…</span></div> : (
        <>
          <div className="ec-inbox" data-testid="preview-inbox">
            <div className="ec-from">tdc</div>
            <div className="ec-subj">{preview.subject || "no subject yet"}</div>
            <div className="k-hint ec-pre">{preview.preheader || "the preview line shows here in the inbox"}</div>
          </div>
          <iframe title="e-mail preview" className="ec-frame" sandbox="" srcDoc={preview.html} data-testid="preview-frame" />
          <p className="k-hint" style={{ margin: "8px 16px 14px" }}>placeholders filled for a sample person ({preview.sample?.name || "Ayesha Khan"}). {preview.problem ? <span className="k-error">{preview.problem}</span> : null}</p>
        </>
      )}
    </Card>
  );
}

function Editor({ campaign, groups, status: mailStatus, onSaved, onBack, onResults }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, ...(campaign || {}), audience: { ...EMPTY.audience, ...(campaign?.audience || {}) }, button: { ...EMPTY.button, ...(campaign?.button || {}) } }));
  const [people, setPeople] = useState(() => campaign?.people || []);
  const [pasted, setPasted] = useState(() => (campaign?.audience?.emails || []).join("\n"));
  const [count, setCount] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [when, setWhen] = useState(campaign?.scheduleAtKarachi ? campaign.scheduleAtKarachi.replace(" ", "T") : "");
  const focused = useRef("body");
  const can = useAdminCan();
  const canNotice = can("email.notice");
  const [confirming, setConfirming] = useState(null); // { scheduleAt } while the typed confirm is open
  const id = campaign?._id;
  const status = campaign?.status || "draft";
  const editable = status === "draft" || status === "scheduled";
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const mode = form.audience.mode;
  const emails = useMemo(() => parseEmails(pasted), [pasted]);
  const badEmails = emails.filter((e) => !looksLikeEmail(e));

  const audience = useMemo(() => (mode === "people" ? { mode, userIds: people.map((p) => String(p._id)) }
    : mode === "emails" ? { mode, emails } : { mode, filters: form.audience.filters || {} }), [mode, people, emails, form.audience.filters]);

  // the live count, ~600 ms after the audience or the kind stops changing
  const countKey = JSON.stringify([audience, form.kind]);
  useEffect(() => {
    let live = true;
    if (mode === "emails" && badEmails.length) { setCount({ error: `"${badEmails[0]}" isn't an e-mail address.` }); return undefined; }
    if ((mode === "people" && !people.length) || (mode === "emails" && !emails.length)) { setCount({ mode, total: 0, withEmail: 0, unsubscribed: 0, sendable: 0 }); return undefined; }
    setCount((c) => (c ? { ...c, loading: true } : { loading: true }));
    const t = setTimeout(() => {
      emailCampaignsApi.count(audience, form.kind).then((n) => { if (live) setCount(n); }).catch((e) => { if (live) setCount({ error: errText(e) }); });
    }, 600);
    return () => { live = false; clearTimeout(t); };
  }, [countKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // the preview, ~500 ms after the message stops changing
  const content = { kind: form.kind, subject: form.subject, preheader: form.preheader, heading: form.heading, body: form.body, button: form.button, imageUrl: form.imageUrl };
  const previewKey = JSON.stringify(content);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      emailCampaignsApi.preview(content).then((p) => { if (live) setPreview(p); }).catch(() => { if (live) setPreview((p) => p); });
    }, 500);
    return () => { live = false; clearTimeout(t); };
  }, [previewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const insert = (key) => {
    const field = ["subject", "heading", "preheader"].includes(focused.current) ? focused.current : "body";
    set({ [field]: `${form[field]}${form[field] && !/\s$/.test(form[field]) ? " " : ""}{${key}}` });
  };
  const body = () => ({ name: form.name, kind: form.kind, audience, subject: form.subject, preheader: form.preheader, heading: form.heading, body: form.body, button: form.button, imageUrl: form.imageUrl, replyTo: form.replyTo, noticeReason: form.noticeReason || "", consentConfirmed: !!form.consentConfirmed });
  const run = async (what, fn, done) => {
    setBusy(what);
    try { const r = await fn(); if (done) toast(done); onSaved(r && r._id ? r : null); return r; } catch (e) { toast(errText(e), "bad"); return null; } finally { setBusy(""); }
  };
  const save = () => run("save", () => (id ? emailCampaignsApi.update(id, body()) : emailCampaignsApi.create(body())), "saved");
  const act = (action, extra, done) => run(action, () => emailCampaignsApi.action(id, action, extra), done);
  const ask = async (message, opts, then) => { if (await confirmDialog(message, opts)) then(); };
  const sendable = count && !count.loading && !count.error ? count.sendable : null;
  const sendNow = () => ask(`it goes to about ${fmt(sendable)} ${sendable === 1 ? "person" : "people"}${count?.days > 1 ? `, over about ${fmt(count.days)} days (${fmt(count.dailyLimit)} a day)` : ""}. it can be paused or cancelled, but e-mails already sent can't be taken back.`,
    { title: "send this e-mail now?", confirmLabel: "yes, send now", danger: false }, () => act("send", { scheduleAt: null }, "sending"));
  const cancel = () => ask("it stops here and can't be started again. people who already got it keep it.",
    { title: "cancel this campaign?", confirmLabel: "yes, cancel it", cancelLabel: "keep it" }, () => act("cancel", {}, "cancelled"));
  const dirty = !!id && JSON.stringify(body()) !== JSON.stringify({ name: campaign.name, kind: campaign.kind, audience: campaign.audience?.mode === "people" ? { mode: "people", userIds: campaign.audience.userIds } : campaign.audience?.mode === "emails" ? { mode: "emails", emails: campaign.audience.emails } : { mode: "filters", filters: campaign.audience?.filters || {} }, subject: campaign.subject, preheader: campaign.preheader, heading: campaign.heading, body: campaign.body, button: campaign.button, imageUrl: campaign.imageUrl, replyTo: campaign.replyTo, noticeReason: campaign.noticeReason || "", consentConfirmed: !!campaign.consentConfirmed });

  const done1 = !!form.name.trim() && sendable != null && sendable > 0;
  const done2 = !!form.subject.trim() && !!form.heading.trim() && !!form.body.trim() && !preview?.problem;
  const important = form.kind === "important";
  const reasonShort = important && String(form.noticeReason || "").trim().length < NOTICE_MIN;
  const nonAccounts = mode === "emails" && count && !count.loading && !count.error ? count.nonAccounts || 0 : 0;
  const consentMissing = !important && nonAccounts > 0 && !form.consentConfirmed;
  // why send is off (shown under the buttons); null = it can go
  const blocked = important && !canNotice ? "only a super admin (or an admin given \"important notices\") can send an important account notice."
    : reasonShort ? `say why this notice is needed (at least ${NOTICE_MIN} characters).`
    : consentMissing ? `${fmt(nonAccounts)} of these addresses ${nonAccounts === 1 ? "isn't a tdc account" : "aren't tdc accounts"}: tick "these people agreed to get e-mails from tdc", or remove them.` : null;
  const startSend = (scheduleAt) => (important ? setConfirming({ scheduleAt }) : scheduleAt ? act("send", { scheduleAt }, "scheduled") : sendNow());
  const done3 = !!id && status !== "draft";
  const who = mode === "people" ? `${fmt(people.length)} picked ${people.length === 1 ? "person" : "people"}` : mode === "emails" ? `${fmt(emails.length)} pasted addresses`
    : `${(form.audience.filters?.userTypes || ["student"]).map((t) => USER_TYPES.find((x) => x[0] === t)?.[1] || t).join(" + ")}${form.audience.filters?.cities?.length ? ` in ${form.audience.filters.cities.join(", ")}` : ""}`;
  const counter = (k) => `${(form[k] || "").length} / ${LIMITS[k]}`;

  return (
    <>
      <PageHeader title={id ? form.name || "campaign" : "new e-mail campaign"} sub={id ? <StatusPill status={status} /> : "an e-mail to the people you pick, in three steps"}
        actions={<><Button variant="ghost" icon="back" onClick={onBack}>back to campaigns</Button>{id && ["preparing", "sending", "paused", "sent", "cancelled"].includes(status) && <Button variant="secondary" icon="chart" onClick={() => onResults(campaign)}>results</Button>}</>} />
      {status === "scheduled" && <div className="k-note warn">changing anything puts this campaign back to draft: schedule it again after.</div>}
      {mailStatus && mailStatus.provider === "none" && <div className="k-note bad" role="alert">e-mail isn't set up on the server (no provider). campaigns wait until it is.</div>}
      <div className="ec-layout">
        <div className="pc-main">
          <StepCard n={1} title="audience" done={done1} id="step-audience">
            <Field label="campaign name" hint="only admins see it" htmlFor="ec-name"><Input id="ec-name" value={form.name} maxLength={80} disabled={!editable} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label="kind" htmlFor="ec-kind" hint={form.kind === "news" ? "has an unsubscribe link; people who unsubscribed are left out" : "for account, policy or safety notices only: reaches people who unsubscribed from news"}>
              <Select id="ec-kind" value={form.kind} disabled={!editable} onChange={(e) => set({ kind: e.target.value })}>
                <option value="news">news & offers</option>
                <option value="important" disabled={!canNotice && !important}>important account notice{canNotice ? "" : " (super admins)"}</option>
              </Select>
            </Field>
            {important && (
              <>
                <div className="k-note bad" role="note" data-testid="notice-warning">only for account, security or policy notices, never offers. it reaches people who unsubscribed.</div>
                <Field label={`why this notice is needed · ${String(form.noticeReason || "").trim().length} / at least ${NOTICE_MIN}`} htmlFor="ec-reason" hint="kept with the campaign and in the admin log" error={editable && reasonShort && form.noticeReason ? `at least ${NOTICE_MIN} characters` : null}>
                  <Textarea id="ec-reason" rows={2} maxLength={500} value={form.noticeReason || ""} disabled={!editable} invalid={editable && reasonShort && !!form.noticeReason} onChange={(e) => set({ noticeReason: e.target.value })} placeholder="e.g. our privacy policy changes on 1 January" />
                </Field>
              </>
            )}
            <Tabs label="send to" value={mode} onChange={(m) => editable && set({ audience: { ...form.audience, mode: m } })}
              tabs={[{ id: "filters", label: "filters" }, { id: "people", label: `pick people${people.length ? ` (${people.length})` : ""}` }, { id: "emails", label: `paste e-mails${emails.length ? ` (${emails.length})` : ""}` }]} />
            {mode === "filters" && <Filters filters={form.audience.filters || {}} groups={groups} disabled={!editable} onChange={(f) => set({ audience: { ...form.audience, filters: f } })} />}
            {mode === "people" && <People picked={people} disabled={!editable} onChange={setPeople} />}
            {mode === "emails" && (
              <Field label="e-mail addresses" htmlFor="ec-emails" hint={`one per line, or separated by commas. up to ${fmt(MAX_LIST)}. people with a tdc account get their name filled in.`} error={badEmails.length ? `not an e-mail address: ${badEmails.slice(0, 3).join(", ")}` : emails.length > MAX_LIST ? `at most ${fmt(MAX_LIST)}` : null}>
                <Textarea id="ec-emails" rows={6} value={pasted} disabled={!editable} invalid={badEmails.length > 0} onChange={(e) => setPasted(e.target.value)} placeholder={"ali@example.com\nsara@example.com"} />
              </Field>
            )}
            {mode === "emails" && nonAccounts > 0 && (
              <div data-testid="non-accounts">
                <p className="k-hint" style={{ margin: "0 0 6px" }}>{fmt(nonAccounts)} of these addresses {nonAccounts === 1 ? "isn't a tdc account" : "aren't tdc accounts"}.</p>
                {!important && <Checkbox label="these people agreed to get e-mails from tdc" checked={!!form.consentConfirmed} disabled={!editable} onChange={(e) => set({ consentConfirmed: e.target.checked })} />}
                {consentMissing && <div className="k-note bad" role="note">news and offers can't go to people who aren't tdc accounts unless they agreed to get e-mails from tdc. tick the box, or remove those addresses.</div>}
              </div>
            )}
            <LiveCount count={count} kind={form.kind} />
          </StepCard>

          <StepCard n={2} title="message" done={done2} id="step-message">
            <Field label={`subject · ${counter("subject")}`} htmlFor="ec-subject">
              <Input id="ec-subject" value={form.subject} maxLength={LIMITS.subject} disabled={!editable} onFocus={() => { focused.current = "subject"; }} onChange={(e) => set({ subject: e.target.value })} />
            </Field>
            <Field label={`preview line · ${counter("preheader")}`} htmlFor="ec-preheader" hint="the grey line next to the subject in the inbox (optional)">
              <Input id="ec-preheader" value={form.preheader} maxLength={LIMITS.preheader} disabled={!editable} onFocus={() => { focused.current = "preheader"; }} onChange={(e) => set({ preheader: e.target.value })} />
            </Field>
            <Field label={`heading · ${counter("heading")}`} htmlFor="ec-heading">
              <Input id="ec-heading" value={form.heading} maxLength={LIMITS.heading} disabled={!editable} onFocus={() => { focused.current = "heading"; }} onChange={(e) => set({ heading: e.target.value })} />
            </Field>
            <Field label={`message · ${counter("body")}`} htmlFor="ec-body" hint="a blank line starts a new paragraph. **bold**. a link: [text](https://gettdc.pk)">
              <Textarea id="ec-body" rows={8} value={form.body} maxLength={LIMITS.body} disabled={!editable} onFocus={() => { focused.current = "body"; }} onChange={(e) => set({ body: e.target.value })} />
            </Field>
            {editable && (
              <div className="pc-chips" role="group" aria-label="add a placeholder">
                <span className="k-hint" style={{ alignSelf: "center" }}>add:</span>
                {PLACEHOLDERS.map((k) => <Button key={k} size="sm" variant="secondary" onClick={() => insert(k)}>{`{${k}}`}</Button>)}
                <span className="k-hint" style={{ alignSelf: "center" }}>your own fallback: {"{first_name|friend}"}</span>
              </div>
            )}
            <div className="pc-two">
              <Field label="button text (optional)" htmlFor="ec-btn-label"><Input id="ec-btn-label" maxLength={40} value={form.button.label} disabled={!editable} onChange={(e) => set({ button: { ...form.button, label: e.target.value } })} /></Field>
              <Field label="button link" htmlFor="ec-btn-url" hint="https:// only"><Input id="ec-btn-url" value={form.button.url} disabled={!editable} placeholder="https://gettdc.pk" onChange={(e) => set({ button: { ...form.button, url: e.target.value } })} /></Field>
            </div>
            <div className="pc-two">
              <Field label="image link (optional)" htmlFor="ec-image" hint="a picture on top, https:// only (e.g. from the media library)"><Input id="ec-image" value={form.imageUrl} disabled={!editable} onChange={(e) => set({ imageUrl: e.target.value })} /></Field>
              <Field label="replies go to (optional)" htmlFor="ec-reply" hint="else to the sending address"><Input id="ec-reply" type="email" value={form.replyTo} disabled={!editable} onChange={(e) => set({ replyTo: e.target.value })} /></Field>
            </div>
          </StepCard>

          <StepCard n={3} title="review & send" done={done3} id="step-review">
            <dl className="pc-summary" aria-label="summary">
              <div><dt>who</dt><dd>{who}{sendable != null ? ` · about ${fmt(sendable)} e-mails` : ""}</dd></div>
              <div><dt>kind</dt><dd>{form.kind === "news" ? "news & offers (unsubscribe link)" : "important account notice"}</dd></div>
              <div><dt>subject</dt><dd>{preview?.subject || form.subject || "no subject yet"}</dd></div>
              <div><dt>when</dt><dd>{campaign?.scheduleAtKarachi ? `${campaign.scheduleAtKarachi} Karachi` : campaign?.startedAt ? `started ${karachiText(campaign.startedAt)}` : "now or a time you pick"}</dd></div>
            </dl>
            <div className="pc-actions">
              {editable && <Button loading={busy === "save"} onClick={save}>{id ? "save changes" : "save draft"}</Button>}
              {id && <Button variant="secondary" icon="mail" loading={busy === "test"} disabled={dirty} onClick={() => run("test", () => emailCampaignsApi.test(id).then((r) => { toast(r.sent ? `test sent to ${r.to}` : "the test wasn't sent", r.sent ? "ok" : "bad"); return null; }))}>send test to me</Button>}
              {id && status === "draft" && <Button loading={busy === "send"} disabled={dirty || !done1 || !done2 || !!blocked} onClick={() => startSend(null)}>send now</Button>}
              {id && status === "draft" && (
                <>
                  <Field label="or schedule (Karachi time)" htmlFor="ec-when" style={{ marginBottom: 0 }}>
                    <DateInput id="ec-when" withTime min={karachiNow()} value={when} onChange={(e) => setWhen(e.target.value)} />
                  </Field>
                  <Button variant="secondary" disabled={!when || dirty || !done1 || !done2 || !!blocked} loading={busy === "schedule"} onClick={() => startSend(when)}>schedule</Button>
                </>
              )}
              {id && status === "draft" && <Button variant="danger" loading={busy === "delete"} onClick={() => run("delete", async () => { await emailCampaignsApi.remove(id); onBack(); return null; }, "deleted")}>delete draft</Button>}
              {id && ["preparing", "sending"].includes(status) && <Button variant="secondary" icon="pause" loading={busy === "pause"} onClick={() => act("pause", {}, "paused")}>pause</Button>}
              {id && status === "paused" && <Button icon="play" loading={busy === "resume"} onClick={() => act("resume", {}, "sending again")}>resume</Button>}
              {id && ["scheduled", "preparing", "sending", "paused"].includes(status) && <Button variant="danger" loading={busy === "cancel"} onClick={cancel}>cancel campaign</Button>}
            </div>
            {!id && <p className="k-hint" style={{ margin: 0 }}>save the draft first: then send a test to yourself and send it.</p>}
            {dirty && <p className="k-hint" style={{ margin: 0 }}>save your changes first.</p>}
            {id && status === "draft" && !dirty && blocked && <p className="k-error" role="status" style={{ margin: 0 }} data-testid="send-blocked">{blocked}</p>}
            <TypeToConfirm open={!!confirming} onClose={() => setConfirming(null)} title="send an important account notice?" expected={NOTICE_CONFIRM} confirmLabel={confirming?.scheduleAt ? "schedule it" : "send it"}
              loading={busy === "send"} sub={`it goes to about ${fmt(sendable)} ${sendable === 1 ? "person" : "people"}, including people who unsubscribed from news and offers.`}
              onConfirm={async () => { const at = confirming?.scheduleAt || null; await act("send", { scheduleAt: at, confirm: NOTICE_CONFIRM }, at ? "scheduled" : "sending"); setConfirming(null); }}>
              <p style={{ margin: "0 0 8px" }}>reason: {form.noticeReason}</p>
            </TypeToConfirm>
            {campaign?.waitLabel && <div className="k-note warn" role="note">{campaign.waitLabel}</div>}
            {id && status !== "draft" && <Facts rows={[["on the list", fmt(campaign.counts?.recipients)], ["sent so far", fmt(campaign.counts?.sent)], ["failed", fmt(campaign.counts?.failed)]]} />}
          </StepCard>
        </div>
        <aside className="ec-side" aria-label="e-mail preview"><EmailPreview preview={preview} /></aside>
      </div>
    </>
  );
}

function Results({ campaign, onBack }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => emailCampaignsApi.results(campaign._id).then(setR).catch((e) => setError(errText(e))), [campaign._id]);
  useEffect(() => { load(); }, [load]);
  return (
    <>
      <PageHeader title={`${campaign.name}: results`} sub="counts only." actions={<><Button variant="ghost" icon="back" onClick={onBack}>back</Button><Button variant="secondary" icon="refresh" onClick={load}>refresh</Button></>} />
      {error ? <div className="k-note bad">{error}</div> : !r ? <SkeletonRows rows={4} label="loading results" /> : (
        <>
          <div className="k-stats" data-testid="results-numbers">
            <StatCard label="sent" value={fmt(r.sent)} icon="mail" tone="blue" />
            <StatCard label="done" value={`${r.done}%`} icon="chart" tone="green" sub={`of ${fmt(r.recipients)} on the list`} />
            <StatCard label="still to send" value={fmt(r.queued)} icon="clock" tone="sky" sub={r.queued && r.daysLeft ? `about ${fmt(r.daysLeft)} day${r.daysLeft === 1 ? "" : "s"}` : ""} />
            <StatCard label="failed" value={fmt(r.failed)} icon="alert" tone="orange" />
          </div>
          {r.waitLabel && <div className="k-note warn" role="note">{r.waitLabel}</div>}
          <Card title="details">
            <Facts rows={[["status", (STATUS[r.status] || [r.status])[0]], ["on the list", fmt(r.recipients)], ["sent", fmt(r.sent)], ["failed", fmt(r.failed)],
              ...Object.entries(r.skipped || {}).filter(([, v]) => v).map(([k, v]) => [`skipped: ${k.replace(/_/g, " ")}`, fmt(v)]),
              ["started", karachiText(r.startedAt)], ["finished", karachiText(r.finishedAt)]]} />
          </Card>
        </>
      )}
    </>
  );
}

const TAB_FILTER = { all: () => true, drafts: (c) => c.status === "draft", scheduled: (c) => c.status === "scheduled", sending: (c) => ["preparing", "sending", "paused"].includes(c.status), sent: (c) => c.status === "sent" };
const MODE_WORD = { filters: "filters", people: "picked people", emails: "pasted e-mails" };

export default function EmailCampaigns() {
  const [view, setView] = useState({ kind: "list" });
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [groups, setGroups] = useState([]);
  const [mailStatus, setMailStatus] = useState(null);
  const load = useCallback(() => {
    setError(null);
    emailCampaignsApi.status().then(setMailStatus).catch(() => setMailStatus(null));
    return emailCampaignsApi.list().then((r) => setItems(r.items || [])).catch((e) => setError(errText(e)));
  }, []);
  useEffect(() => {
    load();
    emailCampaignsApi.groups().then((r) => setGroups(r.items || [])).catch(() => setGroups([]));
  }, [load]);
  const open = async (c) => {
    try { setView({ kind: "edit", campaign: await emailCampaignsApi.get(c._id) }); } catch (e) { toast(errText(e), "bad"); }
  };
  const columns = useMemo(() => [
    { key: "name", label: "campaign", render: (c) => <><b>{c.name}</b>{c.kind === "important" && <> <Pill tone="red">important</Pill></>}</> },
    { key: "status", label: "status", render: (c) => <StatusPill status={c.status} /> },
    { key: "who", label: "audience", render: (c) => `${MODE_WORD[c.audience?.mode] || "filters"}${c.audience?.size != null ? ` (${fmt(c.audience.size)})` : ""}` },
    { key: "subject", label: "subject", render: (c) => c.subject || "–" },
    { key: "sent", label: "sent", render: (c) => (c.counts?.recipients ? `${fmt(c.counts.sent)} of ${fmt(c.counts.recipients)}` : "–") },
    { key: "when", label: "scheduled / started (Karachi)", render: (c) => c.scheduleAtKarachi || karachiText(c.startedAt) || "–" },
  ], []);

  if (view.kind === "edit") {
    return <Editor key={view.campaign?._id || "new"} campaign={view.campaign} groups={groups} status={mailStatus}
      onSaved={(c) => { load(); if (c) emailCampaignsApi.get(c._id).then((full) => setView({ kind: "edit", campaign: full })).catch(() => setView({ kind: "edit", campaign: c })); }}
      onBack={() => { load(); setView({ kind: "list" }); }} onResults={(c) => setView({ kind: "results", campaign: c })} />;
  }
  if (view.kind === "results") return <Results campaign={view.campaign} onBack={() => open(view.campaign)} />;

  const list = items || [];
  const rows = list.filter(TAB_FILTER[tab]).filter((c) => !query.trim() || String(c.name || "").toLowerCase().includes(query.trim().toLowerCase()));
  const none = items && items.length === 0;
  const newButton = <Button icon="plus" onClick={() => setView({ kind: "edit", campaign: null })}>new campaign</Button>;
  const count = (k) => list.filter(TAB_FILTER[k]).length;
  const s = mailStatus;
  return (
    <>
      <PageHeader title="e-mail campaigns" sub="pick students, brands, employers or any addresses, write the e-mail, preview it, send now or later." actions={(items && items.length > 0) || error ? newButton : null} />
      {s && s.provider === "none" && <div className="k-note bad" role="alert">e-mail isn't set up on the server: no provider (RESEND_API_KEY or BREVO_API_KEY). campaigns wait until it is.</div>}
      {s && s.jobOn === false && <div className="k-note warn" role="note">the sending job is off on this server (JOB_EMAIL_CAMPAIGNS): campaigns are saved but not sent.</div>}
      <div className="k-stats" role="group" aria-label="today">
        <StatCard label="campaign e-mails today" value={s ? `${fmt(s.campaignToday)} / ${fmt(s.campaignLimit)}` : "–"} icon="mail" tone="blue" sub="the daily campaign limit (UTC day)" />
        <StatCard label="all e-mails today" value={s ? `${fmt(s.sentToday)} / ${fmt(s.dailyLimit)}` : "–"} icon="send" tone="sky" sub={s ? `the last ${fmt(s.criticalReserve)} are kept for sign-up codes` : ""} />
        <StatCard label="waiting to send" value={s ? fmt(s.queued) : "–"} icon="clock" tone="orange" sub={s && s.campaignLimit ? `about ${fmt(Math.ceil((s.queued || 0) / s.campaignLimit))} day(s)` : ""} />
        <StatCard label="active campaigns" value={s ? fmt(s.active) : "–"} icon="chart" tone="green" sub={s ? `used today ${pct(s.campaignToday, s.campaignLimit)}` : ""} />
      </div>
      <Tabs label="e-mail campaigns" value={tab} onChange={(t) => { setTab(t); load(); }}
        tabs={[{ id: "all", label: "all" }, { id: "drafts", label: `drafts (${count("drafts")})` }, { id: "scheduled", label: `scheduled (${count("scheduled")})` }, { id: "sending", label: `sending (${count("sending")})` }, { id: "sent", label: `sent (${count("sent")})` }]} />
      {error ? <div className="k-note bad" role="alert">{error} <Button size="sm" variant="secondary" onClick={load}>try again</Button></div> : (
        <>
          {!none && (
            <div className="pc-toolbar">
              <div className="pc-search"><SearchInput aria-label="search campaigns by name" placeholder="search by name" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
              {items && <span className="k-hint">{rows.length} of {list.length}</span>}
            </div>
          )}
          {!items ? <SkeletonRows rows={5} label="loading campaigns" /> : (
            <Table label="e-mail campaigns" rows={rows} columns={columns} onRowClick={open} minWidth={860}
              empty={none ? <EmptyState icon="mail" title="no e-mail campaigns yet" text="start one with “new campaign”." action={newButton} />
                : <EmptyState icon="search" title={query.trim() ? "no campaign matches" : "nothing here"} text={query.trim() ? "try another name, or clear the search." : "they show here once there are some."} />} />
          )}
        </>
      )}
    </>
  );
}
