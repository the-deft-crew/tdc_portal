// feat/coach-guide: Admin > resume coach (analytics.view): the counts from the server (chats, score before → after,
// median questions, most-skipped, asked topics, AI health per day), filters by date / university / role go to the server,
// a failed load says so with "try again"; counts only (no student fields are shown); axe-core (WCAG 2 A / AA).
import React from "react";
import { render, screen, fireEvent, within, waitFor } from "@testing-library/react";
import axe from "axe-core";
import AdminCoachAnalytics from "./AdminCoachAnalytics";
import { analyticsApi } from "../services/analyticsApi";

jest.mock("../services/analyticsApi", () => { const api = { coachAnalytics: jest.fn() }; return { __esModule: true, analyticsApi: api, default: api }; });

const REPLY = {
  range: { from: "2026-11-22", to: "2026-12-21" },
  filters: { university: "", role: "" },
  chats: { started: 40, finished: 30 },
  score: { before: 22.5, after: 61 },
  medianQuestions: 7,
  mostSkipped: [{ key: "projects:unclear", n: 6 }, { key: "summary", n: 4 }],
  askedTopics: [{ key: "cgpa", n: 9 }, { key: "projects", n: 5 }],
  perDay: [{ day: "2026-12-20", aiFailures: 3, fallbacks: 2, capHits: 1, busy: 1, alerts: 0 }, { day: "2026-12-21", aiFailures: 25, fallbacks: 4, capHits: 0, busy: 9, alerts: 1 }],
  errorTypes: [{ key: "APIError_503", n: 28 }],
  universities: ["FAST Karachi", "IoBM"],
  roles: ["data", "smm"],
};

beforeEach(() => jest.clearAllMocks());

test("the counts: chats, score before → after, median questions, skips, topics, AI health per day", async () => {
  analyticsApi.coachAnalytics.mockResolvedValue(REPLY);
  const { container } = render(<AdminCoachAnalytics />);
  expect(await screen.findByText("22.5 → 61")).toBeInTheDocument();
  expect(screen.getByText("40")).toBeInTheDocument();
  expect(screen.getByText("75% finished")).toBeInTheDocument();
  expect(screen.getByText("7")).toBeInTheDocument();
  expect(screen.getByText("projects (unclear answers)")).toBeInTheDocument();
  expect(within(screen.getByText("cgpa").closest("tr")).getByText("9")).toBeInTheDocument();
  const day = screen.getByText("2026-12-21").closest("tr");
  expect(within(day).getAllByRole("cell").map((c) => c.textContent)).toEqual(["2026-12-21", "25", "4", "0", "9", "1"]);
  expect(screen.getByText(/APIError_503 \(28\)/)).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "social media / marketing" })).toBeInTheDocument();
  expect(analyticsApi.coachAnalytics).toHaveBeenCalledWith({});
  const r = await axe.run(container, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] }, rules: { "color-contrast": { enabled: false } } });
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test("filters (dates, university, role) are sent to the server", async () => {
  analyticsApi.coachAnalytics.mockResolvedValue(REPLY);
  render(<AdminCoachAnalytics />);
  await screen.findByText("22.5 → 61");
  fireEvent.change(screen.getByLabelText("university"), { target: { value: "IoBM" } });
  await waitFor(() => expect(analyticsApi.coachAnalytics).toHaveBeenLastCalledWith({ university: "IoBM" }));
  await screen.findByText("22.5 → 61");
  fireEvent.change(screen.getByLabelText("target role"), { target: { value: "data" } });
  await waitFor(() => expect(analyticsApi.coachAnalytics).toHaveBeenLastCalledWith({ university: "IoBM", role: "data" }));
  await screen.findByText("22.5 → 61");
  fireEvent.change(screen.getByLabelText("from"), { target: { value: "2026-12-01" } });
  fireEvent.change(screen.getByLabelText("to"), { target: { value: "2026-12-10" } });
  await waitFor(() => expect(analyticsApi.coachAnalytics).toHaveBeenLastCalledWith({ university: "IoBM", role: "data", from: "2026-12-01", to: "2026-12-10" }));
});

test("a failed load says so, and try again loads it", async () => {
  analyticsApi.coachAnalytics.mockRejectedValueOnce(new Error("Not allowed for your account")).mockResolvedValueOnce(REPLY);
  render(<AdminCoachAnalytics />);
  expect(await screen.findByText("couldn't load")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "try again" }));
  expect(await screen.findByText("22.5 → 61")).toBeInTheDocument();
});

test("nothing yet: plain empty states, no made-up numbers", async () => {
  analyticsApi.coachAnalytics.mockResolvedValue({ ...REPLY, chats: { started: 0, finished: 0 }, score: { before: null, after: null }, medianQuestions: null, mostSkipped: [], askedTopics: [], perDay: [], errorTypes: [] });
  render(<AdminCoachAnalytics />);
  expect(await screen.findByText("no skips yet")).toBeInTheDocument();
  expect(screen.getByText("no questions yet")).toBeInTheDocument();
  expect(screen.getByText("no AI failures, fallbacks or cap hits")).toBeInTheDocument();
  expect(screen.getAllByText("–").length).toBeGreaterThanOrEqual(2);
});
