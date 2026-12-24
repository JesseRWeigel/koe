import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ImportDialog } from "./import-dialog";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("imports Japanese vocabulary from an Anki text export without treating headers as cards", async () => {
  const user = userEvent.setup();
  const onImport = vi.fn(() => true);
  const { container } = render(<ImportDialog onImport={onImport} defaultLanguage="ja" />);
  await user.click(screen.getByRole("button", { name: "Import" }));
  const input = document.querySelector<HTMLInputElement>("#import-file") ?? container.querySelector<HTMLInputElement>("#import-file");
  expect(input).not.toBeNull();
  await user.upload(input!, new File(["#separator:tab\n#html:false\n食べる\tたべる\tto eat\n飲む\tのむ\tto drink"], "Japanese.txt", { type: "text/plain" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Import 2 words" })).toBeEnabled());
  expect(screen.getByText("食べる")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Import 2 words" }));
  expect(onImport).toHaveBeenCalledWith([
    expect.objectContaining({ word: "食べる", reading: "たべる", meaning: "to eat", languageCode: "ja" }),
    expect.objectContaining({ word: "飲む", reading: "のむ", meaning: "to drink", languageCode: "ja" }),
  ]);
  expect(screen.getByText("Successfully imported 2 words.")).toBeVisible();
});

class DeferredFileReader {
  static requests: DeferredFileReader[] = [];
  onload: ((event: { target: { result: string } }) => void) | null = null;
  onerror: (() => void) | null = null;
  readAsText() { DeferredFileReader.requests.push(this); }
  complete(text: string) { this.onload?.({ target: { result: text } }); }
  fail() { this.onerror?.(); }
}

async function openDeferredImport() {
  DeferredFileReader.requests = [];
  vi.stubGlobal("FileReader", DeferredFileReader);
  const onImport = vi.fn(() => true);
  const user = userEvent.setup();
  render(<ImportDialog onImport={onImport} defaultLanguage="ja" />);
  await user.click(screen.getByRole("button", { name: "Import" }));
  const choose = (name: string) => {
    const input = document.querySelector<HTMLInputElement>("#import-file")!;
    fireEvent.change(input, { target: { files: [new File([""], name)] } });
  };
  return { onImport, user, choose };
}

it("does not import the previously previewed deck while its replacement is loading", async () => {
  const { choose, user, onImport } = await openDeferredImport();
  choose("old.tsv");
  act(() => DeferredFileReader.requests[0].complete("食べる\tたべる\tto eat"));
  expect(screen.getByRole("button", { name: "Import 1 words" })).toBeEnabled();
  choose("new.tsv");
  expect(screen.queryByText("食べる")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Import$/ })).toBeDisabled();
  act(() => DeferredFileReader.requests[1].complete("飲む\tのむ\tto drink"));
  await user.click(screen.getByRole("button", { name: "Import 1 words" }));
  expect(onImport).toHaveBeenCalledOnce();
  expect(onImport).toHaveBeenCalledWith([expect.objectContaining({ word: "飲む", reading: "のむ", languageCode: "ja" })]);
});

it("ignores older callback completions when a newer Japanese file was selected", async () => {
  const { choose, user, onImport } = await openDeferredImport();
  choose("old.tsv");
  choose("new.tsv");
  act(() => DeferredFileReader.requests[1].complete("飲む\tのむ\tto drink"));
  act(() => DeferredFileReader.requests[0].complete("食べる\tたべる\tto eat"));
  expect(screen.queryByText("食べる")).not.toBeInTheDocument();
  expect(screen.getByText("飲む")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Import 1 words" }));
  expect(onImport).toHaveBeenCalledWith([expect.objectContaining({ word: "飲む" })]);
});

it("cannot carry a delayed old file into a reopened dialog", async () => {
  const { choose, user, onImport } = await openDeferredImport();
  choose("old.tsv");
  await user.click(screen.getByRole("button", { name: "Close" }));
  await user.click(screen.getByRole("button", { name: "Import" }));
  choose("new.tsv");
  act(() => DeferredFileReader.requests[0].complete("食べる\tたべる\tto eat"));
  expect(screen.queryByText("食べる")).not.toBeInTheDocument();
  expect(onImport).not.toHaveBeenCalled();
  act(() => DeferredFileReader.requests[1].complete("飲む\tのむ\tto drink"));
  expect(screen.getByText("飲む")).toBeVisible();
});

it("reports a failed read without retaining cards, and retries with a new selection", async () => {
  const { choose, user, onImport } = await openDeferredImport();
  choose("old.tsv");
  act(() => DeferredFileReader.requests[0].complete("食べる\tたべる\tto eat"));
  choose("broken.tsv");
  act(() => DeferredFileReader.requests[1].fail());
  expect(screen.getByRole("alert")).toHaveTextContent(/could not read/i);
  expect(screen.queryByText("食べる")).not.toBeInTheDocument();
  expect(onImport).not.toHaveBeenCalled();
  choose("new.tsv");
  act(() => DeferredFileReader.requests[2].complete("飲む\tのむ\tto drink"));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Import 1 words" }));
  expect(onImport).toHaveBeenCalledOnce();
});
