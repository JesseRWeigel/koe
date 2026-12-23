import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/lib/context/language-context";
import { createNewCard } from "@/lib/srs";
import { updateSrsCardState } from "@/lib/srs/srs-storage";
import { getDashboardStats, resetStats } from "@/lib/dashboard";
import { getWords, resetStore, saveReaderWord } from "@/lib/vocabulary/store";
import DashboardPage from "./page";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetStore();
  resetStats();
});

function seedMixedDeck() {
  saveReaderWord("公園", "park", "公園に行きます。", "ja");
  saveReaderWord("朝", "morning", "朝です。", "ja");
  saveReaderWord("casa", "house", "La casa es grande.", "es");
  const [park] = getWords("ja");
  updateSrsCardState(park.id, { ...createNewCard(), due: new Date("2099-01-01") });
  return getWords("ja")[1];
}

function SwitchLanguage() {
  const { setLanguage } = useLanguage();
  return <button onClick={() => setLanguage("es")}>Switch to Spanish</button>;
}

function reviewLink() {
  return within(screen.getByRole("link", { name: /Review/ }));
}

it("counts only immediately reviewable cards, excluding future scheduled ones", () => {
  seedMixedDeck();
  expect(getDashboardStats("ja")).toMatchObject({ wordsLearned: 2, dueToday: 1 });
  expect(getDashboardStats()).toMatchObject({ wordsLearned: 3, dueToday: 2 });
});

it("tracks the active Japanese deck, its next review, and a language switch", () => {
  const morning = seedMixedDeck();
  render(<LanguageProvider><SwitchLanguage /><DashboardPage /></LanguageProvider>);
  expect(reviewLink().getByText("1 card due")).toBeVisible();
  expect(screen.getByText("Japanese vocabulary")).toBeVisible();

  cleanup();
  updateSrsCardState(morning.id, { ...createNewCard(), due: new Date("2099-01-01") });
  render(<LanguageProvider><SwitchLanguage /><DashboardPage /></LanguageProvider>);
  expect(reviewLink().getByText("No cards due")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Switch to Spanish" }));
  expect(reviewLink().getByText("1 card due")).toBeVisible();
  expect(screen.getByText("Spanish vocabulary")).toBeVisible();
});
