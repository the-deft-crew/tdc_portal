// src/screens/emailCampaigns/Editor.js: the e-mail campaign editor (feat/email-campaigns-redesign), three steps:
//   a stepper on top (1 audience, 2 message, 3 review & send) and a sticky bar at the bottom (back, where you are, the
//   count, save, next).
//   1 audience   name; type as two cards (news & offers / important notice: locked without email.notice). An important
//                notice gets one red-bordered section: what it is for, the reason (15+ characters), the typed confirm to
//                come. Who gets it as cards (all students, by university, by city, pick people, pasted list); the live
//                count on the right. Pasted addresses that aren't accounts: a yellow box with the consent tick.
//   2 message    subject, preview line, heading, message, placeholders, button, image, reply-to; the server's preview on
//                the right (desktop / phone), "send test to me"
//   3 review     a summary card, then send now or schedule (DD/MM/YYYY, Karachi time); why send is off, in plain words;
//                pause / resume / cancel once it runs; delete a draft (asks first)
// The safety rules are the server's (routes/adminEmail.routes.js) and fix/email-campaign-safety's, unchanged: an
// important notice needs email.notice, a reason of 15+ characters and the typed confirm "send to unsubscribed"; news to
// pasted addresses that aren't accounts needs the consent tick.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { emailCampaignsApi } from "../../services/api";
import { Button, Card, Facts, Field, Input, PageHeader, Segmented, Textarea, TypeToConfirm, toast, confirmDialog } from "../../portal/kit";
import Ico from "../../portal/Ico";
import { useAdminCan } from "../../portal/adminAccess";
import { ChoiceCard, Filters, LiveCount, PastedList, People } from "./Audience";
import {
  EMPTY, LIMITS, NOTICE_CONFIRM, NOTICE_MIN, PLACEHOLDERS, USER_TYPES, KindPill, StatusPill, errText, fmtN, karachiNowKey,
  karachiText, looksLikeEmail, maskDate, maskTime, parseEmails, people as peopleWord, presetOf, splitSchedule, toScheduleAt, ymdText,
} from "./shared";

export const STEPS = [[1, "audience"], [2, "message"], [3, "review & send"]];
const AUDIENCES = [
  ["all", "all students", "users", "every student with an e-mail address", "yellow"],
  ["university", "by university", "grad", "students at the universities you pick", "blue"],
  ["city", "by city", "pin", "students in the cities you pick", "green"],
  ["people", "pick people", "user", "search accounts: students, brands, employers…", "orange"],
  ["list", "pasted list", "file", "paste e-mail addresses", "sky"],
];

function Stepper({ step, done, onStep }) {
  return (
    <nav aria-label="steps" className="emc-stepper-wrap">
      <ol className="emc-stepper">
        {STEPS.map(([n, label]) => (
          <li key={n} className={`${n === step ? "on" : ""}${done[n] ? " done" : ""}`}>
            <button type="button" aria-current={n === step ? "step" : undefined} aria-label={`step ${n}: ${label}${done[n] ? " (done)" : ""}`} onClick={() => onStep(n)} data-testid={`stepper-${n}`}>
              <span className="emc-stepper-n" aria-hidden="true">{done[n] && n !== step ? <Ico kind="check" tone="green" size={20} /> : n}</span>
              <span className="emc-stepper-l">{label}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** an important account notice, in one place: what it is for, the reason, the typed confirm that comes at send */
function NoticeSection({ reason, onReason, editable, canNotice }) {
  const n = String(reason || "").trim().length;
  const short = n < NOTICE_MIN;
  return (
    <section className="emc-notice" aria-labelledby="emc-notice-title" data-testid="notice-section">
      <div className="emc-notice-head">
        <Ico kind="alert" tone="red" size={40} />
        <div>
          <h3 id="emc-notice-title">important account notice</h3>
          <p>this e-mail skips the unsubscribe list. read this before you write it.</p>
        </div>
      </div>
      <ul className="emc-notice-rules">
        <li data-testid="notice-warning">only for account, security or policy notices, never offers.</li>
        <li>it reaches people who unsubscribed from news and offers.</li>
        <li>the reason below is kept with the campaign and in the admin log.</li>
        <li>before it goes out, you type “{NOTICE_CONFIRM}” to confirm.</li>
      </ul>
      {!canNotice && <div className="k-note bad" role="note" data-testid="notice-locked"><b>locked.</b> only a super admin (or an admin given "important notices") can send an important account notice.</div>}
      <Field label={`why this notice is needed · ${n} / at least ${NOTICE_MIN}`} htmlFor="emc-reason" style={{ marginBottom: 0 }}
        error={editable && short && reason ? `at least ${NOTICE_MIN} characters` : null}>
        <Textarea id="emc-reason" rows={3} maxLength={500} value={reason || ""} disabled={!editable || !canNotice} invalid={editable && short && !!reason}
          onChange={(e) => onReason(e.target.value)} placeholder="e.g. our privacy policy changes on 1 January and every account must be told" />
      </Field>
    </section>
  );
}

/** the server's own rendering of the e-mail, in a sandboxed frame (no scripts, no links followed inside the page) */
function PreviewPanel({ preview, device, onDevice, footer }) {
  return (
    <Card title="preview" pad={false} action={<Segmented label="preview size" value={device} onChange={onDevice} options={[{ value: "desktop", label: "desktop" }, { value: "phone", label: "phone" }]} />}>
      {!preview ? <div className="emc-pad"><span className="k-hint">preview loading…</span></div> : (
        <>
          <div className="emc-inbox" data-testid="preview-inbox">
            <div className="emc-from">tdc</div>
            <div className="emc-subj">{preview.subject || "no subject yet"}</div>
            <div className="k-hint emc-pre">{preview.preheader || "the preview line shows here in the inbox"}</div>
          </div>
          <div className={`emc-frame-wrap ${device}`} data-testid="preview-device" data-device={device}>
            <iframe title="e-mail preview" className="emc-frame" sandbox="" srcDoc={preview.html} data-testid="preview-frame" />
          </div>
          <p className="k-hint emc-pad" style={{ margin: 0 }}>placeholders filled for a sample person ({preview.sample?.name || "Ayesha Khan"}). {preview.problem ? <span className="k-error">{preview.problem}</span> : null}</p>
        </>
      )}
      {footer && <div className="emc-preview-foot">{footer}</div>}
    </Card>
  );
}

function ScheduleFields({ date, time, onDate, onTime, error }) {
  return (
    <div className="emc-when-fields">
      <Field label="date (DD/MM/YYYY)" htmlFor="emc-when-date" error={error} style={{ marginBottom: 0 }}>
        <Input id="emc-when-date" inputMode="numeric" autoComplete="off" placeholder="DD/MM/YYYY" maxLength={10} value={date} invalid={!!error} onChange={(e) => onDate(maskDate(e.target.value))} />
      </Field>
      <Field label="time (Karachi, 24-hour)" htmlFor="emc-when-time" style={{ marginBottom: 0 }}>
        <Input id="emc-when-time" inputMode="numeric" autoComplete="off" placeholder="HH:MM" maxLength={5} value={time} onChange={(e) => onTime(maskTime(e.target.value))} />
      </Field>
    </div>
  );
}

export default function Editor({ campaign, groups, status: mailStatus, startStep, onSaved, onBack, onResults }) {
  const [form, setForm] = useState(() => ({ ...EMPTY, ...(campaign || {}), audience: { ...EMPTY.audience, ...(campaign?.audience || {}) }, button: { ...EMPTY.button, ...(campaign?.button || {}) } }));
  const [people, setPeople] = useState(() => campaign?.people || []);
  const [pasted, setPasted] = useState(() => (campaign?.audience?.emails || []).join("\n"));
  const [preset, setPreset] = useState(() => presetOf(campaign?.audience));
  const [count, setCount] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [device, setDevice] = useState("desktop");
  const saved = splitSchedule(campaign?.scheduleAtKarachi);
  const [whenMode, setWhenMode] = useState(campaign?.scheduleAtKarachi ? "later" : "now");
  const [date, setDate] = useState(saved.date);
  const [time, setTime] = useState(saved.time);
  const focused = useRef("body");
  const can = useAdminCan();
  const canNotice = can("email.notice");
  const [confirming, setConfirming] = useState(null); // { scheduleAt } while the typed confirm is open
  const id = campaign?._id;
  const status = campaign?.status || "draft";
  const editable = status === "draft" || status === "scheduled";
  const [step, setStep] = useState(() => startStep || (status === "draft" ? 1 : 3));
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const mode = form.audience.mode;
  const emails = useMemo(() => parseEmails(pasted), [pasted]);
  const badEmails = emails.filter((e) => !looksLikeEmail(e));
  const top = useRef(null);
  const go = (n) => { setStep(Math.min(3, Math.max(1, n))); if (top.current?.scrollIntoView) top.current.scrollIntoView({ block: "start", behavior: "smooth" }); };

  const audience = useMemo(() => (mode === "people" ? { mode, userIds: people.map((p) => String(p._id)) }
    : mode === "emails" ? { mode, emails } : { mode, filters: form.audience.filters || {} }), [mode, people, emails, form.audience.filters]);

  // the live count, ~600 ms after the audience or the type stops changing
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

  const choose = (p) => {
    if (!editable) return;
    setPreset(p);
    if (p === "people") return set({ audience: { ...form.audience, mode: "people" } });
    if (p === "list") return set({ audience: { ...form.audience, mode: "emails" } });
    // the filter cards: a university card keeps only universities, a city card only cities, "all students" neither
    const f = { ...(form.audience.filters || {}) };
    if (p !== "university") delete f.universityIds;
    if (p !== "city") delete f.cities;
    return set({ audience: { ...form.audience, mode: "filters", filters: f } });
  };
  const insert = (key) => {
    const field = ["subject", "heading", "preheader"].includes(focused.current) ? focused.current : "body";
    set({ [field]: `${form[field]}${form[field] && !/\s$/.test(form[field]) ? " " : ""}{${key}}` });
  };
  const body = () => ({ name: form.name, kind: form.kind, audience, subject: form.subject, preheader: form.preheader, heading: form.heading, body: form.body, button: form.button, imageUrl: form.imageUrl, replyTo: form.replyTo, noticeReason: form.noticeReason || "", consentConfirmed: !!form.consentConfirmed });
  const run = async (what, fn, done) => {
    setBusy(what);
    try { const r = await fn(); if (done) toast(done); onSaved(r && r._id ? r : null, step); return r; } catch (e) { toast(errText(e), "bad"); return null; } finally { setBusy(""); }
  };
  const save = () => run("save", () => (id ? emailCampaignsApi.update(id, body()) : emailCampaignsApi.create(body())), "saved");
  const act = (action, extra, done) => run(action, () => emailCampaignsApi.action(id, action, extra), done);
  const ask = async (message, opts, then) => { if (await confirmDialog(message, opts)) then(); };
  const sendable = count && !count.loading && !count.error ? count.sendable : null;
  const sendNow = () => ask(`it goes to about ${peopleWord(sendable)}${count?.days > 1 ? `, over about ${fmtN(count.days)} days (${fmtN(count.dailyLimit)} a day)` : ""}. it can be paused or cancelled, but e-mails already sent can't be taken back.`,
    { title: "send this e-mail now?", confirmLabel: "yes, send now", danger: false }, () => act("send", { scheduleAt: null }, "sending"));
  const cancel = () => ask("it stops here and can't be started again. people who already got it keep it.",
    { title: "cancel this campaign?", confirmLabel: "yes, cancel it", cancelLabel: "keep it" }, () => act("cancel", {}, "cancelled"));
  const remove = () => ask("the draft and its message are deleted. this can't be undone.", { title: "delete this draft?", confirmLabel: "delete draft" },
    () => run("delete", async () => { await emailCampaignsApi.remove(id); onBack(); return null; }, "draft deleted"));
  const sendTest = () => run("test", () => emailCampaignsApi.test(id).then((r) => { toast(r.sent ? `test sent to ${r.to}` : "the test wasn't sent", r.sent ? "ok" : "bad"); return null; }));
  const dirty = !!id && JSON.stringify(body()) !== JSON.stringify({ name: campaign.name, kind: campaign.kind, audience: campaign.audience?.mode === "people" ? { mode: "people", userIds: campaign.audience.userIds } : campaign.audience?.mode === "emails" ? { mode: "emails", emails: campaign.audience.emails } : { mode: "filters", filters: campaign.audience?.filters || {} }, subject: campaign.subject, preheader: campaign.preheader, heading: campaign.heading, body: campaign.body, button: campaign.button, imageUrl: campaign.imageUrl, replyTo: campaign.replyTo, noticeReason: campaign.noticeReason || "", consentConfirmed: !!campaign.consentConfirmed });
  const typedNew = !id && !!(form.name || form.subject || form.heading || form.body || pasted || people.length);
  const leave = async () => {
    if ((dirty || typedNew) && !(await confirmDialog("what you changed here isn't saved.", { title: "leave without saving?", confirmLabel: "leave", cancelLabel: "stay" }))) return;
    onBack();
  };

  const done1 = !!form.name.trim() && sendable != null && sendable > 0;
  const done2 = !!form.subject.trim() && !!form.heading.trim() && !!form.body.trim() && !preview?.problem;
  const done3 = !!id && status !== "draft";
  const important = form.kind === "important";
  const reasonShort = important && String(form.noticeReason || "").trim().length < NOTICE_MIN;
  const nonAccounts = mode === "emails" && count && !count.loading && !count.error ? count.nonAccounts || 0 : 0;
  const consentMissing = !important && nonAccounts > 0 && !form.consentConfirmed;
  // why send is off (shown above the send button); null = it can go
  const blocked = important && !canNotice ? "only a super admin (or an admin given \"important notices\") can send an important account notice."
    : reasonShort ? `say why this notice is needed (at least ${NOTICE_MIN} characters).`
    : consentMissing ? `${fmtN(nonAccounts)} of these addresses ${nonAccounts === 1 ? "isn't a tdc account" : "aren't tdc accounts"}: tick "these people agreed to get e-mails from tdc", or remove them.` : null;
  const startSend = (scheduleAt) => (important ? setConfirming({ scheduleAt }) : scheduleAt ? act("send", { scheduleAt }, "scheduled") : sendNow());
  const scheduleAt = toScheduleAt(date, time);
  const whenError = whenMode !== "later" || (!date && !time) ? null : !scheduleAt ? (date.length === 10 && time.length === 5 ? "that date doesn't exist" : null)
    : scheduleAt <= karachiNowKey() ? "pick a time in the future" : null;
  const filters = form.audience.filters || {};
  const unis = filters.universityIds || [];
  const who = mode === "people" ? `${fmtN(people.length)} picked ${people.length === 1 ? "person" : "people"}` : mode === "emails" ? `${fmtN(emails.length)} pasted address${emails.length === 1 ? "" : "es"}`
    : `${(filters.userTypes || ["student"]).map((t) => USER_TYPES.find((x) => x[0] === t)?.[1] || t).join(" + ")}${unis.length ? ` at ${fmtN(unis.length)} universit${unis.length === 1 ? "y" : "ies"}` : ""}${filters.cities?.length ? ` in ${filters.cities.join(", ")}` : ""}`;
  const whenText = status === "scheduled" && campaign?.scheduleAtKarachi ? `${ymdText(campaign.scheduleAtKarachi)} (Karachi)`
    : campaign?.startedAt ? `started ${karachiText(campaign.startedAt)}`
    : whenMode === "later" ? (scheduleAt && !whenError ? `${date} ${time} (Karachi)` : "pick a date and time") : "now, when you press send";
  const counter = (k) => `${(form[k] || "").length} / ${LIMITS[k]}`;
  const testButton = id && (
    <div className="emc-test">
      <Button variant="secondary" icon="mail" loading={busy === "test"} disabled={dirty} onClick={sendTest}>send test to me</Button>
      <span className="k-hint">{dirty ? "save your changes first." : "only to your own address, with “[test]” in the subject."}</span>
    </div>
  );
  const previewPanel = <PreviewPanel preview={preview} device={device} onDevice={setDevice} footer={step === 2 ? (testButton || <span className="k-hint">save the draft to send a test to yourself.</span>) : null} />;
  const missing = [!form.name.trim() && "give the campaign a name (step 1)", !(sendable > 0) && "pick who gets it: nobody does yet (step 1)",
    !form.subject.trim() && "write a subject (step 2)", !form.heading.trim() && "write a heading (step 2)", !form.body.trim() && "write the message (step 2)", preview?.problem].filter(Boolean);

  return (
    <div className="emc-editor" ref={top}>
      <PageHeader title={id ? form.name || "campaign" : "new e-mail campaign"} sub={id ? <StatusPill status={status} /> : "an e-mail to the people you pick, in three steps."}
        actions={<><Button variant="ghost" icon="back" onClick={leave}>back to campaigns</Button>{id && ["preparing", "sending", "paused", "sent", "cancelled", "failed"].includes(status) && <Button variant="secondary" icon="chart" onClick={() => onResults(campaign)}>results</Button>}</>} />
      {status === "scheduled" && <div className="k-note warn" role="note">changing anything puts this campaign back to draft: schedule it again after.</div>}
      {mailStatus && mailStatus.provider === "none" && <div className="k-note bad" role="alert">e-mail isn't set up on the server (no provider). campaigns wait until it is.</div>}
      <Stepper step={step} done={{ 1: done1, 2: done2, 3: done3 }} onStep={go} />

      {step === 1 && (
        <div className="emc-layout">
          <div className="pc-main">
            <Card title="the basics">
              <div className="emc-stack">
                <Field label="campaign name" hint="only admins see it" htmlFor="emc-name" style={{ marginBottom: 0 }}><Input id="emc-name" value={form.name} maxLength={80} disabled={!editable} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Lahore winter deals" /></Field>
                <div>
                  <div className="k-label" id="emc-kind-label" style={{ marginBottom: 6 }}>type</div>
                  <div className="emc-choices two" role="radiogroup" aria-labelledby="emc-kind-label">
                    <ChoiceCard name="emc-kind" value="news" checked={!important} onChange={(v) => set({ kind: v })} disabled={!editable} icon="mail" tone="blue" testId="kind-news"
                      title="news & offers" text="has an unsubscribe link; people who unsubscribed are left out" />
                    <ChoiceCard name="emc-kind" value="important" checked={important} onChange={(v) => set({ kind: v })} disabled={!editable || (!canNotice && !important)} locked={!canNotice} icon="alert" tone="red" testId="kind-important"
                      title="important account notice" text={canNotice ? "account, security or policy notices only: reaches people who unsubscribed" : "locked: super admins (or admins given important notices) only"} />
                  </div>
                </div>
                {important && <NoticeSection reason={form.noticeReason} onReason={(v) => set({ noticeReason: v })} editable={editable} canNotice={canNotice} />}
              </div>
            </Card>
            <Card title="who gets it">
              <div className="emc-stack">
                <div className="emc-choices" role="radiogroup" aria-label="who gets it">
                  {AUDIENCES.map(([v, title, icon, text, tone]) => (
                    <ChoiceCard key={v} name="emc-audience" value={v} checked={preset === v} onChange={choose} disabled={!editable} icon={icon} tone={tone} title={title}
                      text={v === "people" && people.length ? `${fmtN(people.length)} picked` : v === "list" && emails.length ? `${fmtN(emails.length)} address${emails.length === 1 ? "" : "es"}` : text} testId={`audience-card-${v}`} />
                  ))}
                </div>
                {mode === "filters" && <Filters filters={filters} groups={groups} focus={preset} disabled={!editable} onChange={(f) => set({ audience: { ...form.audience, filters: f } })} />}
                {mode === "people" && <People picked={people} disabled={!editable} onChange={setPeople} />}
                {mode === "emails" && <PastedList pasted={pasted} onPasted={setPasted} emails={emails} badEmails={badEmails} nonAccounts={nonAccounts} important={important}
                  consent={form.consentConfirmed} onConsent={(v) => set({ consentConfirmed: v })} disabled={!editable} />}
              </div>
            </Card>
          </div>
          <aside className="emc-side" aria-label="how many get it"><LiveCount count={count} kind={form.kind} /></aside>
        </div>
      )}

      {step === 2 && (
        <div className="emc-layout">
          <div className="pc-main">
            <Card title="the message">
              <div className="emc-stack">
                <Field label={`subject · ${counter("subject")}`} htmlFor="emc-subject" style={{ marginBottom: 0 }}>
                  <Input id="emc-subject" value={form.subject} maxLength={LIMITS.subject} disabled={!editable} onFocus={() => { focused.current = "subject"; }} onChange={(e) => set({ subject: e.target.value })} />
                </Field>
                <Field label={`preview text · ${counter("preheader")}`} htmlFor="emc-preheader" hint="the grey line next to the subject in the inbox (optional)" style={{ marginBottom: 0 }}>
                  <Input id="emc-preheader" value={form.preheader} maxLength={LIMITS.preheader} disabled={!editable} onFocus={() => { focused.current = "preheader"; }} onChange={(e) => set({ preheader: e.target.value })} />
                </Field>
                <Field label={`heading · ${counter("heading")}`} htmlFor="emc-heading" style={{ marginBottom: 0 }}>
                  <Input id="emc-heading" value={form.heading} maxLength={LIMITS.heading} disabled={!editable} onFocus={() => { focused.current = "heading"; }} onChange={(e) => set({ heading: e.target.value })} />
                </Field>
                <Field label={`message · ${counter("body")}`} htmlFor="emc-body" hint="a blank line starts a new paragraph. **bold**. a link: [text](https://gettdc.pk)" style={{ marginBottom: 0 }}>
                  <Textarea id="emc-body" rows={9} value={form.body} maxLength={LIMITS.body} disabled={!editable} onFocus={() => { focused.current = "body"; }} onChange={(e) => set({ body: e.target.value })} />
                </Field>
                {editable && (
                  <div className="pc-chips" role="group" aria-label="add a placeholder">
                    <span className="k-hint" style={{ alignSelf: "center" }}>add:</span>
                    {PLACEHOLDERS.map((k) => <Button key={k} size="sm" variant="secondary" onClick={() => insert(k)}>{`{${k}}`}</Button>)}
                    <span className="k-hint" style={{ alignSelf: "center" }}>your own fallback: {"{first_name|friend}"}</span>
                  </div>
                )}
                <div className="pc-two">
                  <Field label="button text (optional)" htmlFor="emc-btn-label" style={{ marginBottom: 0 }}><Input id="emc-btn-label" maxLength={40} value={form.button.label} disabled={!editable} onChange={(e) => set({ button: { ...form.button, label: e.target.value } })} /></Field>
                  <Field label="button link" htmlFor="emc-btn-url" hint="https:// only" style={{ marginBottom: 0 }}><Input id="emc-btn-url" value={form.button.url} disabled={!editable} placeholder="https://gettdc.pk" onChange={(e) => set({ button: { ...form.button, url: e.target.value } })} /></Field>
                </div>
                <div className="pc-two">
                  <Field label="image link (optional)" htmlFor="emc-image" hint="a picture on top, https:// only (e.g. from the media library)" style={{ marginBottom: 0 }}><Input id="emc-image" value={form.imageUrl} disabled={!editable} onChange={(e) => set({ imageUrl: e.target.value })} /></Field>
                  <Field label="replies go to (optional)" htmlFor="emc-reply" hint="else to the sending address" style={{ marginBottom: 0 }}><Input id="emc-reply" type="email" value={form.replyTo} disabled={!editable} onChange={(e) => set({ replyTo: e.target.value })} /></Field>
                </div>
              </div>
            </Card>
          </div>
          <aside className="emc-side" aria-label="e-mail preview">{previewPanel}</aside>
        </div>
      )}

      {step === 3 && (
        <div className="emc-layout">
          <div className="pc-main">
            <Card title="summary">
              <dl className="pc-summary" aria-label="summary" data-testid="review-summary">
                <div><dt>type</dt><dd><KindPill kind={form.kind} /></dd></div>
                <div><dt>audience</dt><dd>{who}</dd></div>
                <div><dt>people</dt><dd>{sendable != null ? `about ${fmtN(sendable)}` : "counting…"}</dd></div>
                <div><dt>subject</dt><dd>{preview?.subject || form.subject || "no subject yet"}</dd></div>
                <div><dt>when</dt><dd>{whenText}</dd></div>
                {important && <div><dt>reason</dt><dd>{form.noticeReason || "not given yet"}</dd></div>}
              </dl>
              {editable && missing.length > 0 && (
                <div className="k-note warn" role="note" style={{ marginTop: 12 }} data-testid="review-missing">
                  <b>before it can go:</b>
                  <ul className="emc-missing">{missing.map((m) => <li key={m}>{m}</li>)}</ul>
                </div>
              )}
            </Card>

            {status === "draft" && (
              <Card title="send">
                <div className="emc-stack">
                  <Segmented label="when" value={whenMode} onChange={setWhenMode} options={[{ value: "now", label: "now" }, { value: "later", label: "pick a time" }]} />
                  {whenMode === "later" && <ScheduleFields date={date} time={time} onDate={setDate} onTime={setTime} error={whenError} />}
                  {id && !dirty && blocked && <div className="k-note bad" role="status" data-testid="send-blocked">{blocked}</div>}
                  {important && canNotice && !blocked && <p className="k-hint" style={{ margin: 0 }}>you'll type “{NOTICE_CONFIRM}” to confirm.</p>}
                  <div className="pc-actions">
                    {id && whenMode === "now" && <Button icon="send" loading={busy === "send"} disabled={dirty || !done1 || !done2 || !!blocked} onClick={() => startSend(null)}>send now</Button>}
                    {id && whenMode === "later" && <Button icon="clock" loading={busy === "schedule" || busy === "send"} disabled={!scheduleAt || !!whenError || dirty || !done1 || !done2 || !!blocked} onClick={() => startSend(scheduleAt)}>schedule</Button>}
                  </div>
                  {!id && <p className="k-hint" style={{ margin: 0 }}>save the draft first: then send a test to yourself and send it.</p>}
                  {dirty && <p className="k-hint" style={{ margin: 0 }}>save your changes first.</p>}
                  {testButton}
                </div>
              </Card>
            )}

            {id && status !== "draft" && (
              <Card title={status === "scheduled" ? "scheduled" : "sending"}>
                <div className="emc-stack">
                  {status === "scheduled" && <p style={{ margin: 0 }}>it starts on <b>{ymdText(campaign.scheduleAtKarachi)}</b> (Karachi). to change the time, cancel it and make a copy from the list.</p>}
                  {campaign?.waitLabel && <div className="k-note warn" role="note">{campaign.waitLabel}</div>}
                  {status !== "scheduled" && <Facts rows={[["on the list", fmtN(campaign.counts?.recipients)], ["sent so far", fmtN(campaign.counts?.sent)], ["failed", fmtN(campaign.counts?.failed)]]} />}
                  <div className="pc-actions">
                    {["preparing", "sending"].includes(status) && <Button variant="secondary" icon="pause" loading={busy === "pause"} onClick={() => act("pause", {}, "paused")}>pause</Button>}
                    {status === "paused" && <Button icon="play" loading={busy === "resume"} onClick={() => act("resume", {}, "sending again")}>resume</Button>}
                    {["scheduled", "preparing", "sending", "paused"].includes(status) && <Button variant="danger" loading={busy === "cancel"} onClick={cancel}>cancel campaign</Button>}
                  </div>
                </div>
              </Card>
            )}

            {id && status === "draft" && (
              <div className="emc-danger">
                <span className="k-hint">don't need this draft any more?</span>
                <Button variant="danger" icon="trash" loading={busy === "delete"} onClick={remove}>delete draft</Button>
              </div>
            )}
          </div>
          <aside className="emc-side" aria-label="e-mail preview">{previewPanel}</aside>
        </div>
      )}

      <div className="emc-bar" role="region" aria-label="step navigation" data-testid="step-bar">
        <div className="emc-bar-l">{step > 1 && <Button variant="secondary" icon="back" onClick={() => go(step - 1)}>back</Button>}</div>
        <div className="emc-bar-mid">
          <b>step {step} of 3 · {STEPS[step - 1][1]}</b>
          <span>{sendable != null ? `about ${peopleWord(sendable)}` : "counting…"}{editable ? (id ? (dirty ? " · not saved" : " · saved") : " · not saved yet") : ""}</span>
        </div>
        <div className="emc-bar-r">
          {editable && <Button variant="secondary" loading={busy === "save"} onClick={save}>{id ? "save changes" : "save draft"}</Button>}
          {step < 3 && <Button variant="accent" onClick={() => go(step + 1)}>next: {STEPS[step][1]}</Button>}
        </div>
      </div>

      <TypeToConfirm open={!!confirming} onClose={() => setConfirming(null)} title="send an important account notice?" expected={NOTICE_CONFIRM} confirmLabel={confirming?.scheduleAt ? "schedule it" : "send it"}
        loading={busy === "send"} sub={`it goes to about ${peopleWord(sendable)}, including people who unsubscribed from news and offers.`}
        onConfirm={async () => { const at = confirming?.scheduleAt || null; await act("send", { scheduleAt: at, confirm: NOTICE_CONFIRM }, at ? "scheduled" : "sending"); setConfirming(null); }}>
        <p style={{ margin: "0 0 8px" }}>reason: {form.noticeReason}</p>
      </TypeToConfirm>
    </div>
  );
}
