import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import PitchPage from "./page";
import { getPitchByPattern, getPitchEntries } from "@/lib/languages/pitch-accent";

// Mock SpeechSynthesisUtterance since jsdom doesn't provide it
class MockSpeechSynthesisUtterance {
  text: string;
  lang = "";
  rate = 1;
  pitch = 1;
  volume = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(text = "") {
    this.text = text;
  }
}

vi.stubGlobal("SpeechSynthesisUtterance", MockSpeechSynthesisUtterance);

function createMockSpeechSynthesis() {
  return {
    speak: vi.fn(),
    cancel: vi.fn(),
    getVoices: vi.fn(() => [
      { lang: "ja-JP", name: "Japanese Voice" },
    ]),
    speaking: false,
    paused: false,
    pending: false,
    onvoiceschanged: null,
  };
}

// Mock the SidebarTrigger since it requires SidebarProvider context
vi.mock("@/components/ui/sidebar", () => ({
  SidebarTrigger: ({ className }: { className?: string }) => (
    <button className={className} data-testid="sidebar-trigger" />
  ),
}));

describe("Pitch Page", () => {
  let mockSynthesis: ReturnType<typeof createMockSpeechSynthesis>;

  beforeEach(() => {
    vi.useFakeTimers();
    mockSynthesis = createMockSpeechSynthesis();
    Object.defineProperty(window, "speechSynthesis", {
      value: mockSynthesis,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("exposes the selected pitch filter and announces how many examples remain", () => {
    render(<PitchPage />);

    const filters = screen.getByRole("group", { name: "Pitch accent filters" });
    const all = within(filters).getByRole("button", { name: "All", pressed: true });
    const odaka = within(filters).getByRole("button", { name: "Odaka", pressed: false });
    const results = screen.getByRole("status");
    expect(results).toHaveTextContent(`${getPitchEntries().length} examples`);

    odaka.focus();
    fireEvent.click(odaka);

    expect(odaka).toHaveFocus();
    expect(odaka).toHaveAttribute("aria-pressed", "true");
    expect(all).toHaveAttribute("aria-pressed", "false");
    expect(results).toHaveTextContent(`${getPitchByPattern("odaka").length} examples for Odaka`);
    expect(within(filters).getAllByRole("button", { pressed: true })).toEqual([odaka]);

    fireEvent.click(all);

    expect(results).toHaveTextContent(`${getPitchEntries().length} examples`);
    expect(within(filters).getAllByRole("button", { pressed: true })).toEqual([all]);
  });

  it.each([true, false])("hydrates the pitch examples with browser speech support %s", async (supported) => {
    vi.useRealTimers();
    // Simulate the server snapshot before hydrating the actual page in jsdom.
    Object.defineProperty(window, "speechSynthesis", {
      value: undefined,
      writable: true,
      configurable: true,
    });
    const container = document.createElement("div");
    container.innerHTML = renderToString(<PitchPage />);
    document.body.appendChild(container);
    expect(within(container).queryAllByRole("button", { name: "Play audio" })).toHaveLength(0);

    Object.defineProperty(window, "speechSynthesis", {
      value: supported ? mockSynthesis : undefined,
      writable: true,
      configurable: true,
    });
    const errors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => {
        root = hydrateRoot(container, <PitchPage />, {
          onRecoverableError: (error) => errors.push(error),
        });
      });
      expect(errors).toEqual([]);
      expect(within(container).queryAllByRole("button", { name: "Play audio" }))
        .toHaveLength(supported ? getPitchEntries().length : 0);
      expect(within(container).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    } finally {
      await act(async () => { root?.unmount(); });
      container.remove();
    }
  });

  it("renders a play button for each pitch example", () => {
    render(<PitchPage />);

    const playButtons = screen.getAllByRole("button", { name: "Play audio" });
    expect(playButtons).toHaveLength(getPitchEntries().length);
    for (const button of playButtons) {
      expect(button).toHaveAccessibleDescription(
        /browser audio reads the word by itself.*may not match the pitch/i,
      );
    }
  });

  it("calls TTS speak with Japanese language when play button is clicked", () => {
    render(<PitchPage />);

    const playButtons = screen.getAllByRole("button", { name: "Play audio" });
    fireEvent.click(playButtons[0]);
    vi.advanceTimersByTime(100);

    expect(mockSynthesis.cancel).toHaveBeenCalled();
    expect(mockSynthesis.speak).toHaveBeenCalledOnce();

    const utterance = mockSynthesis.speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    expect(utterance.lang).toBe("ja-JP");
  });

  it("uses a slower rate (0.75) for pitch accent pronunciation", () => {
    render(<PitchPage />);

    const playButtons = screen.getAllByRole("button", { name: "Play audio" });
    fireEvent.click(playButtons[0]);
    vi.advanceTimersByTime(100);

    const utterance = mockSynthesis.speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    expect(utterance.rate).toBe(0.75);
  });

  it("speaks the reading (hiragana) not the kanji", () => {
    render(<PitchPage />);

    const playButtons = screen.getAllByRole("button", { name: "Play audio" });
    fireEvent.click(playButtons[0]);
    vi.advanceTimersByTime(100);

    const utterance = mockSynthesis.speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    // The spoken text should be a hiragana reading, not kanji
    // Hiragana range: \u3040-\u309F, plus small kana combinations
    expect(utterance.text).toMatch(/^[\u3040-\u309F]+$/);
  });

  it("does not cancel delayed Japanese speech just because synthesis is still idle", async () => {
    render(<PitchPage />);
    const [button] = screen.getAllByRole("button", { name: "Play audio" });
    fireEvent.click(button);
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(button).toHaveAccessibleName("Stop audio");
    const utterance = mockSynthesis.speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    await act(async () => { utterance.onend?.(); });
    expect(button).toHaveAccessibleName("Play audio");
  });

  it("ignores canceled speech events when a second word is playing", async () => {
    render(<PitchPage />);
    const [first, second] = screen.getAllByRole("button", { name: "Play audio" });
    fireEvent.click(first);
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const firstUtterance = mockSynthesis.speak.mock.calls[0][0] as MockSpeechSynthesisUtterance;
    fireEvent.click(second);
    await act(async () => { firstUtterance.onerror?.(); });
    expect(first).toHaveAccessibleName("Play audio");
    expect(second).toHaveAccessibleName("Stop audio");
    await act(async () => { await vi.advanceTimersByTimeAsync(50); });
    const secondUtterance = mockSynthesis.speak.mock.calls[1][0] as MockSpeechSynthesisUtterance;
    await act(async () => { secondUtterance.onerror?.(); });
    expect(second).toHaveAccessibleName("Play audio");
  });

  it("cancels a queued word on unmount before it reaches speech synthesis", async () => {
    const { unmount } = render(<PitchPage />);
    const [button] = screen.getAllByRole("button", { name: "Play audio" });
    fireEvent.click(button);
    unmount();
    await act(async () => { await vi.runAllTimersAsync(); });
    expect(mockSynthesis.speak).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["おとうさん", "Nakadaka", [45, 15, 45, 45, 45, 45], "low", "Heiban"],
    ["せんせい", "Nakadaka", [45, 15, 15, 45, 45], "low", "Heiban"],
    ["きょうだい", "Atamadaka", [15, 45, 45, 45, 45], "low", "Heiban"],
    ["ことば", "Odaka", [45, 15, 15, 45], "low", "Heiban"],
    ["きって", "Heiban", [45, 15, 15, 15], "high", "Nakadaka"],
    ["おねえさん", "Nakadaka", [45, 15, 45, 45, 45, 45], "low", "Odaka"],
    ["うみ", "Atamadaka", [15, 45, 45], "low", "Odaka"],
  ] as const)("renders the verified chart for %s with the correct filter", (reading, filter, heights, particle, otherFilter) => {
    render(<PitchPage />);
    const name = `Pitch diagram: ${reading}. Following particle が: ${particle}.`;
    const actualHeights = () => Array.from(
      screen.getByRole("img", { name }).querySelectorAll("circle"),
      (dot) => Number(dot.getAttribute("cy")),
    );
    expect(actualHeights()).toEqual(heights);
    fireEvent.click(screen.getByRole("button", { name: otherFilter }));
    expect(screen.queryByRole("img", { name })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: filter }));
    expect(actualHeights()).toEqual(heights);
  });

  it.each(["あたま", "おとこ"])("shows the fall after %s and groups it under Odaka", (reading) => {
    render(<PitchPage />);

    const name = `Pitch diagram: ${reading}. Following particle が: low.`;
    const diagram = screen.getByRole("img", { name });
    const heights = Array.from(diagram.querySelectorAll("circle"), (dot) =>
      Number(dot.getAttribute("cy")),
    );
    expect(heights).toHaveLength(4);
    expect(heights[0]).toBeGreaterThan(heights[1]);
    expect(heights[1]).toBe(heights[2]);
    expect(heights[3]).toBe(heights[0]);

    fireEvent.click(screen.getByRole("button", { name: "Nakadaka" }));
    expect(screen.queryByRole("img", { name })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Odaka" }));
    expect(screen.getByRole("img", { name })).toBeInTheDocument();
  });

  it("keeps the particle pitch high after 鼻 (はな) and lists it under Heiban", () => {
    render(<PitchPage />);

    const name = "Pitch diagram: はな. Following particle が: high.";
    const diagram = screen.getByRole("img", { name });
    const heights = Array.from(diagram.querySelectorAll("circle"), (dot) =>
      Number(dot.getAttribute("cy")),
    );
    expect(heights).toHaveLength(3);
    expect(heights[0]).toBeGreaterThan(heights[1]);
    expect(heights[2]).toBe(heights[1]);

    fireEvent.click(screen.getByRole("button", { name: "Odaka" }));
    expect(screen.queryByText("鼻")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Heiban" }));
    expect(screen.getByText("鼻")).toBeInTheDocument();
    expect(screen.getByRole("img", { name })).toBeInTheDocument();
  });

  it("contrasts the following particle for nose and flower without promising an audio contrast", () => {
    render(<PitchPage />);

    const nose = screen.getByRole("img", { name: "Pitch diagram: はな. Following particle が: high." });
    const flower = screen.getByRole("img", { name: "Pitch diagram: はな. Following particle が: low." });
    const heights = (diagram: HTMLElement) =>
      Array.from(diagram.querySelectorAll("circle"), (dot) => Number(dot.getAttribute("cy")));
    expect(heights(nose).slice(0, 2)).toEqual(heights(flower).slice(0, 2));
    expect(heights(nose)[1]).toBe(heights(nose)[2]);
    expect(heights(flower)[2]).toBeGreaterThan(heights(flower)[1]);

    fireEvent.click(screen.getByRole("button", { name: "Odaka" }));
    expect(screen.queryByText("鼻", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByText("花", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Pitch diagram: はな. Following particle が: low." })).toBeInTheDocument();
  });
});
