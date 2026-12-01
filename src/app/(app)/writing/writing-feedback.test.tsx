import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import WritingPage from "./page";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

const draft = "今日は日本語を勉強しました。";
const feedback = "自然な日本語です。";

function startDraft(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal("fetch", fetchMock);
  render(<LanguageProvider><WritingPage /></LanguageProvider>);
  const editor = screen.getByLabelText("Write in Japanese");
  const submit = screen.getByRole("button", { name: "Check My Writing" });
  fireEvent.change(editor, { target: { value: draft } });
  fireEvent.click(submit);
  return editor;
}

function splitJapaneseFeedback() {
  const bytes = new TextEncoder().encode(feedback);
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, 1));
      controller.enqueue(bytes.slice(1));
      controller.close();
    },
  }));
}

it.each([
  ["without a body", () => new Response(null)],
  ["with only whitespace", () => new Response(" \n  ")],
  ["with an incomplete final Japanese character", () => new Response(new TextEncoder().encode(feedback).slice(0, -1))],
])("keeps the Japanese draft ready to retry when feedback ends %s", async (_, response) => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(splitJapaneseFeedback());
  const editor = startDraft(fetchMock);

  await waitFor(() => expect(editor).toBeEnabled());
  expect(screen.queryByRole("heading", { name: "Previous Corrections" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "AI Feedback" })).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(/try again/i);
  expect(editor).toHaveValue(draft);

  fireEvent.click(screen.getByRole("button", { name: "Check My Writing" }));
  expect(await screen.findByRole("heading", { name: "Previous Corrections" })).toBeInTheDocument();
  expect(screen.getAllByText(feedback)).toHaveLength(2);
  expect(fetchMock.mock.calls.map(([, request]) => JSON.parse(request.body))).toEqual([
    { text: draft, language: "ja", level: "N5" },
    { text: draft, language: "ja", level: "N5" },
  ]);
});

it("does not present interrupted Japanese feedback as a usable correction", async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      stream = controller;
      stream.enqueue(new TextEncoder().encode("途中の回答"));
    },
  }));
  const editor = startDraft(vi.fn().mockResolvedValueOnce(response));

  expect(await screen.findByText("途中の回答")).toBeInTheDocument();
  stream.error(new Error("Disconnected"));

  await waitFor(() => expect(editor).toBeEnabled());
  expect(screen.queryByText("途中の回答")).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Previous Corrections" })).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(/try again/i);
  expect(editor).toHaveValue(draft);
});
