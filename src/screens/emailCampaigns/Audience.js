// src/screens/emailCampaigns/Audience.js: step 1 of the e-mail campaign editor (feat/email-campaigns-redesign).
//   ChoiceCard   a radio as a card (the campaign type, who gets it)
//   Filters      the filter-based audiences: all students / by university / by city, the rest folded in "more filters"
//   People       search accounts and pick them (chips)
//   PastedList   pasted addresses, and the yellow box for addresses that aren't tdc accounts (the consent tick)
//   LiveCount    "about N people will get this"
// The server counts and checks everything again; this only shows and asks.
import React, { useEffect, useId, useState } from "react";
import { emailCampaignsApi } from "../../services/api";
import { Button, Checkbox, Field, Input, SearchInput, Select, Textarea } from "../../portal/kit";
import Ico from "../../portal/Ico";
import UniversitySearch from "../UniversitySearch";
import { MAX_LIST, QUICK_CITIES, ROLE_WORD, UNI_TYPES, USER_TYPES, errText, fmtN, splitList } from "./shared";

/** a radio drawn as a card: icon, title, a line of help; locked = shown, not choosable (with why) */
export function ChoiceCard({ name, value, checked, onChange, icon, tone = "sand", title, text, disabled, locked, testId }) {
  const id = useId();
  return (
    <label className={`emc-choice${checked ? " on" : ""}${disabled ? " off" : ""}${locked ? " locked" : ""}`} data-testid={testId}>
      <input type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} aria-label={title} aria-describedby={`${id}-t`} />
      <Ico kind={locked ? "lock" : icon} tone={locked ? "sand" : tone} size={36} />
      <span className="emc-choice-txt">
        <b>{title}</b>
        <span id={`${id}-t`} className="k-hint">{text}</span>
      </span>
      {checked && <span className="emc-choice-tick" aria-hidden="true"><Ico kind="check" tone="ink" size={22} /></span>}
    </label>
  );
}

// ── the filter audiences ──
export function Filters({ filters, groups, focus, onChange, disabled }) {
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
    <div className="emc-panel" data-testid={`audience-panel-${focus}`}>
      {focus === "all" && <p className="k-hint" style={{ margin: 0 }}>every student with an e-mail address. narrow it down below, or pick “by university” or “by city”.</p>}
      {focus === "university" && (
        <div>
          <div className="k-label" style={{ marginBottom: 6 }}>universities</div>
          <div className="pc-chips" role="group" aria-label="universities picked">
            {unis.map((id) => <span key={id} className="pc-chip">{names[id] || "a saved university"}<button type="button" disabled={disabled} aria-label={`remove ${names[id] || "university"}`} onClick={() => set("universityIds", unis.filter((x) => x !== id))}>×</button></span>)}
            {!unis.length && <span className="k-hint" style={{ alignSelf: "center" }}>no university picked yet</span>}
            {!disabled && <Button size="sm" variant="secondary" icon={picking ? undefined : "plus"} aria-expanded={picking} onClick={() => setPicking((p) => !p)}>{picking ? "done" : "add a university"}</Button>}
          </div>
          {picking && (
            <div style={{ marginTop: 8 }}>
              <UniversitySearch id="emc-add-uni" label="find a university" value={null} onChange={(u) => {
                if (!u?.id || unis.includes(u.id)) return;
                setNames((n) => ({ ...n, [u.id]: u.name }));
                set("universityIds", [...unis, u.id]);
              }} />
            </div>
          )}
        </div>
      )}
      {focus === "city" && (
        <>
          <Field label="cities" hint="comma-separated, e.g. Lahore, Karachi" htmlFor="emc-cities" style={{ marginBottom: 0 }}>
            <Input id="emc-cities" disabled={disabled} value={cities.join(", ")} onChange={(e) => set("cities", splitList(e.target.value))} placeholder="Lahore" />
          </Field>
          <div className="pc-chips" role="group" aria-label="quick cities">
            {QUICK_CITIES.filter((c) => !cities.some((x) => x.toLowerCase() === c.toLowerCase())).map((c) => (
              <Button key={c} size="sm" variant="secondary" disabled={disabled} aria-label={`add ${c}`} onClick={() => set("cities", [...cities, c])}>+ {c}</Button>
            ))}
          </div>
        </>
      )}
      <details className="pc-more">
        <summary>more filters</summary>
        <div className="emc-more">
          <div>
            <div className="k-label" id="emc-types-label" style={{ marginBottom: 6 }}>who (students unless you change it)</div>
            <div className="pc-chips" role="group" aria-labelledby="emc-types-label">
              {USER_TYPES.map(([t, label]) => (
                <Button key={t} size="sm" disabled={disabled} variant={types.includes(t) ? "primary" : "secondary"} aria-pressed={types.includes(t)}
                  onClick={() => { const next = types.includes(t) ? types.filter((x) => x !== t) : [...types, t]; if (next.length) set("userTypes", next.length === 1 && next[0] === "student" ? undefined : next); }}>{label}</Button>
              ))}
            </div>
          </div>
          {students && (
            <div>
              <div className="k-label" id="emc-unitypes-label" style={{ marginBottom: 6 }}>type of place</div>
              <div className="pc-chips" role="group" aria-labelledby="emc-unitypes-label">
                {UNI_TYPES.map(([t, label]) => (
                  <Button key={t} size="sm" disabled={disabled} variant={(filters.universityTypes || []).includes(t) ? "primary" : "secondary"} aria-pressed={(filters.universityTypes || []).includes(t)} onClick={() => toggle("universityTypes", t)}>{label}</Button>
                ))}
              </div>
            </div>
          )}
          {groups.length > 0 && (
            <Field label="only a group (voucher groups)" htmlFor="emc-group" hint="a group of students made on the vouchers page">
              <Select id="emc-group" disabled={disabled} value={(filters.includeGroupIds || [])[0] || ""} onChange={(e) => set("includeGroupIds", e.target.value ? [e.target.value] : undefined)}>
                <option value="">no group: everyone the filters match</option>
                {groups.map((g) => <option key={g._id} value={g._id}>{g.name}{g.size != null ? ` (${fmtN(g.size)})` : ""}</option>)}
              </Select>
            </Field>
          )}
          {students && (
            <div className="pc-two">
              <Field label="gender" htmlFor="emc-gender">
                <Select id="emc-gender" disabled={disabled} value={(filters.genders || [])[0] || ""} onChange={(e) => set("genders", e.target.value ? [e.target.value] : undefined)}>
                  <option value="">everyone</option><option value="Female">female</option><option value="Male">male</option>
                </Select>
              </Field>
              <Field label="active in the last (days)" htmlFor="emc-active">
                <Input id="emc-active" type="number" min={1} max={365} disabled={disabled} value={filters.activeWithinDays || ""} onChange={(e) => set("activeWithinDays", e.target.value ? Number(e.target.value) : undefined)} />
              </Field>
              <Field label="inactive for (days)" htmlFor="emc-inactive">
                <Input id="emc-inactive" type="number" min={1} max={365} disabled={disabled} value={filters.inactiveForDays || ""} onChange={(e) => set("inactiveForDays", e.target.value ? Number(e.target.value) : undefined)} />
              </Field>
              <Field label="signed up in the last (days)" htmlFor="emc-new">
                <Input id="emc-new" type="number" min={1} max={365} disabled={disabled} value={filters.newWithinDays || ""} onChange={(e) => set("newWithinDays", e.target.value ? Number(e.target.value) : undefined)} />
              </Field>
              {[["verified", "verified"], ["claimed", "claimed a discount"], ["hasEventTicket", "has an event ticket"], ["appliedToJob", "applied to a job"]].map(([k, label]) => (
                <Field key={k} label={label} htmlFor={`emc-${k}`}>
                  <Select id={`emc-${k}`} disabled={disabled} value={tri(k)} onChange={triSet(k)}><option value="">any</option><option value="yes">yes</option><option value="no">no</option></Select>
                </Field>
              ))}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

// ── picked people ──
export function People({ picked, onChange, disabled }) {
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
    <div className="emc-panel" data-testid="audience-panel-people">
      {!disabled && (
        <div className="pc-two">
          <Field label="find people" htmlFor="emc-people-q" hint="a name, brand, company, university or e-mail">
            <SearchInput id="emc-people-q" aria-label="find people" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Sample Cafe" />
          </Field>
          <Field label="only" htmlFor="emc-people-role">
            <Select id="emc-people-role" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">everyone</option>
              {USER_TYPES.map(([t, label]) => <option key={t} value={t}>{label}</option>)}
            </Select>
          </Field>
        </div>
      )}
      {!disabled && found && (found.error ? <div className="k-note bad">{found.error}</div> : (
        <ul className="emc-found" aria-label="people found">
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
      <div>
        <div className="k-label" style={{ marginBottom: 6 }}>picked ({fmtN(picked.length)})</div>
        <div className="pc-chips" role="group" aria-label="people picked" data-testid="people-picked">
          {picked.map((p) => <span key={p._id} className="pc-chip">{p.label || p.email}{p.role ? <span className="k-hint" style={{ marginLeft: 4 }}>{ROLE_WORD[p.role] || p.role}</span> : null}<button type="button" disabled={disabled} aria-label={`remove ${p.label || "person"}`} onClick={() => onChange(picked.filter((x) => String(x._id) !== String(p._id)))}>×</button></span>)}
          {!picked.length && <span className="k-hint">nobody picked yet</span>}
        </div>
      </div>
    </div>
  );
}

// ── pasted addresses ──
export function PastedList({ pasted, onPasted, emails, badEmails, nonAccounts, important, consent, onConsent, disabled }) {
  const missing = !important && nonAccounts > 0 && !consent;
  return (
    <div className="emc-panel" data-testid="audience-panel-list">
      <Field label="e-mail addresses" htmlFor="emc-emails" style={{ marginBottom: 0 }}
        hint={`one per line, or separated by commas. up to ${fmtN(MAX_LIST)}. people with a tdc account get their name filled in.${emails.length ? ` ${fmtN(emails.length)} address${emails.length === 1 ? "" : "es"} so far.` : ""}`}
        error={badEmails.length ? `not an e-mail address: ${badEmails.slice(0, 3).join(", ")}` : emails.length > MAX_LIST ? `at most ${fmtN(MAX_LIST)}` : null}>
        <Textarea id="emc-emails" rows={6} value={pasted} disabled={disabled} invalid={badEmails.length > 0} onChange={(e) => onPasted(e.target.value)} placeholder={"ali@example.com\nsara@example.com"} />
      </Field>
      {nonAccounts > 0 && (
        <div className="k-note warn emc-notebox" data-testid="non-accounts" role="note">
          <Ico kind="alert" tone="yellow" size={32} />
          <div className="emc-notebox-body">
            <b>{fmtN(nonAccounts)} of these addresses {nonAccounts === 1 ? "isn't a tdc account" : "aren't tdc accounts"}.</b>
            {important ? <span>an important notice still goes to them.</span> : (
              <>
                <span>news and offers can only go to people who aren't tdc accounts if they agreed to get e-mails from tdc.</span>
                <Checkbox label="these people agreed to get e-mails from tdc" checked={!!consent} disabled={disabled} onChange={(e) => onConsent(e.target.checked)} />
                {missing && <span className="emc-notebox-need">tick the box, or remove those addresses, before you send.</span>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** the live count */
export function LiveCount({ count, kind }) {
  return (
    <div className="pc-countbox emc-count" role="status" aria-live="polite" data-testid="live-count">
      {!count || count.loading ? <span className="k-hint">counting…</span>
        : count.error ? <span className="k-error">{count.error}</span>
        : <>
          <div className="pc-bigcount">about {fmtN(count.sendable)} {count.sendable === 1 ? "person" : "people"}<span className="pc-bigcount-sub">will get this</span></div>
          <span className="k-hint">
            {count.mode === "emails" ? `${fmtN(count.total)} addresses` : `${fmtN(count.total)} accounts · ${fmtN(count.withEmail)} with an e-mail address`}
            {kind === "news" ? ` · ${fmtN(count.unsubscribed)} unsubscribed (left out)` : " · important: unsubscribed people get it too"}
          </span>
          {count.sendable === 0 && <div className="k-note bad" role="note">nobody gets this e-mail with this audience.</div>}
          {count.days > 1 && <div className="k-note warn" role="note">at {fmtN(count.dailyLimit)} campaign e-mails a day this takes about {fmtN(count.days)} days. the rest wait for the next day on their own.</div>}
        </>}
    </div>
  );
}
