import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import { loadSrsState, SRS_STORAGE_KEY } from "@/lib/srs/srs-storage";
import { resetStore, saveReaderWord, getWords } from "@/lib/vocabulary/store";
import ReviewPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  resetStore();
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

  fireEvent.click(screen.getByRole("button", { name: "Reveal answer for 朝" }));
  fireEvent.keyDown(document.body, { key: "3" });
  expect(Object.keys(loadSrsState())).toEqual([park, morning]);
});

it("persists a Japanese review rating exactly once under Strict Mode", () => {
  const [park] = startJapaneseReview(true);
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  fireEvent.keyDown(document.body, { key: "3" });
  expect(setItem.mock.calls.filter(([key]) => key === SRS_STORAGE_KEY)).toHaveLength(1);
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

  fireEvent.keyDown(document.body, { key: "3" });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(Object.keys(loadSrsState())).toEqual([park]);
  expect(loadSrsState()[park].reps).toBe(1);
  expect(loadSrsState()[morning]).toBeUndefined();
  expect(screen.getByRole("button", { name: "Reveal answer for 朝" })).toHaveAttribute("aria-expanded", "false");
  expect(setItem.mock.calls.filter(([key]) => key === SRS_STORAGE_KEY)).toHaveLength(2);
});
