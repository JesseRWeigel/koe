import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import ShadowingPage from "./page";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

it("lets Japanese learners go back to the previous sentence without cycling the set", () => {
  localStorage.setItem("koe-language", "ja");
  render(<LanguageProvider><ShadowingPage /></LanguageProvider>);

  const previous = screen.getByRole("button", { name: "Previous Sentence" });
  const next = screen.getByRole("button", { name: "Next Sentence" });
  expect(previous).toBeDisabled();
  expect(screen.getByText("1 / 8")).toBeInTheDocument();
  fireEvent.click(next);
  expect(screen.getByText("2 / 8")).toBeInTheDocument();
  expect(screen.getByText("Thank you very much")).toBeInTheDocument();
  fireEvent.click(previous);
  expect(screen.getByText("1 / 8")).toBeInTheDocument();
  expect(screen.getByText("Good morning")).toBeInTheDocument();
  expect(previous).toBeDisabled();
});

it.each([["es", "Buenos días"], ["pt-BR", "Bom dia"]])(
  "leaves the %s forward navigation unchanged",
  (language, firstSentence) => {
    localStorage.setItem("koe-language", language);
    render(<LanguageProvider><ShadowingPage /></LanguageProvider>);
    expect(screen.queryByRole("button", { name: "Previous Sentence" })).toBeNull();
    const next = screen.getByRole("button", { name: "Next Sentence" });
    for (let i = 0; i < 8; i++) fireEvent.click(next);
    expect(screen.getByText("1 / 8")).toBeInTheDocument();
    expect(screen.getByText(firstSentence)).toBeInTheDocument();
  },
);

it("marks the Japanese sentence and reading for assistive pronunciation without changing the English gloss", () => {
  localStorage.setItem("koe-language", "ja");
  render(<LanguageProvider><ShadowingPage /></LanguageProvider>);

  const next = screen.getByRole("button", { name: "Next Sentence" });
  for (let i = 0; i < 5; i++) fireEvent.click(next);

  expect(screen.getByText("今日はいい天気ですね")).toHaveAttribute("lang", "ja");
  expect(screen.getByText("きょうはいいてんきですね")).toHaveAttribute("lang", "ja");
  expect(screen.getByText("It's nice weather today, isn't it?").closest("[lang]")).toBeNull();
});


it("labels the language controls and exposes the current selection", () => {
  localStorage.setItem("koe-language", "ja");
  render(<LanguageProvider><ShadowingPage /></LanguageProvider>);

  const group = within(screen.getByRole("group", { name: "Shadowing language" }));
  const japanese = group.getByRole("button", { name: "Japanese", pressed: true });
  const spanish = group.getByRole("button", { name: "Spanish", pressed: false });
  expect(group.getByRole("button", { name: "Portuguese", pressed: false })).toBeInTheDocument();
  expect(group.getByRole("button", { name: "French", pressed: false })).toBeInTheDocument();

  fireEvent.click(spanish);
  expect(spanish).toHaveAttribute("aria-pressed", "true");
  expect(japanese).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("Buenos días")).toBeInTheDocument();
});
