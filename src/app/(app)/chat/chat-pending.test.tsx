import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getConversation, getConversations, saveConversation } from "@/lib/chat/history";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SidebarProvider } from "@/components/ui/sidebar";
import { LanguageProvider } from "@/lib/context/language-context";
import ChatPage from "./page";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));

const currentPrompt = "公園へ行きます。";
const previousPrompt = "昨日は何をしましたか。";

const originalScrollIntoView = Element.prototype.scrollIntoView;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Element.prototype.scrollIntoView = originalScrollIntoView;
  localStorage.clear();
});

function renderChat() {
  localStorage.setItem("koe-language", "ja");
  render(<LanguageProvider><SidebarProvider><LanguageSwitcher /><ChatPage /></SidebarProvider></LanguageProvider>);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: currentPrompt } });
  fireEvent.click(screen.getByRole("button", { name: "Send message" }));
}

it("keeps a streamed Japanese answer in its own conversation when history is requested", async () => {
  saveConversation({
    id: "previous",
    language: "japanese",
    level: "N5",
    startedAt: new Date("2026-01-01T00:00:00Z"),
    messages: [{ role: "user", text: previousPrompt }],
  });
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (value) => { controller = value; } });
  const push = (...chunks: object[]) => {
    for (const chunk of chunks) {
      controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`));
    }
  };
  let respond!: (response: Response) => void;
  const fetch = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; }));
  vi.stubGlobal("fetch", fetch);
  renderChat();

  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  await act(async () => {
    respond(new Response(body, { headers: { "Content-Type": "text/event-stream" } }));
    push({ type: "start", messageId: "assistant" }, { type: "text-start", id: "text" },
      { type: "text-delta", id: "text", delta: "いいですね。" });
  });
  expect(await screen.findByText("いいですね。")).toBeInTheDocument();

  const historyButton = screen.getByRole("button", { name: "Chat history" });
  fireEvent.click(historyButton);
  if (!historyButton.hasAttribute("disabled")) {
    fireEvent.click(await screen.findByText(previousPrompt));
    fireEvent.click(screen.getByRole("button", { name: "Load this conversation" }));
  }

  await act(async () => {
    push({ type: "text-delta", id: "text", delta: "楽しんでください。" },
      { type: "text-end", id: "text" }, { type: "finish" });
    controller.close();
  });

  await waitFor(() => expect(historyButton).toBeEnabled());
  expect(getConversation("previous")?.messages).toEqual([{ role: "user", text: previousPrompt }]);
  expect(getConversations().find((conv) => conv.id !== "previous")?.messages).toEqual([
    { role: "user", text: currentPrompt },
    { role: "assistant", text: "いいですね。楽しんでください。" },
  ]);
});

it("blocks language, level, scenario and history while awaiting the first response, then restores them after error", async () => {
  let respond!: (response: Response) => void;
  const fetch = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; }));
  vi.stubGlobal("fetch", fetch);
  renderChat();

  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  const history = screen.getByRole("button", { name: "Chat history" });
  const selectors = screen.getAllByRole("combobox");
  expect(selectors).toHaveLength(3);
  for (const element of [...selectors, history]) expect(element).toBeDisabled();

  await act(async () => respond(new Response("Test failure", { status: 503 })));
  await waitFor(() => {
    for (const element of [...selectors, history]) expect(element).toBeEnabled();
  });
});

it("does not relabel a Japanese thread after changing the sidebar preference during its reply", async () => {
  let respond!: (response: Response) => void;
  const fetch = vi.fn(() => new Promise<Response>((resolve) => { respond = resolve; }));
  vi.stubGlobal("fetch", fetch);
  renderChat();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

  fireEvent.click(screen.getByRole("button", { name: /Active language/ }));
  fireEvent.click(await screen.findByRole("menuitem", { name: /Spanish/ }));
  expect(localStorage.getItem("koe-language")).toBe("es");

  const chunks = [
    { type: "start", messageId: "assistant" }, { type: "text-start", id: "text" },
    { type: "text-delta", id: "text", delta: "いいですね。" },
    { type: "text-end", id: "text" }, { type: "finish" },
  ];
  await act(async () => respond(new Response(chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join(""),
    { headers: { "Content-Type": "text/event-stream" } })));
  expect(await screen.findByText("いいですね。")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
  expect(getConversations()).toMatchObject([{
    language: "japanese",
    level: "N5",
    messages: [{ role: "user", text: currentPrompt }, { role: "assistant", text: "いいですね。" }],
  }]);
  const languageMenu = screen.getByRole("combobox", { name: "Conversation language" });
  expect(languageMenu).toHaveTextContent(/japanese/i);
  const user = userEvent.setup();
  await user.click(languageMenu);
  await user.click(await screen.findByRole("option", { name: "Spanish" }));
  await waitFor(() => expect(languageMenu).toHaveTextContent(/spanish/i));
  expect(screen.queryByText("いいですね。")).not.toBeInTheDocument();
  expect(getConversations()[0].language).toBe("japanese");
});

it("lets the learner read unsupported legacy history without loading or rewriting it", async () => {
  saveConversation({
    id: "legacy",
    language: "unsupported",
    level: "N5",
    startedAt: new Date("2026-01-01T00:00:00Z"),
    messages: [{ role: "user", text: previousPrompt }],
  });
  render(<LanguageProvider><SidebarProvider><ChatPage /></SidebarProvider></LanguageProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Chat history" }));
  fireEvent.click(await screen.findByText(previousPrompt));
  const load = screen.getByRole("button", { name: "Load this conversation" });
  expect(load).toBeDisabled();
  fireEvent.click(load);
  expect(screen.getByText("This conversation uses a language Koe no longer recognizes.")).toBeInTheDocument();
  expect(getConversation("legacy")?.language).toBe("unsupported");
});
