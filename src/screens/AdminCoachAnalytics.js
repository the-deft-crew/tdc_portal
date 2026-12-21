// AdminCoachAnalytics.js: Admin > overview > resume coach (feat/coach-guide; server: GET /api/analytics/admin/coach,
// permission analytics.view). Counts only, never a student or their words: chats started / finished, the average
// resume score before → after, the median number of questions, the most-skipped questions, what students asked about
// (by topic), and per day the AI failures, the stored answers used instead (fallbacks), the daily-cap hits, the "our AI
// is busy" replies and the admin alerts. Filters: dates (Karachi days), university, target role.
import React, { useCallback, useEffect, useState } from "react";
import { PageHeader, PageLoading, Button, EmptyState, StatCard, Table, Select, DateInput, Field } from "../portal/kit";
import { analyticsApi } from "../services/analyticsApi";

const ROLE_LABEL = {
  swe: "software / IT", data: "data", design: "design", smm: "social media / marketing", biz: "business development",
  acct: "accounts / finance", hr: "HR", sales: "sales", writing: "writing / content", teach: "teaching", support: "customer support",
};
const roleLabel = (k) => ROLE_LABEL[k] || k;
const SKIP_LABEL = (key) => {
  const [topic, why] = String(key || "other").split(":");
  return why === "unclear" ? `${topic} (unclear answers)` : topic;
};
const num = (v) => (v == null ? "–" : String(v));

export default function AdminCoachAnalytics() {
  const [q, setQ] = useState({ from: "", to: "", university: "", role: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(async (params) => {
    setData(null); setError("");
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
    try { setData(await analyticsApi.coachAnalytics(clean)); } catch (e) { setError(e.message || "couldn't load"); }
  }, []);
  useEffect(() => { load(q); }, [load, q]);
  const set = (k) => (e) => setQ((p) => ({ ...p, [k]: e.target.value }));

  const finishRate = data && data.chats.started ? `${Math.round((data.chats.finished / data.chats.started) * 100)}% finished` : "";
  const dayCols = [
    { key: "day", label: "day" },
    { key: "aiFailures", label: "AI failures" },
    { key: "fallbacks", label: "stored answers used" },
    { key: "capHits", label: "daily cap hits" },
    { key: "busy", label: "\"AI busy\" replies" },
    { key: "alerts", label: "alerts" },
  ];
  const tallyCols = (label) => [{ key: "label", label }, { key: "n", label: "times" }];

  return (
    <div className="tdcp k-page" data-screen="coach-analytics">
      <PageHeader title="resume coach" sub="how the resume chat is used: counts only, never a student or what they typed." actions={<Button variant="secondary" icon="refresh" onClick={() => load(q)}>refresh</Button>} />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end", margin: "12px 0" }}>
        <Field label="from" htmlFor="coach-from"><DateInput id="coach-from" value={q.from} onChange={set("from")} /></Field>
        <Field label="to" htmlFor="coach-to"><DateInput id="coach-to" value={q.to} onChange={set("to")} /></Field>
        <Field label="university" htmlFor="coach-uni">
          <Select id="coach-uni" value={q.university} onChange={set("university")} style={{ maxWidth: 320 }}>
            <option value="">all universities</option>
            {(data?.universities || (q.university ? [q.university] : [])).map((u) => <option key={u} value={u}>{u}</option>)}
          </Select>
        </Field>
        <Field label="target role" htmlFor="coach-role">
          <Select id="coach-role" value={q.role} onChange={set("role")} style={{ maxWidth: 260 }}>
            <option value="">all roles</option>
            {(data?.roles || (q.role ? [q.role] : [])).map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
          </Select>
        </Field>
      </div>
      {error ? <EmptyState icon="alert" tone="sand" title="couldn't load" text={error} action={<Button onClick={() => load(q)}>try again</Button>} />
        : !data ? <PageLoading />
          : (
            <>
              <p className="k-hint">{data.range.from} to {data.range.to} (Karachi days)</p>
              <div className="k-stats" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, margin: "12px 0 16px" }}>
                <StatCard label="chats started" value={num(data.chats.started)} tone="blue" />
                <StatCard label="chats finished" value={num(data.chats.finished)} sub={finishRate} tone="green" />
                <StatCard label="score before → after (average)" value={data.score.before == null ? "–" : `${data.score.before} → ${data.score.after}`} tone="orange" />
                <StatCard label="questions per chat (median)" value={num(data.medianQuestions)} tone="sand" />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
                <Table label="most-skipped questions" minWidth={280} columns={tallyCols("most-skipped question")} rows={(data.mostSkipped || []).map((x) => ({ ...x, label: SKIP_LABEL(x.key) }))} rowKey={(r) => r.key} empty={<EmptyState title="no skips yet" />} />
                <Table label="what students asked about" minWidth={280} columns={tallyCols("students asked about")} rows={(data.askedTopics || []).map((x) => ({ ...x, label: x.key }))} rowKey={(r) => r.key} empty={<EmptyState title="no questions yet" />} />
              </div>
              <h2 className="k-h3" style={{ margin: "20px 0 8px" }}>AI health per day</h2>
              <Table label="AI health per day" columns={dayCols} rows={data.perDay || []} rowKey={(r) => r.day} empty={<EmptyState title="no AI failures, fallbacks or cap hits" />} />
              {(data.errorTypes || []).length > 0 && <p className="k-hint" style={{ marginTop: 8 }}>error types: {data.errorTypes.map((e) => `${e.key} (${e.n})`).join(", ")}</p>}
              <p className="k-hint" style={{ marginTop: 12 }}>stored answers: when the AI is over a student's daily cap, fails, or gives an answer that isn't backed by their resume, the coach uses a written mini-guide instead. "AI busy": the AI failed twice; the student's answer was kept for "try again". admins get an alert when failures pass the threshold in 10 minutes.</p>
            </>
          )}
    </div>
  );
}
