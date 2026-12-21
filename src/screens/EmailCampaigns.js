// src/screens/EmailCampaigns.js: admin e-mail campaigns (feat/email-campaigns; permission email.send). The server
// (routes/adminEmail.routes.js) checks everything again; this page only shows and asks. No approval step.
// feat/email-campaigns-redesign: the portal's own patterns (Push campaigns, Universities):
//   list     header with "new e-mail campaign"; today's e-mail status; status chips (all / draft / scheduled / sending /
//            sent / failed), search, a type filter; a table (name, type, audience, status, sent of total, date, a "⋯"
//            menu: view, duplicate, delete draft); loading, empty and error states
//   editor   three steps with a stepper and a sticky bar (emailCampaigns/Editor.js)
//   results  stat cards and the recipients, 50 a page (emailCampaigns/Results.js)
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { emailCampaignsApi } from "../services/api";
import { Button, EmptyState, PageHeader, SearchInput, Segmented, Select, StatCard, Table, toast, confirmDialog } from "../portal/kit";
import { ErrorNote, RowMenu } from "./universitiesUi";
import { SkeletonRows, pct } from "./pushUi";
import Editor from "./emailCampaigns/Editor";
import Results from "./emailCampaigns/Results";
import { KindPill, StatusPill, audienceBody, errText, fmtN, karachiText, ymdText } from "./emailCampaigns/shared";
import "./styles/PushUi.css";
import "./styles/UniversitiesUi.css";
import "./styles/EmailCampaigns.css";

export { STATUS, USER_TYPES, NOTICE_CONFIRM, NOTICE_MIN, parseEmails, looksLikeEmail, toScheduleAt, ymdText, karachiText } from "./emailCampaigns/shared";

export const FILTERS = [
  ["all", "all", () => true],
  ["draft", "draft", (c) => c.status === "draft"],
  ["scheduled", "scheduled", (c) => c.status === "scheduled"],
  ["sending", "sending", (c) => ["preparing", "sending", "paused"].includes(c.status)],
  ["sent", "sent", (c) => c.status === "sent"],
  ["failed", "failed", (c) => c.status === "failed"],
];
const MODE_WORD = { filters: "filters", people: "picked", emails: "pasted" };

/** the date a row shows: when it started, else when it is scheduled, else when it was made */
function DateCell({ c }) {
  const [text, word] = c.startedAt ? [karachiText(c.startedAt), "started"] : c.scheduleAtKarachi ? [ymdText(c.scheduleAtKarachi), "scheduled"] : [karachiText(c.createdAt), "created"];
  if (!text) return "–";
  return <span className="emc-date"><span className="emc-nowrap">{text}</span><span className="k-hint">{word}</span></span>;
}
const COMPACT = "(max-width: 1100px)";
function useCompact() {
  const get = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && !!window.matchMedia(COMPACT)?.matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const mq = window.matchMedia(COMPACT);
    if (!mq) return undefined;
    const ch = () => setOn(!!mq.matches);
    ch();
    if (mq.addEventListener) mq.addEventListener("change", ch); else if (mq.addListener) mq.addListener(ch);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", ch); else if (mq.removeListener) mq.removeListener(ch); };
  }, []);
  return on;
}
function AudienceCell({ c }) {
  if (c.counts?.recipients) return <span className="emc-nowrap">{fmtN(c.counts.recipients)}</span>;
  if (c.audience?.size != null) return <span className="emc-nowrap">{fmtN(c.audience.size)} <span className="k-hint">{MODE_WORD[c.audience.mode]}</span></span>;
  return <span className="k-hint">filters</span>;
}

export default function EmailCampaigns() {
  const [view, setView] = useState({ kind: "list" });
  const [filter, setFilter] = useState("all");
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [groups, setGroups] = useState([]);
  const [mailStatus, setMailStatus] = useState(null);
  const compact = useCompact();
  const load = useCallback(() => {
    setError(null);
    emailCampaignsApi.status().then(setMailStatus).catch(() => setMailStatus(null));
    return emailCampaignsApi.list().then((r) => setItems(r.items || [])).catch((e) => setError(errText(e)));
  }, []);
  useEffect(() => {
    load();
    emailCampaignsApi.groups().then((r) => setGroups(r.items || [])).catch(() => setGroups([]));
  }, [load]);
  const open = async (c, step) => {
    try { setView({ kind: "edit", campaign: await emailCampaignsApi.get(c._id), step }); } catch (e) { toast(errText(e), "bad"); }
  };
  // a copy: same type, audience and message, a new draft. The notice reason and the consent tick are asked again.
  const duplicate = async (c) => {
    try {
      const full = await emailCampaignsApi.get(c._id);
      const copy = await emailCampaignsApi.create({
        name: `copy of ${full.name || "campaign"}`.slice(0, 80), kind: full.kind, audience: audienceBody(full.audience), subject: full.subject, preheader: full.preheader,
        heading: full.heading, body: full.body, button: full.button, imageUrl: full.imageUrl, replyTo: full.replyTo, noticeReason: "", consentConfirmed: false,
      });
      toast("copy created");
      load();
      setView({ kind: "edit", campaign: await emailCampaignsApi.get(copy._id), step: 1 });
    } catch (e) { toast(errText(e), "bad"); }
  };
  const removeDraft = async (c) => {
    if (!(await confirmDialog(`"${c.name}" and its message are deleted. this can't be undone.`, { title: "delete this draft?", confirmLabel: "delete draft" }))) return;
    try { await emailCampaignsApi.remove(c._id); toast("draft deleted"); load(); } catch (e) { toast(errText(e), "bad"); }
  };
  const columns = useMemo(() => [
    { key: "name", label: "campaign", render: (c) => <span className="emc-name"><b>{c.name}</b>{c.subject ? <span className="k-hint">{c.subject}</span> : null}{compact && <span className="k-hint emc-name-date"><DateCell c={c} /></span>}</span> },
    { key: "type", label: "type", render: (c) => <KindPill kind={c.kind} /> },
    ...(compact ? [] : [{ key: "who", label: "audience", render: (c) => <AudienceCell c={c} /> }]),
    { key: "status", label: "status", render: (c) => <StatusPill status={c.status} /> },
    { key: "sent", label: "sent", render: (c) => <span className="emc-nowrap">{c.counts?.recipients ? `${fmtN(c.counts.sent)} of ${fmtN(c.counts.recipients)}` : "–"}</span> },
    ...(compact ? [] : [{ key: "when", label: "date", render: (c) => <DateCell c={c} /> }]),
    { key: "menu", label: <span className="sr-only">actions</span>, thStyle: { width: 52 }, render: (c) => (
      <RowMenu name={c.name} items={[{ label: "view", onSelect: () => open(c) }, { label: "duplicate", onSelect: () => duplicate(c) }, { label: "delete draft", danger: true, disabled: c.status !== "draft", onSelect: () => removeDraft(c) }]} />
    ) },
  ], [compact]); // eslint-disable-line react-hooks/exhaustive-deps

  if (view.kind === "edit") {
    return <Editor key={view.campaign?._id || "new"} campaign={view.campaign} groups={groups} status={mailStatus} startStep={view.step}
      onSaved={(c, step) => { load(); if (c) emailCampaignsApi.get(c._id).then((full) => setView({ kind: "edit", campaign: full, step })).catch(() => setView({ kind: "edit", campaign: c, step })); }}
      onBack={() => { load(); setView({ kind: "list" }); }} onResults={(c) => setView({ kind: "results", campaign: c })} />;
  }
  if (view.kind === "results") return <Results campaign={view.campaign} onBack={() => open(view.campaign, 3)} />;

  const list = items || [];
  const test = (FILTERS.find((f) => f[0] === filter) || FILTERS[0])[2];
  const q = query.trim().toLowerCase();
  const rows = list.filter(test).filter((c) => !type || c.kind === type).filter((c) => !q || String(c.name || "").toLowerCase().includes(q) || String(c.subject || "").toLowerCase().includes(q));
  const none = items && items.length === 0;
  const narrowed = filter !== "all" || !!type || !!q;
  const newButton = (label = "new e-mail campaign") => <Button icon="plus" onClick={() => setView({ kind: "edit", campaign: null, step: 1 })}>{label}</Button>;
  const s = mailStatus;
  return (
    <>
      <PageHeader title="e-mail campaigns" sub="write an e-mail, pick who gets it, preview it, and send it now or later." actions={newButton()} />
      {s && s.provider === "none" && <div className="k-note bad" role="alert">e-mail isn't set up on the server: no provider (RESEND_API_KEY or BREVO_API_KEY). campaigns wait until it is.</div>}
      {s && s.jobOn === false && <div className="k-note warn" role="note">the sending job is off on this server (JOB_EMAIL_CAMPAIGNS): campaigns are saved but not sent.</div>}
      <div className="k-stats" role="group" aria-label="today">
        <StatCard label="campaign e-mails today" value={s ? `${fmtN(s.campaignToday)} / ${fmtN(s.campaignLimit)}` : "–"} icon="mail" tone="blue" sub="the daily campaign limit (UTC day)" />
        <StatCard label="all e-mails today" value={s ? `${fmtN(s.sentToday)} / ${fmtN(s.dailyLimit)}` : "–"} icon="send" tone="sky" sub={s ? `the last ${fmtN(s.criticalReserve)} are kept for sign-up codes` : ""} />
        <StatCard label="waiting to send" value={s ? fmtN(s.queued) : "–"} icon="clock" tone="orange" sub={s && s.campaignLimit ? `about ${fmtN(Math.ceil((s.queued || 0) / s.campaignLimit))} day(s)` : ""} />
        <StatCard label="active campaigns" value={s ? fmtN(s.active) : "–"} icon="chart" tone="green" sub={s ? `used today ${pct(s.campaignToday, s.campaignLimit)}` : ""} />
      </div>
      {error ? <ErrorNote text={error} onRetry={load} /> : (
        <>
          {!none && (
            <div className="emc-listbar">
              <Segmented label="status" value={filter} onChange={setFilter}
                options={FILTERS.map(([v, label, t]) => ({ value: v, label, count: items && v !== "all" ? list.filter(t).length : undefined }))} />
              <div className="pc-toolbar">
                <div className="pc-search"><SearchInput aria-label="search campaigns by name or subject" placeholder="search by name or subject" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
                <div className="emc-filter">
                  <Select aria-label="type" value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="">every type</option>
                    <option value="news">news & offers</option>
                    <option value="important">important notice</option>
                  </Select>
                </div>
                {items && <span className="k-hint">{rows.length} of {list.length}</span>}
              </div>
            </div>
          )}
          {!items ? <SkeletonRows rows={5} label="loading campaigns" /> : (
            <Table label="e-mail campaigns" rows={rows} columns={columns} onRowClick={(c) => open(c)} minWidth={compact ? 600 : 920}
              empty={none ? <EmptyState icon="mail" title="no e-mail campaigns yet" text="write your first one: pick who gets it, write it, preview it, send it." action={newButton("write the first one")} />
                : <EmptyState icon="search" title="no campaign matches" text={narrowed ? "try another name, status or type." : "they show here once there are some."}
                  action={narrowed ? <Button variant="secondary" onClick={() => { setFilter("all"); setType(""); setQuery(""); }}>show all campaigns</Button> : null} />} />
          )}
        </>
      )}
    </>
  );
}
