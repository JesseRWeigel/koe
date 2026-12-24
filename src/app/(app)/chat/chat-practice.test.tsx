import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import { SidebarProvider } from "@/components/ui/sidebar";
import { resetStore } from "@/lib/vocabulary/store";
import ChatPage from "./page";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
const key = "koe-vocabulary";
const originalScrollIntoView = Element.prototype.scrollIntoView;
const fixture = (id: string, word: string, languageCode: string) => ({
  id, word, languageCode, reading: null, meaning: "test", partOfSpeech: "noun",
  contextSentences: [], tags: [], createdAt: "2026-01-01T00:00:00Z",
});
const japanese = fixture("jp", "公園", "ja");
const spanish = fixture("es", "parque", "es");
const portuguese = fixture("pt", "parque", "pt-BR");
function setWords(items: unknown[]) {
  localStorage.setItem(key, JSON.stringify(items));
}
function updateFromAnotherTab(items: unknown[]) {
  act(() => {
    setWords(items);
    window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage }));
  });
}
function openPractice(id: string) {
  history.replaceState(null, "", `/chat#practice=${id}`);
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  render(<LanguageProvider><SidebarProvider><ChatPage /></SidebarProvider></LanguageProvider>);
  return fetchMock;
}
beforeEach(() => {
  localStorage.clear();
  resetStore();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  localStorage.clear();
  resetStore();
  Element.prototype.scrollIntoView = originalScrollIntoView;
  vi.unstubAllGlobals();
});
it("opens a practice reference newly saved after the chat module's initial vocabulary snapshot", () => {
  setWords([japanese, spanish, portuguese]);
  const fetchMock = openPractice("jp");
  expect(screen.getByRole("button", { name: "Use 公園 in a practice prompt" })).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});
it("updates a live practice reference after another tab edits or deletes its Japanese word", () => {
  setWords([japanese, spanish, portuguese]);
  resetStore();
  const fetchMock = openPractice("jp");
  expect(screen.getByRole("button", { name: "Use 公園 in a practice prompt" })).toBeInTheDocument();
  updateFromAnotherTab([{ ...japanese, word: "図書館" }, spanish, portuguese]);
  expect(screen.queryByRole("button", { name: "Use 公園 in a practice prompt" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Use 図書館 in a practice prompt" })).toBeInTheDocument();
  updateFromAnotherTab([spanish, portuguese]);
  expect(screen.queryByRole("button", { name: /in a practice prompt/ })).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([spanish, portuguese]);
});
it.each(["es", "pt"])("does not offer a Japanese practice reference for %s", (id) => {
  setWords([japanese, spanish, portuguese]);
  resetStore();
  const fetchMock = openPractice(id);
  expect(screen.queryByRole("button", { name: /in a practice prompt/ })).not.toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});
