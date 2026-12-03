import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ShadowingPlayer } from "./shadowing-player";

vi.mock("@/lib/audio/tts", () => ({
  speak: vi.fn(),
  stop: vi.fn(),
  isSupported: () => true,
  ensureVoicesReady: async () => {},
}));

class BrowserRecorder {
  static current: BrowserRecorder;
  state = "inactive";
  mimeType = "audio/ogg";
  ondataavailable?: (event: { data: Blob }) => void;
  onerror?: () => void;
  onstop?: () => void;

  constructor() { BrowserRecorder.current = this; }
  start() { this.state = "recording"; }
  stop() { this.state = "inactive"; }

  endInput() {
    this.stop();
    this.ondataavailable?.({ data: new Blob(["clip"]) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }] };
const getUserMedia = vi.fn<() => Promise<typeof stream>>();

beforeEach(() => {
  getUserMedia.mockResolvedValue(stream);
  vi.stubGlobal("MediaRecorder", BrowserRecorder);
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia },
  });
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: () => "blob:clip",
    revokeObjectURL: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

async function begin() {
  render(<ShadowingPlayer language="ja" sentence="おはよう" meaning="Good morning" />);
  fireEvent.click(screen.getByRole("button", { name: "2. Record Yourself" }));
  await screen.findByRole("button", { name: "Stop Recording" });
}

it("offers the clip when browser input ends without pressing stop", async () => {
  await begin();
  await act(async () => { BrowserRecorder.current.endInput(); });
  expect(screen.getByRole("button", { name: "Your Recording" })).toBeEnabled();
  expect(stopTrack).toHaveBeenCalledTimes(1);
});

it("returns to a retryable state when the active microphone recorder fails", async () => {
  await begin();
  await act(async () => { BrowserRecorder.current.onerror?.(); });
  expect(screen.getByRole("alert")).toHaveTextContent(/no audio was recorded/i);
  expect(screen.getByRole("button", { name: "2. Record Yourself" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Stop Recording" })).not.toBeInTheDocument();
  expect(stopTrack).toHaveBeenCalledTimes(1);
});

it("waits for final data after manual stop", async () => {
  await begin();
  const recorder = BrowserRecorder.current;
  fireEvent.click(screen.getByRole("button", { name: "Stop Recording" }));
  expect(recorder.state).toBe("inactive");
  expect(screen.getByRole("button", { name: /finishing recording/i })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Your Recording" })).not.toBeInTheDocument();
  await act(async () => { recorder.endInput(); });
  expect(screen.getByRole("button", { name: "Your Recording" })).toBeEnabled();
  expect(stopTrack).toHaveBeenCalledTimes(1);
});

it("does not move to compare when an old recorder ends after switching sentences", async () => {
  const player = (source: string) => (
    <ShadowingPlayer key={source} language="ja" sentence={source} meaning="Hello" />
  );
  const { rerender } = render(player("おはよう"));
  fireEvent.click(screen.getByRole("button", { name: "2. Record Yourself" }));
  await screen.findByRole("button", { name: "Stop Recording" });
  const previous = BrowserRecorder.current;
  rerender(player("こんにちは"));
  fireEvent.click(screen.getByRole("button", { name: "2. Record Yourself" }));
  await screen.findByRole("button", { name: "Stop Recording" });
  await act(async () => { previous.endInput(); });
  expect(screen.getByRole("button", { name: "Stop Recording" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Your Recording" })).not.toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(stopTrack).toHaveBeenCalledTimes(1);
});

it("releases a late permission grant after Start Over without showing old feedback", async () => {
  let grant!: (value: typeof stream) => void;
  getUserMedia.mockReturnValueOnce(new Promise((resolve) => { grant = resolve; }));
  render(<ShadowingPlayer language="ja" sentence="おはよう" meaning="Good morning" />);
  fireEvent.click(screen.getByRole("button", { name: "2. Record Yourself" }));
  expect(screen.getByRole("button", { name: /waiting for microphone/i })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Start Over" }));
  await act(async () => { grant(stream); });
  expect(screen.getByRole("button", { name: "2. Record Yourself" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(stopTrack).toHaveBeenCalledTimes(1);
});
