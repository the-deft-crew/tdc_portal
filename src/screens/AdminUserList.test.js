// feat/admin-paging: the students list asks the server for one page (50) with its filters; Pager, stats and the
// dropdowns come from the server; a failed load shows "try again"; "select all filtered" asks for every id.
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import AdminUserList from "./AdminUserList";

jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));
jest.mock("../portal/adminAccess", () => ({ useAdminCan: () => () => true }));
jest.mock("../services/trialApi", () => ({ __esModule: true, default: { companyStatus: jest.fn(() => Promise.resolve(null)) } }));
jest.mock("../services/brandLogoReport", () => ({ downloadBrandLogoReport: jest.fn() }));
jest.mock("qrcode", () => ({ toDataURL: jest.fn() }));

const st = (i) => ({ _id: `6aeb${String(i).padStart(20, "0")}`, name: `Student ${i}`, email: `s${i}@example.com`, role: "student", status: i % 2 ? "Verified" : "Pending", referralCount: 0, referralCode: `R${i}` });
const page = (n, extra = {}) => ({
  items: Array.from({ length: n === 3 ? 37 : 50 }, (_, i) => st((n - 1) * 50 + i)), total: 137, page: n, pageSize: 50, pages: 3,
  stats: { total: 140, verified: 70, pending: 70, vip: 2, totalReferrals: 9, topReferrers: 1, withLogo: 0 },
  facets: { universities: [{ value: "u1", label: "SZABIST", count: 80 }], cities: [{ value: "city:karachi", label: "Karachi", count: 90 }] },
  ...extra,
});
let calls;
const answer = (url) => {
  if (url.includes("/ids?")) return { ok: true, status: 200, json: async () => ({ ids: Array.from({ length: 137 }, (_, i) => ({ _id: st(i)._id, name: st(i).name, status: st(i).status })), total: 137, capped: false }) };
  const n = Number(new URL(url).searchParams.get("page"));
  return { ok: true, status: 200, json: async () => page(n || 1) };
};
beforeEach(() => {
  calls = [];
  global.fetch = jest.fn((url) => { calls.push(String(url)); return Promise.resolve(answer(String(url))); });
});

const mount = () => render(<AdminUserList role="student" />);

test("one page of 50 from the server, the shared Pager, stats and dropdowns from the server", async () => {
  mount();
  expect(await screen.findByText("Student 0")).toBeInTheDocument();
  const first = calls.find((c) => c.includes("/api/admin/users/student?"));
  expect(first).toMatch(/page=1&pageSize=50/);
  expect(first).toMatch(/sort=name&dir=asc/);
  expect(screen.getAllByText("showing 1–50 of 137").length).toBeGreaterThan(0);
  expect(screen.getByText("137 of 140 accounts")).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "SZABIST (80)" })).toBeInTheDocument();
  expect(screen.getByRole("option", { name: "Karachi (90)" })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: "next page" })[0]);
  expect(await screen.findByText("Student 50")).toBeInTheDocument();
  expect(calls.some((c) => /page=2&pageSize=50/.test(c))).toBe(true);
});

test("filters and search go to the server and start again at page 1", async () => {
  mount();
  await screen.findByText("Student 0");
  fireEvent.change(screen.getByLabelText("University"), { target: { value: "u1" } });
  await waitFor(() => expect(calls.some((c) => /university=u1/.test(c) && /page=1&/.test(c))).toBe(true));
  fireEvent.change(screen.getByLabelText("search users"), { target: { value: "sana" } });
  await waitFor(() => expect(calls.some((c) => /q=sana/.test(c))).toBe(true), { timeout: 2000 });
});

test("select all filtered takes every matching account from the server, not just the page", async () => {
  mount();
  await screen.findByText("Student 0");
  fireEvent.click(screen.getByRole("button", { name: "Select all filtered (137)" }));
  expect(await screen.findByText("137 selected")).toBeInTheDocument();
  expect(calls.some((c) => c.includes("/api/admin/users/student/ids?"))).toBe(true);
  expect(screen.getByRole("button", { name: "Unselect all filtered (137)" })).toBeInTheDocument();
});

test("a failed first load shows the error with try again (not an empty list)", async () => {
  global.fetch = jest.fn(() => Promise.reject(new TypeError("Failed to fetch")));
  mount();
  expect(await screen.findByText("couldn't load the student list")).toBeInTheDocument();
  global.fetch = jest.fn((url) => { calls.push(String(url)); return Promise.resolve(answer(String(url))); });
  fireEvent.click(screen.getByRole("button", { name: "try again" }));
  expect(await screen.findByText("Student 0")).toBeInTheDocument();
});

test("no matches: the empty state with clear filters", async () => {
  global.fetch = jest.fn((url) => Promise.resolve({ ok: true, status: 200, json: async () => page(1, { items: [], total: 0, pages: 1 }) }));
  mount();
  expect(await screen.findByText("no account matches")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "clear filters" })).toBeInTheDocument();
});
