// feat/email-campaigns: the admin e-mail campaigns page (list with today's e-mail status, editor with filters / picked
// people / pasted e-mails, the live count, the server's preview in a sandboxed frame, test to me, send now / schedule
// in Karachi time, pause / resume / cancel, results). The server checks everything again.
import React from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import EmailCampaigns, { parseEmails, looksLikeEmail } from "./EmailCampaigns";
import { emailCampaignsApi } from "../services/api";
import { toast, confirmDialog } from "../portal/kit";
import { AdminAccessContext } from "../portal/adminAccess";

jest.mock("../services/api", () => ({
  __esModule: true,
  emailCampaignsApi: {
    status: jest.fn(), list: jest.fn(), count: jest.fn(), people: jest.fn(), groups: jest.fn(), preview: jest.fn(), create: jest.fn(),
    get: jest.fn(), update: jest.fn(), remove: jest.fn(), test: jest.fn(), action: jest.fn(), results: jest.fn(),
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
  counts: { recipients: 0, sent: 0, failed: 0, skipped: {} }, scheduleAt: null, scheduleAtKarachi: null, waitLabel: "", ...over,
});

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
const openNew = async () => {
  render(<EmailCampaigns />);
  fireEvent.click(await screen.findByRole("button", { name: "new campaign" }));
};
const openCampaign = async (c) => {
  emailCampaignsApi.list.mockResolvedValue({ items: [c] });
  emailCampaignsApi.get.mockResolvedValue(c);
  render(<EmailCampaigns />);
  fireEvent.click(await screen.findByText(c.name));
  await screen.findByRole("heading", { name: c.name });
};

test("pasted addresses: split on lines / commas / semicolons, lower case, once each; a bad one is spotted", () => {
  expect(parseEmails("A@x.com, b@x.com\nb@X.com; <c@y.org>")).toEqual(["a@x.com", "b@x.com", "c@y.org"]);
  expect(looksLikeEmail("a@x.com")).toBe(true);
  expect(looksLikeEmail("nope")).toBe(false);
});

test("the list: today's e-mail status, the campaigns, an empty state", async () => {
  render(<EmailCampaigns />);
  expect(await screen.findByText("no e-mail campaigns yet")).toBeInTheDocument();
  expect(screen.getByText("4 / 50")).toBeInTheDocument();
  expect(screen.getByText("12 / 100")).toBeInTheDocument();
  expect(screen.getByText(/the last 30 are kept for sign-up codes/)).toBeInTheDocument();
});

test("the list warns when no provider is set up and when the job is off", async () => {
  emailCampaignsApi.status.mockResolvedValue({ ...STATUS, provider: "none", jobOn: false });
  emailCampaignsApi.list.mockResolvedValue({ items: [camp({ status: "sent", counts: { recipients: 9, sent: 9, failed: 0 }, kind: "important" })] });
  render(<EmailCampaigns />);
  expect(await screen.findByText(/e-mail isn't set up on the server/)).toBeInTheDocument();
  expect(screen.getByText(/the sending job is off/)).toBeInTheDocument();
  expect(screen.getByText("9 of 9")).toBeInTheDocument();
  expect(screen.getByText("important")).toBeInTheDocument();
});

test("filters: the live count, user types (brands + employers) and a group go to the server", async () => {
  await openNew();
  const box = await screen.findByTestId("live-count");
  await waitFor(() => expect(within(box).getByText(/about 7 e-mails/)).toBeInTheDocument(), { timeout: 2000 });
  expect(within(box).getByText(/2 unsubscribed \(left out\)/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "brands" }));
  fireEvent.click(screen.getByRole("button", { name: "employers" }));
  fireEvent.change(screen.getByLabelText("only a group (voucher groups)"), { target: { value: "g1" } });
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "filters", filters: { userTypes: ["student", "brand", "employee"], includeGroupIds: ["g1"] } }, "news"), { timeout: 2000 });
});

test("pick people: search, add, the chips; the count uses their ids", async () => {
  emailCampaignsApi.people.mockResolvedValue({ items: [{ _id: "u1", label: "Sample Cafe", role: "brand", email: "cafe@x.com" }, { _id: "u2", label: "Sample Labs", role: "employee", email: "" }] });
  await openNew();
  fireEvent.click(screen.getByRole("tab", { name: /pick people/ }));
  fireEvent.change(screen.getByLabelText("find people"), { target: { value: "sample" } });
  const found = await screen.findByRole("list", { name: "people found" }, { timeout: 2000 });
  expect(emailCampaignsApi.people).toHaveBeenCalledWith("sample", "");
  fireEvent.click(within(found).getByRole("button", { name: "add all 2" }));
  const chips = screen.getByTestId("people-picked");
  expect(within(chips).getByText("Sample Cafe")).toBeInTheDocument();
  expect(within(chips).getByText("employer")).toBeInTheDocument();
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "people", userIds: ["u1", "u2"] }, "news"), { timeout: 2000 });
  fireEvent.click(within(chips).getByRole("button", { name: "remove Sample Cafe" }));
  expect(within(chips).queryByText("Sample Cafe")).not.toBeInTheDocument();
});

test("paste e-mails: counted, a bad address is named and not sent to the server", async () => {
  await openNew();
  fireEvent.click(screen.getByRole("tab", { name: /paste e-mails/ }));
  fireEvent.change(screen.getByLabelText("e-mail addresses"), { target: { value: "a@x.com\nB@x.com, a@x.com" } });
  await waitFor(() => expect(emailCampaignsApi.count).toHaveBeenLastCalledWith({ mode: "emails", emails: ["a@x.com", "b@x.com"] }, "news"), { timeout: 2000 });
  emailCampaignsApi.count.mockClear();
  fireEvent.change(screen.getByLabelText("e-mail addresses"), { target: { value: "a@x.com, oops" } });
  expect((await screen.findAllByText(/oops/)).length).toBeGreaterThan(0);
  await new Promise((r) => setTimeout(r, 700));
  expect(emailCampaignsApi.count).not.toHaveBeenCalled();
});

test("the preview is the server's rendering in a sandboxed frame; placeholders insert where the cursor was", async () => {
  await openNew();
  const frame = await screen.findByTestId("preview-frame", {}, { timeout: 2000 });
  expect(frame).toHaveAttribute("sandbox", "");
  expect(frame.getAttribute("srcdoc")).toContain("hello Ayesha");
  expect(within(screen.getByTestId("preview-inbox")).getByText("Ayesha, hello")).toBeInTheDocument();
  fireEvent.focus(screen.getByLabelText(/^subject/));
  fireEvent.click(screen.getByRole("button", { name: "{first_name}" }));
  expect(screen.getByLabelText(/^subject/)).toHaveValue("{first_name}");
  await waitFor(() => expect(emailCampaignsApi.preview).toHaveBeenLastCalledWith(expect.objectContaining({ subject: "{first_name}", kind: "news" })), { timeout: 2000 });
});

test("save a draft: the fields go to the server as typed", async () => {
  emailCampaignsApi.create.mockResolvedValue(camp());
  emailCampaignsApi.get.mockResolvedValue(camp());
  await openNew();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Lahore launch" } });
  fireEvent.change(screen.getByLabelText("kind"), { target: { value: "important" } });
  fireEvent.change(screen.getByLabelText(/^heading/), { target: { value: "Big news" } });
  fireEvent.change(screen.getByLabelText("button text (optional)"), { target: { value: "open" } });
  fireEvent.change(screen.getByLabelText("button link"), { target: { value: "https://gettdc.pk" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(emailCampaignsApi.create).toHaveBeenCalled());
  expect(emailCampaignsApi.create.mock.calls[0][0]).toMatchObject({ name: "Lahore launch", kind: "important", heading: "Big news", button: { label: "open", url: "https://gettdc.pk" }, audience: { mode: "filters", filters: {} } });
  expect(toast).toHaveBeenCalledWith("saved");
});

test("a draft: test to me, send now asks first, schedule in Karachi time", async () => {
  emailCampaignsApi.test.mockResolvedValue({ sent: true, to: "me@x.com" });
  emailCampaignsApi.action.mockResolvedValue(camp({ status: "preparing" }));
  await openCampaign(camp());
  await waitFor(() => expect(within(screen.getByTestId("live-count")).getByText(/about 7 e-mails/)).toBeInTheDocument(), { timeout: 2000 });
  fireEvent.click(screen.getByRole("button", { name: "send test to me" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("test sent to me@x.com", "ok"));
  fireEvent.click(screen.getByRole("button", { name: "send now" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "send", { scheduleAt: null }));
  expect(confirmDialog.mock.calls[0][1].title).toBe("send this e-mail now?");
  fireEvent.change(screen.getByLabelText("or schedule (Karachi time)"), { target: { value: "2099-01-02T10:30" } });
  fireEvent.click(screen.getByRole("button", { name: "schedule" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "send", { scheduleAt: "2099-01-02T10:30" }));
});

test("send now waits until changes are saved", async () => {
  await openCampaign(camp());
  fireEvent.change(screen.getByLabelText(/^heading/), { target: { value: "changed" } });
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
  expect(screen.getByText("save your changes first.")).toBeInTheDocument();
});

test("sending: pause, the wait reason, cancel asks first; results", async () => {
  const c = camp({ status: "sending", startedAt: "2026-12-21T08:00:00Z", counts: { recipients: 120, sent: 50, failed: 1, skipped: { unsubscribed: 3 } }, waitLabel: "today's campaign e-mails are used up: it goes on tomorrow" });
  emailCampaignsApi.action.mockResolvedValue({ ...c, status: "paused" });
  emailCampaignsApi.results.mockResolvedValue({ status: "sending", recipients: 120, sent: 50, failed: 1, skipped: { unsubscribed: 3 }, skippedTotal: 3, queued: 69, done: 43, daysLeft: 2, waitLabel: c.waitLabel, startedAt: c.startedAt, finishedAt: null });
  await openCampaign(c);
  expect(screen.getByText(/goes on tomorrow/)).toBeInTheDocument();
  expect(screen.getByLabelText(/^heading/)).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "pause" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "pause", {}));
  fireEvent.click(screen.getByRole("button", { name: "cancel campaign" }));
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "cancel", {}));
  expect(confirmDialog).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ title: "cancel this campaign?" }));
  fireEvent.click(screen.getByRole("button", { name: "results" }));
  const nums = await screen.findByTestId("results-numbers");
  expect(within(nums).getByText("43%")).toBeInTheDocument();
  expect(within(nums).getByText("69")).toBeInTheDocument();
  expect(screen.getByText("skipped: unsubscribed")).toBeInTheDocument();
});

test("a server refusal is shown in its own words", async () => {
  emailCampaignsApi.create.mockRejectedValue({ response: { data: { message: "The button link must be a full https:// address." } } });
  await openNew();
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "x" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith("The button link must be a full https:// address.", "bad"));
});

// ── fix/email-campaign-safety ──
const access = (permissions) => ({ loaded: true, level: "member", permissions, can: (p) => permissions.includes(p) });
const openAs = async (permissions, c) => {
  emailCampaignsApi.list.mockResolvedValue({ items: c ? [c] : [] });
  if (c) emailCampaignsApi.get.mockResolvedValue(c);
  render(<AdminAccessContext.Provider value={access(permissions)}><EmailCampaigns /></AdminAccessContext.Provider>);
  if (c) { fireEvent.click(await screen.findByText(c.name)); await screen.findByRole("heading", { name: c.name }); }
  else fireEvent.click(await screen.findByRole("button", { name: "new campaign" }));
};

test("important notice: not offered without email.notice", async () => {
  await openAs(["email.send"]);
  const opt = within(screen.getByLabelText("kind")).getByRole("option", { name: /important account notice \(super admins\)/ });
  expect(opt).toBeDisabled();
});

test("important notice: the red note, the reason (at least 15), saved with the campaign", async () => {
  emailCampaignsApi.create.mockResolvedValue(camp({ kind: "important" }));
  emailCampaignsApi.get.mockResolvedValue(camp({ kind: "important" }));
  await openAs(["email.send", "email.notice"]);
  fireEvent.change(screen.getByLabelText("kind"), { target: { value: "important" } });
  expect(screen.getByTestId("notice-warning")).toHaveTextContent("only for account, security or policy notices, never offers");
  fireEvent.change(screen.getByLabelText(/why this notice is needed/), { target: { value: "short" } });
  expect(screen.getByText("at least 15 characters")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/why this notice is needed/), { target: { value: "Privacy policy changes on 1 January" } });
  fireEvent.change(screen.getByLabelText("campaign name"), { target: { value: "Policy" } });
  fireEvent.click(screen.getByRole("button", { name: "save draft" }));
  await waitFor(() => expect(emailCampaignsApi.create).toHaveBeenCalled());
  expect(emailCampaignsApi.create.mock.calls[0][0]).toMatchObject({ kind: "important", noticeReason: "Privacy policy changes on 1 January" });
});

test("important notice: send needs the typed confirm, which goes to the server", async () => {
  const c = camp({ kind: "important", noticeReason: "Privacy policy changes on 1 January" });
  emailCampaignsApi.action.mockResolvedValue({ ...c, status: "preparing" });
  await openAs(["email.send", "email.notice"], c);
  await waitFor(() => expect(within(screen.getByTestId("live-count")).getByText(/about 7 e-mails/)).toBeInTheDocument(), { timeout: 2000 });
  fireEvent.click(screen.getByRole("button", { name: "send now" }));
  const dialog = await screen.findByRole("dialog");
  const go = within(dialog).getByRole("button", { name: "send it" });
  expect(go).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText(/to confirm/), { target: { value: "send to unsubscribed" } });
  fireEvent.click(go);
  await waitFor(() => expect(emailCampaignsApi.action).toHaveBeenCalledWith("e1", "send", { scheduleAt: null, confirm: "send to unsubscribed" }));
  expect(confirmDialog).not.toHaveBeenCalled();
});

test("important notice: a short saved reason blocks send, in plain words", async () => {
  await openAs(["email.send", "email.notice"], camp({ kind: "important", noticeReason: "too short" }));
  await waitFor(() => expect(screen.getByTestId("send-blocked")).toHaveTextContent("at least 15 characters"));
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
});

test("pasted e-mails that aren't accounts: the count, the consent tick; news blocked until ticked", async () => {
  emailCampaignsApi.count.mockResolvedValue({ ...COUNT, mode: "emails", total: 3, withEmail: 3, sendable: 3, unsubscribed: 0, nonAccounts: 2 });
  const c = camp({ audience: { mode: "emails", filters: {}, userIds: [], emails: ["a@x.com", "b@x.com", "c@x.com"] } });
  await openAs(["email.send"], c);
  const box = await screen.findByTestId("non-accounts", {}, { timeout: 2000 });
  expect(box).toHaveTextContent("2 of these addresses aren't tdc accounts.");
  expect(screen.getByTestId("send-blocked")).toHaveTextContent('tick "these people agreed to get e-mails from tdc"');
  expect(screen.getByRole("button", { name: "send now" })).toBeDisabled();
  emailCampaignsApi.update.mockResolvedValue({ ...c, consentConfirmed: true });
  fireEvent.click(within(box).getByLabelText("these people agreed to get e-mails from tdc"));
  fireEvent.click(screen.getByRole("button", { name: "save changes" }));
  await waitFor(() => expect(emailCampaignsApi.update).toHaveBeenCalledWith("e1", expect.objectContaining({ consentConfirmed: true })));
});
