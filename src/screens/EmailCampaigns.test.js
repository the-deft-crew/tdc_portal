// feat/email-campaigns + fix/email-campaign-safety + feat/email-campaigns-redesign: the admin e-mail campaigns page.
// list (status chips, search, type filter, row menu: view / duplicate / delete draft), the 3-step editor (stepper,
// sticky bar, audience cards, live count, the important-notice section, the consent box, preview desktop / phone,
// review & send with a DD/MM/YYYY Karachi schedule), results (stat cards, recipients 50 a page). The server checks
// everything again.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import EmailCampaigns, { parseEmails, looksLikeEmail, toScheduleAt, ymdText, karachiText } from "./EmailCampaigns";
import { emailCampaignsApi } from "../services/api";
import { toast, confirmDialog } from "../portal/kit";
import { AdminAccessContext } from "../portal/adminAccess";

jest.mock("../services/api", () => ({
  __esModule: true,
  emailCampaignsApi: {
    status: jest.fn(), list: jest.fn(), count: jest.fn(), people: jest.fn(), groups: jest.fn(), preview: jest.fn(), create: jest.fn(),
    get: jest.fn(), update: jest.fn(), remove: jest.fn(), test: jest.fn(), action: jest.fn(), results: jest.fn(), recipients: jest.fn(),
  },
}));
jest.mock("../portal/kit", () => ({ ...jest.requireActual("../portal/kit"), toast: jest.fn(), confirmDialog: jest.fn() }));
jest.mock("./UniversitySearch", () => () => null);

const STATUS = { provider: "resend", jobOn: true, sentToday: 12, campaignToday: 4, dailyLimit: 100, criticalReserve: 30, campaignLimit: 50, queued: 120, active: 1 };
const COUNT = { mode: "filters", total: 10, withEmail: 9, noEmail: 1, unsubscribed: 2, sendable: 7, dailyLimit: 50, days: 1 };
const PREVIEW = { subject: "Ayesha, hello", preheader: "a short line", html: "<!doctype html><p>hello Ayesha</p>", text: "hello", sample: { name: "Ayesha Khan" }, problem: null };
const camp = (over = {}) => ({
  _id: "e1", name: "Lahore launch", kind: "news", status: "draft", audience: { mode: "filters", filters: { cities: ["Lahore"] }, userIds: [], emails: [] },
  subject: "{first_name}, hello", preheader: "", heading: "Big news", body: "the message", button: { label: "", url: "" }, imageUrl: "", replyTo: "",
  counts: { recipients: 0, sent: 0, failed: 0, skipped: {} }, scheduleAt: null, scheduleAtKarachi: null, waitLabel: "", createdAt: "2026-12-20T05:00:00Z", ...over,
});
const access = (permissions) => ({ loaded: true, level: "member", permissions, can: (p) => permissions.includes(p) });

beforeEach(() => {
  jest.resetAllMocks();
  emailCampaignsApi.status.mockResolvedValue(STATUS);
  emailCampaignsApi.list.mockResolvedValue({ items: [] });
  emailCampaignsApi.groups.mockResolvedValue({ items: [{ _id: "g1", name: "Top crew", kind: "manual", size: 2 }] });
  emailCampaignsApi.count.mockResolvedValue(COUNT);
  emailCampaignsApi.preview.mockResolvedValue(PREVIEW);
  emailCampaignsApi.people.mockResolvedValue({ items: [] });
  confirmDialog.mockResolvedValue(true);
});
const wrap = (ui, permissions) => (permissions ? <AdminAccessContext.Provider value={access(permissions)}>{ui}</AdminAccessContext.Provider> : ui);
const openNew = async (permissions) => {
  render(wrap(<EmailCampaigns />, permissions));
  fireEvent.click(await screen.findByRole("button", { name: "new e-mail campaign" }));
  await screen.findByRole("heading", { name: /new e-mail campaign/ });
};
const openCampaign = async (c, permissions) => {
  emailCampaignsApi.list.mockResolvedValue({ items: [c] });
  emailCampaignsApi.get.mockResolvedValue(c);
  render(wrap(<EmailCampaigns />, permissions));
  fireEvent.click(await screen.findByText(c.name));
  await screen.findByRole("heading", { name: new RegExp(c.name) });
};
const toStep = (n) => fireEvent.click(screen.getByTestId(`stepper-${n}`));
const countSays = (re) => waitFor(() => expect(within(screen.getByTestId("live-count")).getByText(re)).toBeInTheDocument(), { timeout: 2000 });

test("helpers: pasted addresses, DD/MM/YYYY ↔ the server's Karachi time", () => {
  expect(parseEmails("A@x.com, b@x.com\nb@X.com; <c@y.org>")).toEqual(["a@x.com", "b@x.com", "c@y.org"]);
  expect(looksLikeEmail("a@x.com")).toBe(true);
  expect(looksLikeEmail("nope")).toBe(false);
  expect(toScheduleAt("02/01/2099", "10:30")).toBe("2099-01-02T10:30");
  expect(toScheduleAt("31/02/2099", "10:30")).toBeNull();
  expect(toScheduleAt("2099-01-02", "10:30")).toBeNull();
  expect(ymdText("2026-12-28 10:00")).toBe("28/12/2026 10:00");
  expect(karachiText("2026-12-21T06:00:00Z")).toBe("21/12/2026 11:00");
});

// ── list ──
test("the list: header button, today's status, an empty state", async () => {
  render(<EmailCampaigns />);
  expect(await screen.findByText("no e-mail campaigns yet")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "new e-mail campaign" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "write the first one" })).toBeInTheDocument();
  expect(screen.getByText("4 / 50")).toBeInTheDocument();
  expect(screen.getByText(/the last 30 are kept for sign-up codes/)).toBeInTheDocument();
});

test("the list: type badge, sent of total on one cell, date DD/MM/YYYY, warnings", async () => {
  emailCampaignsApi.status.mockResolvedValue({ ...STATUS, provider: "none", jobOn: false });
  emailCampaignsApi.list.mockResolvedValue({ items: [camp({ status: "sent", kind: "important", counts: { recipients: 118, sent: 117, failed: 1 }, startedAt: "2026-12-18T05:00:00Z" })] });
  render(<EmailCampaigns />);
  expect(await screen.findByText(/e-mail isn't set up on the server/)).toBeInTheDocument();
  expect(screen.getByText(/the sending job is off/)).toBeInTheDocument();
  expect(screen.getByText("117 of 118")).toHaveClass("emc-nowrap");
  expect(within(screen.getByRole("table")).getByText("important notice")).toBeInTheDocument();
  expect(screen.getByText("18/12/2026 10:00")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "date" })).toBeInTheDocument();
});

test("the list: status chips, search and the type filter", async () => {
  emailCampaignsApi.list.mockResolvedValue({ items: [
    camp({ _id: "a", name: "Draft one" }), camp({ _id: "b", name: "Notice two", kind: "important", status: "scheduled", scheduleAtKarachi: "2026-12-28 10:00" }),
    camp({ _id: "c", name: "Broken three", status: "failed" }), camp({ _id: "d", name: "Sent four", status: "sent" }),
  ] });
  render(<EmailCampaigns />);
  await screen.findByText("Draft one");
  const chips = screen.getByRole("group", { name: "status" });
  fireEvent.click(within(chips).getByRole("button", { name: /failed/ }));
  expect(screen.getByText("Broken three")).toBeInTheDocument();
  expect(screen.queryByText("Draft one")).not.toBeInTheDocument();
  fireEvent.click(within(chips).getByRole("button", { name: /^all/ }));
  fireEvent.change(screen.getByLabelText("type"), { target: { value: "important" } });
  expect(screen.getByText("Notice two")).toBeInTheDocument();
  expect(screen.getByText("28/12/2026 10:00")).toBeInTheDocument();
  expect(screen.queryByText("Sent four")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("type"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("search campaigns by name or subject"), { target: { value: "nothing like it" } });
  expect(screen.getByText("no campaign matches")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "show all campaigns" }));
  expect(screen.getByText("Sent four")).toBeInTheDocument();
});

test("row menu: duplicate makes a new draft (reason and consent cleared), opens it at step 1, toast", async () => {
  const c = camp({ kind: "important", noticeReason: "Privacy policy changes on 1 January", consentConfirmed: true, status: "sent" });
  emailCampaignsApi.list.mockResolvedValue({ items: [c] });
  emailCampaignsApi.get.mockImplementation((id) => Promise.resolve(id === "e2" ? camp({ _id: "e2", name: "copy of Lahore launch", kind: "important" }) : c));
  emailCampaignsApi.create.mockResolvedValue({ _id: "e2" });
  render(wrap(<EmailCampaigns />, ["email.send", "email.notice"]));
  fireEvent.click(await screen.findByRole("button", { name: "actions for Lahore launch" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "duplicate" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("copy created"));
  expect(emailCampaignsApi.create.mock.calls[0][0]).toMatchObject({ name: "copy of Lahore launch", kind: "important", noticeReason: "", consentConfirmed: false, audience: { mode: "filters", filters: { cities: ["Lahore"] } } });
  await screen.findByRole("heading", { name: /copy of Lahore launch/ });
  expect(screen.getByTestId("stepper-1")).toHaveAttribute("aria-current", "step");
});

test("row menu: delete draft asks first; only drafts", async () => {
  emailCampaignsApi.list.mockResolvedValue({ items: [camp(), camp({ _id: "s", name: "Gone out", status: "sent" })] });
  emailCampaignsApi.remove.mockResolvedValue({ ok: true });
  render(<EmailCampaigns />);
  fireEvent.click(await screen.findByRole("button", { name: "actions for Gone out" }));
  expect(screen.getByRole("menuitem", { name: "delete draft" })).toBeDisabled();
  fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
  fireEvent.click(screen.getByRole("button", { name: "actions for Lahore launch" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "delete draft" }));
  await waitFor(() => expect(emailCampaignsApi.remove).toHaveBeenCalledWith("e1"));
  expect(confirmDialog.mock.calls[0][1].title).toBe("delete this draft?");
  expect(toast).toHaveBeenCalledWith("draft deleted");
});

test("the list: a load error with try again", async () => {
  emailCampaignsApi.list.mockRejectedValueOnce({ response: { data: { message: "The server is busy." } } });
  render(<EmailCampaigns />);
  expect(await screen.findByText(/The server is busy\./)).toBeInTheDocument();
  emailCampaignsApi.list.mockResolvedValue({ items: [] });
  fireEvent.click(screen.getByRole("button", { name: "try again" }));
  expect(await screen.findByText("no e-mail campaigns yet")).toBeInTheDocument();
});

// ── editor: steps, audience, live count ──
test("stepper and sticky bar: next / back move between the three steps", async () => {
  await openNew();
  expect(screen.getByTestId("stepper-1")).toHaveAttribute("aria-current", "step");
  const bar = screen.getByTestId("step-bar");
  expect(within(bar).getByText(/step 1 of 3/)).toBeInTheDocument();
  fireEvent.click(within(bar).getByRole("button", { name: "next: message" }));
  expect(screen.getByLabelText(/^subject/)).toBeInTheDocument();
  fireEvent.click(within(bar).getByRole("button", { name: "next: review & send" }));
  expect(screen.getByTestId("review-summary")).toBeInTheDocument();
  expect(within(bar).queryByRole("button", { name: /^next/ })).not.toBeInTheDocument();
  fireEvent.click(within(bar).getByRole("button", { name: "back" }));
  expect(screen.getByTestId("stepper-2")).toHaveAttribute("aria-current", "step");
});

test("live count: 'X people will get this', in the bar too, and follows the audience cards", async () => {
  await openNew();
  await countSays(/about 7 people/);
  expect(within(screen.getByTestId("live-count")).getByText("will get this")).toBeInTheDocument();
  expect(within(screen.getByTestId("live-count")).getByText(/2 unsubscribed \(left out\)/)).toBeInTheDocument();
  expect(within(screen.getByTestId("step-bar")).getByText(/about 7 people/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("radio", { name: "by city" }));
  fireEvent.click(screen.getByRole("button", { name: "add Lahore" }));
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "filters", filters: { cities: ["Lahore"] } }, "news"), { timeout: 2000 });
  emailCampaignsApi.count.mockResolvedValue({ ...COUNT, sendable: 1 });
  fireEvent.click(screen.getByRole("button", { name: "brands" }));
  fireEvent.change(screen.getByLabelText("only a group (voucher groups)"), { target: { value: "g1" } });
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "filters", filters: { cities: ["Lahore"], userTypes: ["student", "brand"], includeGroupIds: ["g1"] } }, "news"), { timeout: 2000 });
  await countSays(/about 1 person/);
  fireEvent.click(screen.getByRole("radio", { name: "all students" }));
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "filters", filters: { userTypes: ["student", "brand"], includeGroupIds: ["g1"] } }, "news"), { timeout: 2000 });
});

test("pick people: search, add all, chips; the count uses their ids", async () => {
  emailCampaignsApi.people.mockResolvedValue({ items: [{ _id: "u1", label: "Sample Cafe", role: "brand", email: "cafe@x.com" }, { _id: "u2", label: "Sample Labs", role: "employee", email: "" }] });
  await openNew();
  fireEvent.click(screen.getByRole("radio", { name: "pick people" }));
  fireEvent.change(screen.getByLabelText("find people"), { target: { value: "sample" } });
  const found = await screen.findByRole("list", { name: "people found" }, { timeout: 2000 });
  fireEvent.click(within(found).getByRole("button", { name: "add all 2" }));
  const chips = screen.getByTestId("people-picked");
  expect(within(chips).getByText("Sample Cafe")).toBeInTheDocument();
  expect(within(chips).getByText("employer")).toBeInTheDocument();
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "people", userIds: ["u1", "u2"] }, "news"), { timeout: 2000 });
});

test("pasted list: counted, a bad address is named and not sent to the server", async () => {
  await openNew();
  fireEvent.click(screen.getByRole("radio", { name: "pasted list" }));
  fireEvent.change(screen.getByLabelText("e-mail addresses"), { target: { value: "a@x.com\nB@x.com, a@x.com" } });
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "emails", emails: ["a@x.com", "b@x.com"] }, "news"), { timeout: 2000 });
  emailCampaignsApi.count.mockClear();
  fireEvent.change(screen.getByLabelText("e-mail addresses"), { target: { value: "a@x.com, oops" } });
  expect((await screen.findAllByText(/oops/)).length).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 700));
  expect(emailCampaignsApi.count).not.toHaveBeenCalled();
});

// ── message, preview ──
test("message: the server's preview in a sandboxed frame, desktop / phone, placeholders where the cursor was", async () => {
  await openNew();
  toStep(2);
  const frame = await screen.findByTestId("preview-frame", {}, { timeout: 2000 });
  expect(frame).toHaveAttribute("sandbox", "");
  expect(frame.getAttribute("srcdoc")).toContain("hello Ayesha");
  expect(within(screen.getByTestId("preview-inbox")).getByText("Ayesha, hello")).toBeInTheDocument();
  expect(screen.getByTestId("preview-device")).toHaveAttribute("data-device", "desktop");
  fireEvent.click(within(screen.getByRole("group", { name: "preview size" })).getByRole("button", { name: "phone" }));
  expect(screen.getByTestId("preview-device")).toHaveAttribute("data-device", "phone");
  expect(screen.getByText("save the draft to send a test to yourself.")).toBeInTheDocument();
  fireEvent.focus(screen.getByLabelText(/^subject/));
  fireEvent.click(screen.getByRole("button", { name: "{first_name}" }));
  expect(screen.getByLabelText(/^subject/)).toHaveValue("{first_name}");
  await waitFor(() => expect(emailCampaignsApi.preview).toHaveBeenLastCalledWith(expect.objectContaining({ subject: "{first_name}", kind: "news" })), { timeout: 2000 });
});

test("save a draft: the fields go to the server as typed; the step is kept", async () => {
  emailCampaignsApi.create.mockResolvedValue(camp());
  emailCampaignsApi.get.mockResolvedValue(camp());
  await openNew();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Lahore launch" } });
  toStep(2);
  fireEvent.change(screen.getByLabelText(/^heading/), { target: { value: "Big news" } });
  fireEvent.change(screen.getByLabelText("button text (optional)"), { target: { value: "open" } });
  fireEvent.change(screen.getByLabelText("button link"), { target: { value: "https://gettdc.pk" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(emailCampaignsApi.create).toHaveBeenCalled());
  expect(emailCampaignsApi.create.mock.calls[0][0]).toMatchObject({ name: "Lahore launch", kind: "news", heading: "Big news", button: { label: "open", url: "https://gettdc.pk" }, audience: { mode: "filters", filters: {} } });
  expect(toast).toHaveBeenCalledWith("saved");
  await screen.findByRole("heading", { name: /Lahore launch/ });
  expect(screen.getByTestId("stepper-2")).toHaveAttribute("aria-current", "step");
});

test("leaving with unsaved changes asks first", async () => {
  confirmDialog.mockResolvedValue(false);
  await openNew();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "half done" } });
  fireEvent.click(screen.getByRole("button", { name: "back to campaigns" }));
  await waitFor(() => expect(confirmDialog).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ title: "leave without saving?" })));
  expect(screen.getByLabelText("campaign name")).toHaveValue("half done");
});

// ── review & send ──
test("review: the summary card; test to me; send now asks first; schedule takes DD/MM/YYYY Karachi time", async () => {
  emailCampaignsApi.test.mockResolvedValue({ sent: true, to: "me@x.com" });
  emailCampaignsApi.action.mockResolvedValue(camp({ status: "preparing" }));
  await openCampaign(camp());
  await countSays(/about 7 people/);
  toStep(3);
  const sum = screen.getByTestId("review-summary");
  expect(within(sum).getByText("news & offers")).toBeInTheDocument();
  expect(within(sum).getByText("students in Lahore")).toBeInTheDocument();
  expect(within(sum).getByText("about 7")).toBeInTheDocument();
  expect(within(sum).getByText("now, when you press send")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "send test to me" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("test sent to me@x.com", "ok"));
  fireEvent.click(screen.getByRole("button", { name: "send now" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "send", { scheduleAt: null }));
  expect(confirmDialog.mock.calls[0][1].title).toBe("send this e-mail now?");
  fireEvent.click(within(screen.getByRole("group", { name: "when" })).getByRole("button", { name: "pick a time" }));
  fireEvent.change(screen.getByLabelText("date (DD/MM/YYYY)"), { target: { value: "31022099" } });
  fireEvent.change(screen.getByLabelText("time (Karachi, 24-hour)"), { target: { value: "1030" } });
  expect(screen.getByLabelText("date (DD/MM/YYYY)")).toHaveValue("31/02/2099");
  expect(screen.getByText("that date doesn't exist")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "schedule" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("date (DD/MM/YYYY)"), { target: { value: "02/01/2099" } });
  expect(within(sum).getByText("02/01/2099 10:30 (Karachi)")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "schedule" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "send", { scheduleAt: "2099-01-02T10:30" }));
  expect(toast).toHaveBeenCalledWith("scheduled");
});

test("review: a time in the past can't be scheduled", async () => {
  await openCampaign(camp());
  toStep(3);
  fireEvent.click(within(screen.getByRole("group", { name: "when" })).getByRole("button", { name: "pick a time" }));
  fireEvent.change(screen.getByLabelText("date (DD/MM/YYYY)"), { target: { value: "01/01/2020" } });
  fireEvent.change(screen.getByLabelText("time (Karachi, 24-hour)"), { target: { value: "09:00" } });
  expect(screen.getByText("pick a time in the future")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "schedule" })).toBeDisabled();
});

test("send waits until changes are saved; what's missing is listed", async () => {
  await openCampaign(camp({ heading: "" }));
  toStep(3);
  expect(within(screen.getByTestId("review-missing")).getByText("write a heading (step 2)")).toBeInTheDocument();
  toStep(2);
  fireEvent.change(screen.getByLabelText(/^heading/), { target: { value: "changed" } });
  toStep(3);
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
  expect(screen.getAllByText("save your changes first.").length).toBeGreaterThan(0);
  expect(within(screen.getByTestId("step-bar")).getByText(/not saved/)).toBeInTheDocument();
});

test("delete draft from the review asks first", async () => {
  emailCampaignsApi.remove.mockResolvedValue({ ok: true });
  await openCampaign(camp());
  toStep(3);
  fireEvent.click(screen.getByRole("button", { name: "delete draft" }));
  await waitFor(() => expect(emailCampaignsApi.remove).toHaveBeenCalledWith("e1"));
  expect(confirmDialog.mock.calls[0][1].title).toBe("delete this draft?");
  expect(toast).toHaveBeenCalledWith("draft deleted");
});

test("sending: opens at review, pause, the wait reason, cancel asks first", async () => {
  const c = camp({ status: "sending", startedAt: "2026-12-21T08:00:00Z", counts: { recipients: 120, sent: 50, failed: 1, skipped: { unsubscribed: 3 } }, waitLabel: "today's campaign e-mails are used up: it goes on tomorrow" });
  emailCampaignsApi.action.mockResolvedValue({ ...c, status: "paused" });
  await openCampaign(c);
  expect(screen.getByTestId("stepper-3")).toHaveAttribute("aria-current", "step");
  expect(screen.getByText(/goes on tomorrow/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "pause" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "pause", {}));
  expect(toast).toHaveBeenCalledWith("paused");
  fireEvent.click(screen.getByRole("button", { name: "cancel campaign" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "cancel", {}));
  expect(confirmDialog).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ title: "cancel this campaign?" }));
  toStep(2);
  expect(screen.getByLabelText(/^heading/)).toBeDisabled();
});

test("a server refusal is shown in its own words", async () => {
  emailCampaignsApi.create.mockRejectedValue({ response: { data: { message: "The button link must be a full https:// address." } } });
  await openNew();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "x" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("The button link must be a full https:// address.", "bad"));
});

// ── results ──
test("results: stat cards with %, no open / click cards; recipients 50 a page, search, status filter", async () => {
  const c = camp({ status: "sending", startedAt: "2026-12-21T08:00:00Z", counts: { recipients: 120, sent: 50, failed: 1, skipped: { unsubscribed: 3 } } });
  emailCampaignsApi.results.mockResolvedValue({ status: "sending", recipients: 120, sent: 50, failed: 1, skipped: { unsubscribed: 3 }, skippedTotal: 3, queued: 66, done: 43, daysLeft: 2, waitLabel: "", startedAt: c.startedAt, finishedAt: null });
  const page = (p, n, total) => ({ items: Array.from({ length: n }, (_, i) => ({ email: `p${p}-${i}@example.org`, status: i === 0 ? "skipped" : "sent", reason: i === 0 ? "unsubscribed" : "", at: "2026-12-21T06:00:00Z" })), page: p, limit: 50, total, pages: Math.ceil(total / 50) });
  emailCampaignsApi.recipients.mockImplementation((id, q) => Promise.resolve(q.q ? page(1, 1, 1) : page(q.page, q.page === 3 ? 20 : 50, 120)));
  await openCampaign(c);
  fireEvent.click(screen.getByRole("button", { name: "results" }));
  const nums = await screen.findByTestId("results-numbers");
  expect(within(nums).getByText("42% of 120")).toBeInTheDocument();
  expect(within(nums).getByText("3% · 3 unsubscribed")).toBeInTheDocument();
  expect(within(nums).getByText(/55% · about 2 days/)).toBeInTheDocument();
  expect(screen.queryByText(/opened|clicked|bounced|delivered/i)).not.toBeInTheDocument();
  expect(screen.getByText("skipped: unsubscribed")).toBeInTheDocument();
  await screen.findByText("p1-0@example.org");
  expect(emailCampaignsApi.recipients).toHaveBeenLastCalledWith("e1", { page: 1, limit: 50 });
  expect(screen.getAllByText("21/12/2026 11:00").length).toBe(50);
  fireEvent.click(screen.getAllByRole("button", { name: "page 3" })[0]);
  await screen.findByText("p3-0@example.org");
  expect(emailCampaignsApi.recipients).toHaveBeenLastCalledWith("e1", { page: 3, limit: 50 });
  fireEvent.change(screen.getByLabelText("recipient status"), { target: { value: "skipped" } });
  await waitFor(() => expect(emailCampaignsApi.recipients).toHaveBeenLastCalledWith("e1", { page: 1, limit: 50, status: "skipped" }));
  fireEvent.change(screen.getByLabelText("search recipients by e-mail"), { target: { value: "p1" } });
  await waitFor(() => expect(emailCampaignsApi.recipients).toHaveBeenLastCalledWith("e1", { page: 1, limit: 50, status: "skipped", q: "p1" }), { timeout: 2000 });
});

test("results: a recipients error has try again", async () => {
  const c = camp({ status: "sent", counts: { recipients: 2, sent: 2, failed: 0, skipped: {} } });
  emailCampaignsApi.results.mockResolvedValue({ status: "sent", recipients: 2, sent: 2, failed: 0, skipped: {}, skippedTotal: 0, queued: 0, done: 100, daysLeft: 0 });
  emailCampaignsApi.recipients.mockRejectedValueOnce({ response: { data: { message: "No access." } } }).mockResolvedValue({ items: [], page: 1, limit: 50, total: 0, pages: 1 });
  await openCampaign(c);
  fireEvent.click(screen.getByRole("button", { name: "results" }));
  expect(await screen.findByText(/No access\./)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "try again" }));
  expect(await screen.findByText("no list yet")).toBeInTheDocument();
});

// ── the safety rules (fix/email-campaign-safety), unchanged ──
test("notice lock: without email.notice the important card is locked and can't be picked", async () => {
  await openNew(["email.send"]);
  const radio = screen.getByRole("radio", { name: "important account notice" });
  expect(radio).toBeDisabled();
  expect(screen.getByTestId("kind-important")).toHaveTextContent("locked: super admins (or admins given important notices) only");
  expect(screen.queryByTestId("notice-section")).not.toBeInTheDocument();
});

test("notice lock: an important draft opened without email.notice can't be sent", async () => {
  await openCampaign(camp({ kind: "important", noticeReason: "Privacy policy changes on 1 January" }), ["email.send"]);
  expect(screen.getByTestId("notice-locked")).toBeInTheDocument();
  expect(screen.getByLabelText(/why this notice is needed/)).toBeDisabled();
  toStep(3);
  await waitFor(() => expect(screen.getByTestId("send-blocked")).toHaveTextContent("only a super admin"));
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
});

test("notice section: red-bordered, the rules, the reason needs 15 characters, saved with the campaign", async () => {
  emailCampaignsApi.create.mockResolvedValue(camp({ kind: "important" }));
  emailCampaignsApi.get.mockResolvedValue(camp({ kind: "important" }));
  await openNew(["email.send", "email.notice"]);
  fireEvent.click(screen.getByRole("radio", { name: "important account notice" }));
  const section = screen.getByTestId("notice-section");
  expect(section).toHaveClass("emc-notice");
  expect(within(section).getByTestId("notice-warning")).toHaveTextContent("only for account, security or policy notices, never offers");
  expect(section).toHaveTextContent("before it goes out, you type “send to unsubscribed” to confirm.");
  fireEvent.change(screen.getByLabelText(/why this notice is needed/), { target: { value: "short" } });
  expect(screen.getByText("at least 15 characters")).toBeInTheDocument();
  expect(screen.getByLabelText(/why this notice is needed · 5 \/ at least 15/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/why this notice is needed/), { target: { value: "Privacy policy changes on 1 January" } });
  expect(screen.queryByText("at least 15 characters")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Policy" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(emailCampaignsApi.create).toHaveBeenCalled());
  expect(emailCampaignsApi.create.mock.calls[0][0]).toMatchObject({ kind: "important", noticeReason: "Privacy policy changes on 1 January" });
});

test("reason length: a short saved reason blocks send, in plain words", async () => {
  await openCampaign(camp({ kind: "important", noticeReason: "too short" }), ["email.send", "email.notice"]);
  toStep(3);
  await waitFor(() => expect(screen.getByTestId("send-blocked")).toHaveTextContent("at least 15 characters"));
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
});

test("typed confirm: an important notice goes only after typing 'send to unsubscribed' (now and scheduled)", async () => {
  const c = camp({ kind: "important", noticeReason: "Privacy policy changes on 1 January" });
  emailCampaignsApi.action.mockResolvedValue({ ...c, status: "preparing" });
  await openCampaign(c, ["email.send", "email.notice"]);
  await countSays(/about 7 people/);
  toStep(3);
  fireEvent.click(screen.getByRole("button", { name: "send now" }));
  let dialog = await screen.findByRole("dialog");
  const go = within(dialog).getByRole("button", { name: "send it" });
  expect(go).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: "send to unsubscribe" } });
  expect(go).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: "send to unsubscribed" } });
  fireEvent.click(go);
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "send", { scheduleAt: null, confirm: "send to unsubscribed" }));
  expect(confirmDialog).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(within(screen.getByRole("group", { name: "when" })).getByRole("button", { name: "pick a time" }));
  fireEvent.change(screen.getByLabelText("date (DD/MM/YYYY)"), { target: { value: "02/01/2099" } });
  fireEvent.change(screen.getByLabelText("time (Karachi, 24-hour)"), { target: { value: "10:30" } });
  fireEvent.click(screen.getByRole("button", { name: "schedule" }));
  dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: "send to unsubscribed" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "schedule it" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenLastCalledWith("e1", "send", { scheduleAt: "2099-01-02T10:30", confirm: "send to unsubscribed" }));
});

test("consent tick: pasted non-accounts show in a yellow box; news blocked until ticked and saved", async () => {
  emailCampaignsApi.count.mockResolvedValue({ ...COUNT, mode: "emails", total: 3, withEmail: 3, sendable: 3, unsubscribed: 0, nonAccounts: 2 });
  const c = camp({ audience: { mode: "emails", filters: {}, userIds: [], emails: ["a@x.com", "b@x.com", "c@x.com"] } });
  await openCampaign(c, ["email.send"]);
  const box = await screen.findByTestId("non-accounts", {}, { timeout: 2000 });
  expect(box).toHaveClass("k-note", "warn");
  expect(box).toHaveTextContent("2 of these addresses aren't tdc accounts.");
  expect(box).toHaveTextContent("tick the box, or remove those addresses, before you send.");
  toStep(3);
  expect(screen.getByTestId("send-blocked")).toHaveTextContent('tick "these people agreed to get e-mails from tdc"');
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
  toStep(1);
  emailCampaignsApi.update.mockResolvedValue({ ...c, consentConfirmed: true });
  fireEvent.click(within(screen.getByTestId("non-accounts")).getByLabelText("these people agreed to get e-mails from tdc"));
  expect(screen.queryByText("tick the box, or remove those addresses, before you send.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "save changes" }));
  await waitFor(() => expect(emailCampaignsApi.update).toHaveBeenCalledWith("e1", expect.objectContaining({ consentConfirmed: true })));
});

test("consent tick: an important notice to non-accounts needs no tick", async () => {
  emailCampaignsApi.count.mockResolvedValue({ ...COUNT, mode: "emails", total: 3, withEmail: 3, sendable: 3, unsubscribed: 0, nonAccounts: 2 });
  await openCampaign(camp({ kind: "important", noticeReason: "Privacy policy changes on 1 January", audience: { mode: "emails", filters: {}, userIds: [], emails: ["a@x.com", "b@x.com", "c@x.com"] } }), ["email.send", "email.notice"]);
  const box = await screen.findByTestId("non-accounts", {}, { timeout: 2000 });
  expect(within(box).queryByLabelText("these people agreed to get e-mails from tdc")).not.toBeInTheDocument();
  toStep(3);
  expect(screen.queryByTestId("send-blocked")).not.toBeInTheDocument();
});

test("tablet (≤1100px): the date goes under the name, the audience column is left out, the menu stays", async () => {
  const before = window.matchMedia;
  window.matchMedia = (q) => ({ matches: /max-width: 1100px/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
  try {
    emailCampaignsApi.list.mockResolvedValue({ items: [camp({ status: "sent", counts: { recipients: 118, sent: 117, failed: 1 }, startedAt: "2026-12-18T05:00:00Z" })] });
    render(<EmailCampaigns />);
    await screen.findByText("Lahore launch");
    expect(screen.queryByRole("columnheader", { name: "date" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "audience" })).not.toBeInTheDocument();
    expect(screen.getByText("18/12/2026 10:00")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "actions for Lahore launch" })).toBeInTheDocument();
  } finally { window.matchMedia = before; }
});
