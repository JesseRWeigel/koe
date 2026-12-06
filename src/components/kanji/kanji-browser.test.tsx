import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { KanjiBrowser } from "./kanji-browser";

afterEach(cleanup);
it("returns to the selected JLPT level after clearing a search", () => {
  render(<KanjiBrowser />);
  fireEvent.click(screen.getByRole("tab", { name: "N4" }));
  expect(screen.getByRole("tab", { name: "N4", selected: true })).toBeTruthy();

  const search = screen.getByRole("textbox", { name: "Search kanji" });
  fireEvent.change(search, { target: { value: "水" } });
  expect(screen.getByRole("heading", { name: /^[1-9]\d* results?$/ })).toBeTruthy();

  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getByRole("tab", { name: "N4", selected: true })).toBeTruthy();

  fireEvent.change(search, { target: { value: "　" } });
  expect(screen.getByRole("tab", { name: "N4", selected: true })).toBeTruthy();

  fireEvent.change(search, { target: { value: "" } });
  expect(screen.getByRole("tab", { name: "N4", selected: true })).toBeTruthy();
});

it("marks Japanese text for speech and makes a missing reading explicit", () => {
  render(<KanjiBrowser />);
  fireEvent.change(screen.getByRole("textbox", { name: "Search kanji" }), {
    target: { value: "百" },
  });

  const card = screen.getByText("百", { exact: true }).closest("button")!;
  expect(card.textContent).not.toContain("/");
  expect(within(card).getByText("百")).toHaveAttribute("lang", "ja");
  expect(within(card).getByText("ヒャク")).toHaveAttribute("lang", "ja");

  fireEvent.click(card);
  const detail = screen.getByRole("dialog");
  const inDetail = within(detail);
  expect(inDetail.getByText("ヒャク, ビャク")).toHaveAttribute("lang", "ja");
  expect(inDetail.getByText("Not listed")).not.toHaveAttribute("lang");
  expect(inDetail.getByText("三百")).toHaveAttribute("lang", "ja");
  expect(inDetail.getByText("(さんびゃく)")).toHaveAttribute("lang", "ja");
  expect(inDetail.getByText(/three hundred/i)).not.toHaveAttribute("lang");
});

it("returns focus to the kanji card that opened details from search", async () => {
  render(<KanjiBrowser />);
  const search = screen.getByRole("textbox", { name: "Search kanji" });
  fireEvent.change(search, { target: { value: "電車" } });
  const card = screen.getByText("電", { exact: true }).closest("button")!;
  // Some pointer environments do not focus a button when they activate it.
  search.focus();
  fireEvent.click(card);
  const dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(card).toHaveFocus());
});

it("announces a kanji search miss and returns to the same JLPT level when cleared", () => {
  render(<KanjiBrowser />);
  fireEvent.click(screen.getByRole("tab", { name: "N4" }));

  const search = screen.getByRole("textbox", { name: "Search kanji" });
  const status = screen.getByRole("status");
  expect(status).toBeEmptyDOMElement();

  fireEvent.change(search, { target: { value: "電車" } });
  expect(screen.getByRole("status")).toBe(status);
  expect(status).toHaveTextContent("2 results");

  fireEvent.change(search, { target: { value: "zzzxxyy" } });
  expect(status).toHaveTextContent("0 results");
  expect(screen.getByText(/try a different kanji/i)).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(search).toHaveValue("");
  expect(search).toHaveFocus();
  expect(status).toBeEmptyDOMElement();
  expect(screen.getByRole("tab", { name: "N4", selected: true })).toBeTruthy();
});

it.each(["  WeDNeSdAy  ", "ＷｅＤＮｅＳｄＡｙ"])(
  "finds the kanji for an example's English meaning: %s",
  (value) => {
    render(<KanjiBrowser />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search kanji" }), {
      target: { value },
    });

    expect(screen.getByRole("status")).toHaveTextContent("1 result");
    const card = screen.getByText("水", { exact: true }).closest("button")!;
    fireEvent.click(card);
    expect(within(screen.getByRole("dialog")).getByText(/Wednesday/)).toBeVisible();
  },
);

it.each(["でんし", "ﾃﾞﾝｼ"])(
  "finds kanji by the start of an example reading: %s",
  (value) => {
    render(<KanjiBrowser />);
    fireEvent.change(screen.getByRole("textbox", { name: "Search kanji" }), {
      target: { value },
    });

    expect(screen.getByRole("status")).toHaveTextContent("2 results");
    expect(screen.getByText("車", { exact: true })).toBeVisible();
    expect(screen.getByText("電", { exact: true })).toBeVisible();
  },
);
