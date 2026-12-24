import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import { loadSrsState, SRS_STORAGE_KEY, updateSrsCardState } from "@/lib/srs/srs-storage";
import { resetStore, saveReaderWord, getWords } from "@/lib/vocabulary/store";
import { getDashboardStats, resetStats, recordReview } from "@/lib/dashboard";
import DashboardPage from "../dashboard/page";
import ReviewPage from "./page";
import { createNewCard } from "@/lib/srs/engine";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  resetStore();
  resetStats();
});

function startJapaneseReview(strict = false) {
  localStorage.setItem("koe-language", "ja");
  saveReaderWord("公園", "park", "猫が公園にいます。", "ja");
  saveReaderWord("朝", "morning", "朝です。", "ja");
  const page = <LanguageProvider><ReviewPage /></LanguageProvider>;
  render(strict ? <StrictMode>{page}</StrictMode> : page);
  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 公園" }));
  return getWords("ja").map(({ id }) => id);
}

it("does not rate the next Japanese card before its answer is revealed", () => {
  const [park, morning] = startJapaneseReview();
  act(() => {
    fireEvent.keyDown(document.body, { key: "3" });
    fireEvent.keyDown(document.body, { key: "3" });
  });
  expect(screen.getByRole("button", { name: "Reveal answer for 朝" })).toHaveAttribute("aria-expanded", "false");
  expect(Object.keys(loadSrsState())).toEqual([park]);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 1, total: 1 });

  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "3" });
  expect(Object.keys(loadSrsState())).toEqual([park, morning]);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 2, total: 2 });
});

it("persists a Japanese review rating exactly once under Strict Mode", () => {
  const [park] = startJapaneseReview(true);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  fireEvent.keyDown(document.body, { key: "3" });
  expect(setItem.mock.calls.filter(([key]) => key === SRS_STORAGE_KEY)).toHaveLength(1);
  expect(setItem.mock.calls.filter(([key]) => key === "koe-review-stats")).toHaveLength(1);
  expect(Object.keys(loadSrsState())).toEqual([park]);
  expect(screen.getByRole("button", { name: "Reveal answer for 朝" })).toBeInTheDocument();
});

it("keeps the revealed Japanese card and allows retry when a review rating cannot be saved", () => {
  const [park, morning] = startJapaneseReview();
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });

  fireEvent.keyDown(document.body, { key: "3" });
  expect(screen.getByRole("alert")).toHaveTextContent(/could not save.*try again/i);
  expect(screen.getByRole("button", { name: "Reveal answer for 公園" })).toHaveAttribute("aria-expanded", "true");
  expect(Object.keys(loadSrsState())).toEqual([]);
  expect(localStorage.getItem("koe-review-stats")).toBeNull();
  expect(localStorage.getItem("koe-streak")).toBeNull();

  fireEvent.keyDown(document.body, { key: "3" });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(Object.keys(loadSrsState())).toEqual([park]);
  expect(loadSrsState()[park].reps).toBe(1);
  expect(loadSrsState()[morning]).toBeUndefined();
  expect(screen.getByRole("button", { name: "Reveal answer for 朝" })).toHaveAttribute("aria-expanded", "false");
  expect(setItem.mock.calls.filter(([key]) => key === SRS_STORAGE_KEY)).toHaveLength(2);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 1, total: 1 });
  expect(getDashboardStats().streakDays).toBe(1);
});

it("shows real Japanese review accuracy and one study day across dashboard reloads", () => {
  startJapaneseReview();
  fireEvent.keyDown(document.body, { key: "3" });
  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "1" });
  expect(screen.getByText("Session Complete")).toBeInTheDocument();
  expect(screen.getByText("50%")).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 1, total: 2 });

  cleanup();
  resetStore();
  resetStats();
  render(<LanguageProvider><DashboardPage /></LanguageProvider>);
  expect(screen.getByText("50%")).toBeInTheDocument();
  expect(screen.getByText("1 day")).toBeInTheDocument();
  expect(getDashboardStats("ja")).toMatchObject({ retention: 50, streakDays: 1 });
  expect(getDashboardStats("es")).toMatchObject({ retention: 50, streakDays: 1 });
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 1, total: 2 });
});

it("advances a saved card even when its independent review stats write fails", () => {
  const [park, morning] = startJapaneseReview();
  const originalSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "koe-review-stats") throw new DOMException("Quota exceeded", "QuotaExceededError");
    originalSetItem.call(this, key, value);
  });
  fireEvent.keyDown(document.body, { key: "3" });
  expect(loadSrsState()[park].reps).toBe(1);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reveal answer for 朝" })).toHaveAttribute("aria-expanded", "false");
  expect(getDashboardStats().retention).toBeNull();
  expect(localStorage.getItem("koe-review-stats")).toBeNull();

  vi.restoreAllMocks();
  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "1" });
  expect(loadSrsState()[morning].reps).toBe(1);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 0, total: 1 });
  resetStats();
  expect(getDashboardStats()).toMatchObject({ retention: 0, streakDays: 1 });
});

it("does not claim a streak day before the independent streak write succeeds", () => {
  startJapaneseReview();
  const originalSetItem = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === "koe-streak") throw new DOMException("Quota exceeded", "QuotaExceededError");
    originalSetItem.call(this, key, value);
  });
  fireEvent.keyDown(document.body, { key: "3" });
  expect(getDashboardStats()).toMatchObject({ retention: 100, streakDays: 0 });
  expect(localStorage.getItem("koe-streak")).toBeNull();
  vi.restoreAllMocks();

  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "3" });
  resetStats();
  expect(getDashboardStats()).toMatchObject({ retention: 100, streakDays: 1 });
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 2, total: 2 });
});

it("preserves all saved Japanese review progress when SRS storage becomes unreadable", () => {
  const [park, morning] = startJapaneseReview();
  fireEvent.keyDown(document.body, { key: "3" });
  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  const original = localStorage.getItem(SRS_STORAGE_KEY);
  const getItem = Storage.prototype.getItem;
  const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (this: Storage, key: string) {
    if (key === SRS_STORAGE_KEY) throw new DOMException("Denied", "SecurityError");
    return getItem.call(this, key);
  });
  fireEvent.keyDown(document.body, { key: "3" });
  spy.mockRestore();
  expect(screen.getByRole("alert")).toHaveTextContent(/could not save.*try again/i);
  expect(localStorage.getItem(SRS_STORAGE_KEY)).toBe(original);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 1, total: 1 });
  fireEvent.keyDown(document.body, { key: "3" });
  expect(screen.getByText("Session Complete")).toBeInTheDocument();
  expect(loadSrsState()[park].reps).toBe(1);
  expect(loadSrsState()[morning].reps).toBe(1);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 2, total: 2 });
});

it("does not overwrite or double-count a Japanese card already rated by another tab", () => {
  const [park, morning] = startJapaneseReview();
  const external = { ...createNewCard(), reps: 1, due: new Date("2099-01-01"), last_review: new Date() };
  updateSrsCardState(park, external);
  recordReview(true);
  const durable = localStorage.getItem(SRS_STORAGE_KEY);
  fireEvent.keyDown(document.body, { key: "1" });
  expect(localStorage.getItem(SRS_STORAGE_KEY)).toBe(durable);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 1, total: 1 });
  expect(screen.getByRole("alert")).toHaveTextContent(/changed.*another tab/i);
  fireEvent.click(screen.getByRole("button", { name: "Refresh review" }));
  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "3" });
  expect(loadSrsState()[park].due.toISOString()).toBe(external.due.toISOString());
  expect(loadSrsState()[morning].reps).toBe(1);
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 2, total: 2 });
});

it("preserves another tab's distinct card while saving this Japanese card", () => {
  const [park, morning] = startJapaneseReview();
  const external = { ...createNewCard(), reps: 1, due: new Date("2099-01-01"), last_review: new Date() };
  updateSrsCardState(morning, external);
  recordReview(true);
  fireEvent.keyDown(document.body, { key: "3" });
  expect(loadSrsState()[park].reps).toBe(1);
  expect(loadSrsState()[morning].due.toISOString()).toBe(external.due.toISOString());
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 2, total: 2 });
  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "1" });
  expect(screen.getByRole("alert")).toHaveTextContent(/changed.*another tab/i);
  expect(loadSrsState()[morning].due.toISOString()).toBe(external.due.toISOString());
  expect(JSON.parse(localStorage.getItem("koe-review-stats")!)).toEqual({ correct: 2, total: 2 });
});
