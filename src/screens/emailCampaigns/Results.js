// src/screens/emailCampaigns/Results.js: a campaign's results (feat/email-campaigns-redesign).
//   stat cards: sent, failed, skipped (unsubscribed and other reasons), still to send, each with its share of the list;
//   how far it is; the details (status, started, finished, why people were skipped)
//   recipients: GET /campaigns/:id/recipients, 50 a page, search by address, filter by status (read only)
// Opened / clicked / delivered / bounced aren't tracked by the server yet, so they aren't shown (owner, 21 Dec 2026).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { emailCampaignsApi } from "../../services/api";
import { Button, Card, EmptyState, Facts, PageHeader, Pill, Progress, SearchInput, Select, StatCard, Table } from "../../portal/kit";
import { ErrorNote, PER_PAGE, Pager, useNarrow } from "../universitiesUi";
import { SkeletonRows } from "../pushUi";
import { RECIPIENT, STATUS, StatusPill, errText, fmtN, karachiText } from "./shared";

const share = (n, of) => (of > 0 ? `${Math.round((100 * (n || 0)) / of)}%` : "–");
const reasonText = (r) => String(r || "").replace(/_/g, " ");

function Recipients({ id, onList, nonce }) {
  const narrow = useNarrow();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const ask = useRef(0);
  useEffect(() => { const t = setTimeout(() => { setTerm(q.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [q]);
  const load = useCallback(() => {
    const n = ++ask.current;
    setError(null);
    setData((d) => (d ? { ...d, loading: true } : d));
    return emailCampaignsApi.recipients(id, { page, limit: PER_PAGE, ...(status ? { status } : {}), ...(term ? { q: term } : {}) })
      .then((r) => { if (n === ask.current) setData(r); })
      .catch((e) => { if (n === ask.current) setError(errText(e)); });
  }, [id, page, status, term]);
  useEffect(() => { load(); }, [load, nonce]);
  const filtered = !!(term || status);
  const columns = [
    { key: "email", label: "e-mail", render: (x) => <span className="emc-addr">{x.email}</span> },
    { key: "status", label: "status", render: (x) => { const [label, tone] = RECIPIENT[x.status] || [x.status, "sand"]; return <Pill tone={tone}>{label}</Pill>; } },
    { key: "reason", label: "why skipped", render: (x) => (x.reason ? reasonText(x.reason) : "–") },
    { key: "at", label: "time (Karachi)", render: (x) => <span className="emc-nowrap">{karachiText(x.at) || "–"}</span> },
  ];
  const pager = (where) => data && <Pager page={data.page} pages={data.pages} total={data.total} limit={data.limit} onPage={(p) => setPage(p)} label="recipients" where={where} narrow={narrow} live={where === "top"} />;
  return (
    <Card title="recipients" action={data ? <span className="k-hint">{fmtN(data.total)}{filtered ? " match" : " on the list"}</span> : null}>
      <div className="emc-stack">
        <div className="pc-toolbar">
          <div className="pc-search"><SearchInput aria-label="search recipients by e-mail" placeholder="search by e-mail" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="emc-filter">
            <Select aria-label="recipient status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
              <option value="">every status</option>
              {Object.entries(RECIPIENT).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
            </Select>
          </div>
        </div>
        {error ? <ErrorNote text={error} onRetry={load} /> : !data ? <SkeletonRows rows={5} label="loading recipients" /> : (
          <>
            {pager("top")}
            <Table label="recipients" rows={data.items} rowKey={(x, i) => `${x.email}-${i}`} columns={columns} minWidth={620} loading={data.loading}
              empty={filtered ? <EmptyState icon="search" title="nobody matches" text="try another address or status." action={<Button variant="secondary" onClick={() => { setQ(""); setTerm(""); setStatus(""); setPage(1); }}>clear the search</Button>} />
                : <EmptyState icon="mail" title="no list yet" text={onList ? "the list shows here in a moment." : "the list is written when sending starts."} />} />
            {data.pages > 1 && pager("bottom")}
          </>
        )}
      </div>
    </Card>
  );
}

export default function Results({ campaign, onBack }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  const [nonce, setNonce] = useState(0);
  const load = useCallback(() => { setError(null); return emailCampaignsApi.results(campaign._id).then(setR).catch((e) => setError(errText(e))); }, [campaign._id]);
  useEffect(() => { load(); }, [load]);
  const refresh = () => { load(); setNonce((n) => n + 1); };
  const of = r?.recipients || 0;
  const unsub = r?.skipped?.unsubscribed || 0;
  return (
    <>
      <PageHeader title={`${campaign.name}: results`} sub={r ? <StatusPill status={r.status} /> : "loading…"}
        actions={<><Button variant="ghost" icon="back" onClick={onBack}>back</Button><Button variant="secondary" icon="refresh" onClick={refresh}>refresh</Button></>} />
      {error ? <ErrorNote text={error} onRetry={load} /> : !r ? <SkeletonRows rows={4} label="loading results" /> : (
        <>
          <div className="k-stats" data-testid="results-numbers">
            <StatCard label="sent" value={fmtN(r.sent)} icon="send" tone="green" sub={`${share(r.sent, of)} of ${fmtN(of)}`} />
            <StatCard label="failed" value={fmtN(r.failed)} icon="alert" tone="red" sub={`${share(r.failed, of)} of ${fmtN(of)}`} />
            <StatCard label="skipped" value={fmtN(r.skippedTotal)} icon="minus" tone="yellow" sub={`${share(r.skippedTotal, of)} · ${fmtN(unsub)} unsubscribed`} />
            <StatCard label="still to send" value={fmtN(r.queued)} icon="clock" tone="sky" sub={`${share(r.queued, of)}${r.queued && r.daysLeft ? ` · about ${fmtN(r.daysLeft)} day${r.daysLeft === 1 ? "" : "s"}` : ""}`} />
          </div>
          {r.waitLabel && <div className="k-note warn" role="note">{r.waitLabel}</div>}
          <div className="emc-results-grid">
            <Card title="progress">
              <div className="emc-stack">
                <Progress value={r.done} label={`${r.done}% done · ${fmtN(r.sent + r.failed)} of ${fmtN(of)} handled`} />
                <Facts rows={[["status", (STATUS[r.status] || [r.status])[0]], ["on the list", fmtN(of)], ["started", karachiText(r.startedAt)], ["finished", karachiText(r.finishedAt)],
                  ...Object.entries(r.skipped || {}).filter(([, v]) => v).map(([k, v]) => [`skipped: ${reasonText(k)}`, fmtN(v)])]} />
              </div>
            </Card>
            <Recipients id={campaign._id} onList={of > 0} nonce={nonce} />
          </div>
        </>
      )}
    </>
  );
}
