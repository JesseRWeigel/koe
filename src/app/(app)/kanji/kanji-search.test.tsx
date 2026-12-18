import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import KanjiPage from "./page";

vi.mock("@/components/ui/sidebar", () => ({
  SidebarTrigger: () => <button>Toggle Sidebar</button>,
}));

afterEach(cleanup);

it.each([
  ["\u{F902}", "1 result", ["車"]],
  ["電\u{E0100}車", "2 results", ["車", "電"]],
  ["電車", "2 results", ["車", "電"]],
] as const)("finds copied kanji for %s without rewriting the input", (query, count, characters) => {
  render(<KanjiPage />);
  const search = screen.getByRole("textbox", { name: "Search kanji" });
  fireEvent.change(search, { target: { value: query } });

  expect(search).toHaveValue(query);
  expect(screen.getByRole("status")).toHaveTextContent(count);
  for (const character of characters) {
    expect(screen.getByText(character, { exact: true })).toBeVisible();
  }
  const car = screen.getByText("車", { exact: true }).closest("button")!;
  fireEvent.click(car);
  expect(within(screen.getByRole("dialog")).getByText("car, vehicle", { exact: true })).toBeVisible();
});

it("still requires an exact written example after stripping an ideographic variation selector", () => {
  render(<KanjiPage />);
  const search = screen.getByRole("textbox", { name: "Search kanji" });
  fireEvent.change(search, { target: { value: "電\u{E0100}車駅" } });
  expect(screen.getByRole("status")).toHaveTextContent("0 results");
});


it("makes the kanji detail scroll region keyboard reachable", () => {
  render(<KanjiPage />);
  fireEvent.change(screen.getByRole("textbox", { name: "Search kanji" }), {
    target: { value: "電" },
  });
  fireEvent.click(screen.getByText("電", { exact: true }).closest("button")!);

  const dialog = screen.getByRole("dialog", { name: "Kanji Detail" });
  const details = within(dialog).getByRole("region", { name: "Kanji information" });
  expect(details).toHaveAttribute("tabindex", "0");
  expect(within(details).getByText("Example words")).toBeVisible();
  expect(within(dialog).getByRole("button", { name: "Close" })).toBeVisible();
});
