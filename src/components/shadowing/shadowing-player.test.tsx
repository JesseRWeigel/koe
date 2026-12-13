import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

it("plays the same Japanese sentence at practice and normal speed without changing the default", async () => {
  render(sentence("おはよう"));
  const normal = await screen.findByRole("button", { name: "Listen at normal speed" });
  const listen = screen.getByRole("button", { name: "1. Listen" });
  await act(async () => fireEvent.click(listen));
  await act(async () => fireEvent.click(normal));
  await act(async () => fireEvent.click(listen));
  expect(tts.speak.mock.calls).toEqual([
    ["おはよう", { lang: "ja", rate: 0.8 }],
    ["おはよう", { lang: "ja", rate: 1 }],
    ["おはよう", { lang: "ja", rate: 0.8 }],
  ]);
});

it("offers normal-speed original playback alongside the Japanese recording", async () => {
  render(sentence("おはよう"));
  const finish = await stopWithDeferredClip();
  await act(async () => finish("blob:recording"));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Original at normal speed" })));
  expect(tts.speak).toHaveBeenLastCalledWith("おはよう", { lang: "ja", rate: 1 });
  expect(screen.getByRole("button", { name: "Your Recording" })).toBeEnabled();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Original" })));
  expect(tts.speak).toHaveBeenLastCalledWith("おはよう", { lang: "ja", rate: 0.8 });
});

it.each(["es", "pt-BR", "fr"] as const)("leaves %s Shadowing playback unchanged", async (language) => {
  render(<ShadowingPlayer language={language} sentence="Hola" meaning="Hello" />);
  expect(screen.queryByRole("button", { name: /normal speed/i })).not.toBeInTheDocument();
  const listen = await screen.findByRole("button", { name: "1. Listen" });
  await act(async () => fireEvent.click(listen));
  expect(tts.speak).toHaveBeenLastCalledWith("Hola", { lang: language, rate: 0.8 });
});

it("cancels normal-speed playback on Start Over and ignores the old speech result", async () => {
  let reject!: (error: Error) => void;
  tts.speak.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  render(sentence("おはよう"));
  const normal = await screen.findByRole("button", { name: "Listen at normal speed" });
  await waitFor(() => expect(normal).toBeEnabled());
  await act(async () => fireEvent.click(normal));
  expect(normal).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Start Over" }));
  expect(tts.stop).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error("old utterance")));
  expect(normal).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("clears a failed Japanese recording playback message when the same clip plays on retry", async () => {
  const play = vi.fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error("Audio playback blocked"))
    .mockResolvedValueOnce(undefined);
  const pause = vi.fn();
  const AudioMock = vi.fn(function () { return { play, pause }; });
  vi.stubGlobal("Audio", AudioMock);

  try {
    render(sentence("おはよう"));
    const finish = await stopWithDeferredClip();
    await act(async () => finish("blob:recording"));
    const recording = screen.getByRole("button", { name: "Your Recording" });
    fireEvent.click(recording);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not play your recording.");
    await act(async () => fireEvent.click(recording));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(AudioMock.mock.calls).toEqual([["blob:recording"], ["blob:recording"]]);
    expect(play).toHaveBeenCalledTimes(2);
    expect(recording).toBeEnabled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it("ignores a superseded Japanese recording error after switching to normal-speed listening", async () => {
  let fail!: (error: Error) => void;
  const play = vi.fn(() => new Promise<void>((_, reject) => { fail = reject; }));
  const pause = vi.fn();
  vi.stubGlobal("Audio", vi.fn(function () { return { play, pause }; }));

  try {
    render(sentence("おはよう"));
    const finish = await stopWithDeferredClip();
    await act(async () => finish("blob:recording"));
    fireEvent.click(screen.getByRole("button", { name: "Your Recording" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Listen at normal speed" })));
    expect(tts.speak).toHaveBeenLastCalledWith("おはよう", { lang: "ja", rate: 1 });
    expect(pause).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("Interrupted by other playback")));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Your Recording" })).toBeEnabled();
  } finally {
    vi.unstubAllGlobals();
  }
});
