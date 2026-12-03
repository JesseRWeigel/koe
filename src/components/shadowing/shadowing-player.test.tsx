import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ShadowingPlayer } from "./shadowing-player";

const recorder = vi.hoisted(() => ({
  startRecording: vi.fn<() => Promise<false | { finished: Promise<string | null> }>>(),
  stopRecording: vi.fn<() => Promise<string | null>>(),
  resetRecorder: vi.fn(),
}));

vi.mock("@/lib/audio/recorder", () => recorder);
const tts = vi.hoisted(() => ({
  speak: vi.fn(async () => {}),
  isSupported: vi.fn(() => true),
  stop: vi.fn(),
  ensureVoicesReady: vi.fn(async () => {}),
}));
vi.mock("@/lib/audio/tts", () => tts);
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const sentence = (key: string) => (
  <ShadowingPlayer key={key} language="ja" sentence={key} meaning="Good morning" />
);

async function stopWithDeferredClip() {
  let resolve!: (url: string) => void;
  const finished = new Promise<string>((done) => { resolve = done; });
  recorder.startRecording.mockResolvedValueOnce({ finished });
  recorder.stopRecording.mockReturnValueOnce(finished);
  fireEvent.click(screen.getByRole("button", { name: "2. Record Yourself" }));
  fireEvent.click(await screen.findByRole("button", { name: "Stop Recording" }));
  expect(screen.getByRole("button", { name: /finishing recording/i })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Your Recording" })).not.toBeInTheDocument();
  return resolve;
}

it("shows the comparison only after the browser delivers the recording", async () => {
  render(sentence("おはよう"));
  const finish = await stopWithDeferredClip();
  await act(async () => { finish("blob:recording"); });
  expect(screen.getByRole("button", { name: "Your Recording" })).toBeEnabled();
});

it("discards an in-flight clip when the Japanese sentence changes", async () => {
  const { rerender } = render(sentence("おはよう"));
  const finish = await stopWithDeferredClip();
  recorder.resetRecorder.mockClear();
  rerender(sentence("こんにちは"));
  expect(recorder.resetRecorder).toHaveBeenCalledTimes(1);
  await act(async () => { finish("blob:old-clip"); });
  expect(screen.getByText("こんにちは")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Your Recording" })).not.toBeInTheDocument();
});

it("explains when the browser has no audio support while leaving recording available", async () => {
  tts.isSupported.mockReturnValueOnce(false);
  render(sentence("おはよう"));
  expect(await screen.findByText(/this browser cannot play the original audio/i)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "1. Listen" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "2. Record Yourself" })).toBeEnabled();
  expect(tts.speak).not.toHaveBeenCalled();
});

it("shows a Japanese voice failure and clears it when playback is retried", async () => {
  tts.speak.mockRejectedValueOnce({ error: "language-unavailable" });
  render(sentence("おはよう"));
  const listen = await screen.findByRole("button", { name: "1. Listen" });
  fireEvent.click(listen);
  expect(await screen.findByRole("alert")).toHaveTextContent(/Japanese voice/i);
  expect(listen).toBeEnabled();
  await act(async () => fireEvent.click(listen));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(tts.speak).toHaveBeenLastCalledWith("おはよう", { lang: "ja", rate: 0.8 });
});
