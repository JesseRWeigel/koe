import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/lib/context/language-context";
import ReadPage from "./page";
import { getDueVocabCards } from "@/lib/srs/srs-storage";
import { getWords, resetStore } from "@/lib/vocabulary/store";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

function ExternalLanguageSwitch() {
  const { language, setLanguage } = useLanguage();
  return <button onClick={() => setLanguage("ja")}>Switch from {language} to Japanese</button>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetStore();
  vi.unstubAllGlobals();
});

it.each(["es", "pt-BR", "fr"])("uses the correct level when restoring %s and switching back to Japanese", async (language) => {
  localStorage.setItem("koe-language", language);
  const fetchMock = vi.fn(async () => new Response("A sample passage"));
  vi.stubGlobal("fetch", fetchMock);

  render(
    <LanguageProvider>
      <ExternalLanguageSwitch />
      <ReadPage />
    </LanguageProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/content", expect.objectContaining({
    body: JSON.stringify({ language, level: "A1", topic: "Daily Life" }),
  }));

  fireEvent.click(screen.getByRole("button", { name: `Switch from ${language} to Japanese` }));
  fireEvent.click(screen.getByRole("button", { name: "New Passage" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/content", expect.objectContaining({
    body: JSON.stringify({ language: "ja", level: "N5", topic: "Daily Life" }),
  }));
  await screen.findByRole("button", { name: "Choose a different topic" });
});

it("remembers the selected JLPT level after switching away and back", async () => {
  const fetchMock = vi.fn(async () => new Response("日本語のサンプル"));
  vi.stubGlobal("fetch", fetchMock);

  render(
    <LanguageProvider>
      <ReadPage />
    </LanguageProvider>,
  );

  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: "Reading level" }));
  await user.click(await screen.findByRole("option", { name: "N3" }));
  await user.click(screen.getByRole("combobox", { name: "Reading language" }));
  await user.click(await screen.findByRole("option", { name: "Spanish" }));
  await user.click(screen.getByRole("combobox", { name: "Reading language" }));
  await user.click(await screen.findByRole("option", { name: "Japanese" }));
  await user.click(screen.getByRole("button", { name: "Travel" }));

  await screen.findByRole("button", { name: "Choose a different topic" });
  expect(fetchMock).toHaveBeenCalledWith("/api/content", expect.objectContaining({
    body: JSON.stringify({ language: "ja", level: "N3", topic: "Travel" }),
  }));
});

it.each([
  ["without a response body", () => new Response(null)],
  ["with an empty response stream", () => new Response("")],
  ["with a whitespace-only response stream", () => new Response(" \n\t ")],
])("offers a retry after Japanese generation returns %s", async (_, initialResponse) => {
  localStorage.setItem("koe-language", "ja");
  const fetchMock = vi.fn()
    .mockImplementationOnce(async () => initialResponse())
    .mockImplementationOnce(async () => new Response("近所の公園\n小さな公園です。"));
  vi.stubGlobal("fetch", fetchMock);
  render(<LanguageProvider><ReadPage /></LanguageProvider>);

  fireEvent.click(screen.getByRole("button", { name: "Daily Life" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("No passage was generated.");
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("heading", { name: "近所の公園" })).toBeInTheDocument();
  expect(screen.getByRole("article")).toHaveTextContent("小さな公園です。");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.map(([, request]) => JSON.parse(request.body))).toEqual([
    { language: "ja", level: "N5", topic: "Daily Life" },
    { language: "ja", level: "N5", topic: "Daily Life" },
  ]);
});

it.each(["", "\r\n \r\n"])("renders the Japanese title and saves only passage words with prefix %j", async (prefix) => {
  localStorage.setItem("koe-language", "ja");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(`${prefix}近所の公園\n朝です。猫が公園にいます。`)));
  render(<LanguageProvider><ReadPage /></LanguageProvider>);
  const user = userEvent.setup();

  await user.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  const article = screen.getByRole("article");
  expect(article).toHaveAttribute("lang", "ja");
  expect(within(article).getByRole("heading", { name: "近所の公園" })).toBeInTheDocument();
  expect(article.querySelector("p")?.textContent).toBe("朝です。猫が公園にいます。");
  expect(screen.queryByRole("button", { name: "猫が公園にいます。" })).not.toBeInTheDocument();
  const word = screen.getByRole("button", { name: "公園" });
  word.focus();
  await user.keyboard("{Enter}");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByText("公園")).toHaveAttribute("lang", "ja");
  await user.type(dialog.getByLabelText("Meaning"), "park");
  await user.click(dialog.getByRole("button", { name: "Save to vocabulary" }));
  expect(dialog.getByRole("status")).toHaveTextContent("Saved with its sentence.");
  resetStore();
  const saved = getWords("ja");
  expect(saved).toMatchObject([{ word: "公園", meaning: "park", contextSentences: ["猫が公園にいます。"] }]);
  expect(getDueVocabCards(saved).map(({ id }) => id)).toEqual([saved[0].id]);
  expect(getWords("es")).toEqual([]);
});

it("does not offer to save a word from an incomplete Japanese stream", async () => {
  localStorage.setItem("koe-language", "ja");
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new ReadableStream({
    start(controller) {
      stream = controller;
      stream.enqueue(encoder.encode("\n \n近所の公園\n猫が公園"));
    },
  }))));
  render(<LanguageProvider><ReadPage /></LanguageProvider>);

  fireEvent.click(screen.getByRole("button", { name: "Daily Life" }));
  expect(await screen.findByText("猫が公園")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "近所の公園" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "公園" })).not.toBeInTheDocument();
  stream.enqueue(encoder.encode("にいます。"));
  stream.close();
  expect(await screen.findByRole("button", { name: "公園" })).toBeInTheDocument();
});

it.each(["", "\n \n"])("treats a single-line Japanese response with prefix %j as passage text", async (prefix) => {
  localStorage.setItem("koe-language", "ja");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(`${prefix}  猫が公園にいます。\n  `)));
  render(<LanguageProvider><ReadPage /></LanguageProvider>);
  const user = userEvent.setup();

  await user.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  const article = within(screen.getByRole("article"));
  expect(article.queryByRole("heading")).not.toBeInTheDocument();
  await user.click(article.getByRole("button", { name: "公園" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText("Meaning"), "park");
  await user.click(dialog.getByRole("button", { name: "Save to vocabulary" }));
  expect(dialog.getByRole("status")).toHaveTextContent("Saved with its sentence.");
  expect(getWords("ja")).toMatchObject([{ word: "公園", meaning: "park", contextSentences: ["猫が公園にいます。"] }]);
});

it("keeps the first sentence of untitled multiline Japanese passages available for review after reload", async () => {
  localStorage.setItem("koe-language", "ja");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("猫が公園にいます。\n犬もいます。")));
  render(<LanguageProvider><ReadPage /></LanguageProvider>);
  const user = userEvent.setup();

  await user.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  const article = within(screen.getByRole("article"));
  expect(article.queryByRole("heading")).not.toBeInTheDocument();
  await user.click(article.getByRole("button", { name: "公園" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText("Meaning"), "park");
  await user.click(dialog.getByRole("button", { name: "Save to vocabulary" }));
  expect(dialog.getByRole("status")).toHaveTextContent("Saved with its sentence.");

  resetStore();
  const saved = getWords("ja");
  expect(saved).toMatchObject([{ word: "公園", contextSentences: ["猫が公園にいます。"] }]);
  expect(getDueVocabCards(saved).map(({ id }) => id)).toEqual([saved[0].id]);
});

it("can choose a different topic after an interrupted Japanese passage", async () => {
  localStorage.setItem("koe-language", "ja");
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const fetchMock = vi.fn()
    .mockImplementationOnce(async () => new Response(new ReadableStream({
      start(controller) {
        stream = controller;
        controller.enqueue(new TextEncoder().encode("猫が公園にいます。"));
      },
    })))
    .mockImplementationOnce(async () => new Response("駅で待ちます。"));
  vi.stubGlobal("fetch", fetchMock);
  render(<LanguageProvider><ReadPage /></LanguageProvider>);

  fireEvent.click(screen.getByRole("button", { name: "Daily Life" }));
  expect(await screen.findByRole("article")).toHaveTextContent("猫が公園にいます。");
  expect(screen.queryByRole("button", { name: "公園" })).not.toBeInTheDocument();
  await act(async () => stream.error(new Error("Connection lost")));
  expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Choose a different topic" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Travel" }));
  expect(await screen.findByRole("article")).toHaveTextContent("駅で待ちます。");
  expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/content", expect.objectContaining({
    body: JSON.stringify({ language: "ja", level: "N5", topic: "Travel" }),
  }));
});

it.each([
  ["an invalid byte", Uint8Array.of(0xff)],
  ["a truncated Japanese character", Uint8Array.of(0xe7, 0x8c)],
])("discards a Japanese stream ending with %s and retries without losing valid split characters", async (_, invalid) => {
  localStorage.setItem("koe-language", "ja");
  const bytes = new TextEncoder().encode("近所の公園\n猫が公園にいます。");
  const fetchMock = vi.fn()
    .mockImplementationOnce(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.enqueue(invalid);
        controller.close();
      },
    })))
    .mockImplementationOnce(async () => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 1));
        controller.enqueue(bytes.slice(1));
        controller.close();
      },
    })));
  vi.stubGlobal("fetch", fetchMock);
  render(<LanguageProvider><ReadPage /></LanguageProvider>);

  fireEvent.click(screen.getByRole("button", { name: "Daily Life" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not read the complete passage. Please try again.");
  expect(screen.queryByRole("article")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "公園" })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("button", { name: "公園" })).toBeInTheDocument();
  expect(screen.getByRole("article").querySelector("p")?.textContent).toBe("猫が公園にいます。");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("keeps Japanese words whole across hard wraps without joining Latin text or paragraphs", async () => {
  const user = userEvent.setup();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(
    "近所の公園\n\n猫が公\r\n園にいます。\n\nOpen\nStation",
  )));
  render(<LanguageProvider><ReadPage /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  const article = screen.getByRole("article");
  expect(Array.from(article.querySelectorAll("p"), (p) => p.textContent))
    .toEqual(["猫が公園にいます。", "Open Station"]);
  await user.click(within(article).getByRole("button", { name: "公園" }));
  const dialog = screen.getByRole("dialog");
  await user.type(within(dialog).getByRole("textbox", { name: "Meaning" }), "park");
  await user.click(within(dialog).getByRole("button", { name: "Save to vocabulary" }));
  expect(getWords("ja")).toMatchObject([{ word: "公園", meaning: "park", contextSentences: ["猫が公園にいます。"] }]);
});

it("saves a Japanese reading directly from the generated passage", async () => {
  localStorage.setItem("koe-language", "ja");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("近所の公園\n猫が公園にいます。")));
  render(<LanguageProvider><ReadPage /></LanguageProvider>);
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  await user.click(within(screen.getByRole("article")).getByRole("button", { name: "公園" }));
  const dialog = within(await screen.findByRole("dialog"));
  const reading = dialog.getByLabelText("Reading (optional)");
  expect(reading).toHaveAttribute("lang", "ja");
  fireEvent.change(reading, { target: { value: "  こうえん  " } });
  fireEvent.change(dialog.getByLabelText("Meaning"), { target: { value: "park" } });
  await user.click(dialog.getByRole("button", { name: "Save to vocabulary" }));
  expect(dialog.getByRole("status")).toHaveTextContent("Saved with its sentence.");
  resetStore();
  expect(getWords("ja")).toMatchObject([{
    word: "公園", reading: "こうえん", meaning: "park", contextSentences: ["猫が公園にいます。"],
  }]);
  expect(getDueVocabCards(getWords("ja"))[0].reading).toBe("こうえん");
});
