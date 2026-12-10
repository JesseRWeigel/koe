"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  PlayIcon,
  SquareIcon,
  MicIcon,
  RotateCcwIcon,
  Volume2Icon,
  LoaderIcon,
} from "lucide-react";
import { speak, stop as stopTTS, ensureVoicesReady, isSupported } from "@/lib/audio/tts";
import {
  startRecording,
  stopRecording,
  resetRecorder,
} from "@/lib/audio/recorder";
import { codeToLabel, type LanguageCode } from "@/lib/languages";

interface ShadowingPlayerProps {
  sentence: string;
  reading?: string;
  meaning: string;
  language: LanguageCode;
}

function speechErrorMessage(error: unknown, language: LanguageCode) {
  const reason = typeof error === "object" && error !== null && "error" in error
    ? error.error : null;
  if (reason === "canceled" || reason === "interrupted") return null;
  if (reason === "language-unavailable" || reason === "voice-unavailable") {
    return `A ${codeToLabel(language)} voice is unavailable. Check the speech voices installed on this device.`;
  }
  return "Could not play the original audio. Please try again.";
}

export function ShadowingPlayer({
  sentence,
  reading,
  meaning,
  language,
}: ShadowingPlayerProps) {
  const [phase, setPhase] = useState<
    "listen" | "requesting" | "recording" | "finishing" | "compare" | "idle"
  >("idle");
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null);
  const [voiceState, setVoiceState] = useState<"loading" | "ready" | "unsupported">("loading");
  const [speechError, setSpeechError] = useState<string | null>(null);
  const activity = useRef(0);
  const playback = useRef<HTMLAudioElement | null>(null);
  const [recordingError, setRecordingError] = useState<string | null>(null);
  const busyRecording = ["requesting", "recording", "finishing"].includes(phase);

  const cancelActivity = useCallback(() => {
    activity.current++;
  }, []);

  // Pre-load voices on mount so "Listen" works on first click
  useEffect(() => {
    let mounted = true;
    const supported = isSupported();
    ensureVoicesReady().then(() => {
      if (mounted) setVoiceState(supported ? "ready" : "unsupported");
    });
    return () => {
      mounted = false;
      cancelActivity();
      resetRecorder();
      stopTTS();
      playback.current?.pause();
      playback.current = null;
    };
  }, [cancelActivity]);

  const handleListen = useCallback(async (rate = 0.8) => {
    const request = ++activity.current;
    playback.current?.pause();
    playback.current = null;
    setSpeechError(null);
    setPhase("listen");

    // Ensure voices are loaded (usually instant after first load)
    await ensureVoicesReady();
    if (request !== activity.current) return;

    try {
      await speak(sentence, { lang: language, rate });
    } catch (error) {
      if (request === activity.current) setSpeechError(speechErrorMessage(error, language));
    }

    // Preserve the current comparison when replaying the original.
    if (request === activity.current) {
      setPhase(recordingUrl ? "compare" : "idle");
    }
  }, [sentence, language, recordingUrl]);

  const handleRecord = useCallback(async () => {
    const request = ++activity.current;
    playback.current?.pause();
    playback.current = null;
    stopTTS();
    setRecordingUrl(null);
    setRecordingError(null);
    setPhase("requesting");
    try {
      const started = await startRecording();
      if (!started || request !== activity.current) return;
      setPhase("recording");
      // Browser input can end without the user pressing Stop Recording.
      const url = await started.finished;
      if (request !== activity.current) return;
      setRecordingUrl(url);
      if (!url) setRecordingError("No audio was recorded. Please try again.");
      setPhase(url ? "compare" : "idle");
    } catch {
      if (request !== activity.current) return;
      setRecordingError("Could not start recording. Check microphone access and try again.");
      setPhase("idle");
    }
  }, []);

  const handleStopRecording = useCallback(() => {
    setPhase("finishing");
    void stopRecording();
  }, []);

  const handlePlayOriginal = useCallback(async (rate = 0.8) => {
    const request = ++activity.current;
    setSpeechError(null);
    playback.current?.pause();
    playback.current = null;
    try {
      await speak(sentence, { lang: language, rate });
    } catch (error) {
      if (request === activity.current) setSpeechError(speechErrorMessage(error, language));
    }
  }, [sentence, language]);

  const handlePlayRecording = useCallback(() => {
    if (recordingUrl) {
      activity.current++;
      setRecordingError(null);
      stopTTS();
      playback.current?.pause();
      const audio = new Audio(recordingUrl);
      playback.current = audio;
      void audio.play().catch(() => {
        if (playback.current === audio) setRecordingError("Could not play your recording.");
      });
    }
  }, [recordingUrl]);

  const handleReset = useCallback(() => {
    activity.current++;
    playback.current?.pause();
    playback.current = null;
    setRecordingError(null);
    setSpeechError(null);
    stopTTS();
    resetRecorder();
    setRecordingUrl(null);
    setPhase("idle");
  }, []);

  const promptLanguage = language === "ja" ? "ja" : undefined;

  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <CardTitle lang={promptLanguage} className="text-center text-2xl">{sentence}</CardTitle>
        {reading && (
          <p lang={promptLanguage} className="text-muted-foreground text-center text-lg">
            {reading}
          </p>
        )}
        <p className="text-muted-foreground text-center text-sm">{meaning}</p>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center gap-4">
          {/* Step 1: Listen */}
          <div className="flex flex-wrap justify-center gap-2">
            <Button
              onClick={() => void handleListen()}
              disabled={busyRecording || phase === "listen" || voiceState !== "ready"}
              variant={phase === "listen" ? "default" : "outline"}
              size="lg"
            >
              {voiceState === "loading" ? (
                <LoaderIcon className="mr-2 h-5 w-5 animate-spin" />
              ) : (
                <Volume2Icon className="mr-2 h-5 w-5" />
              )}
              {voiceState === "loading"
                ? "Loading..."
                : phase === "listen"
                  ? "Playing..."
                  : "1. Listen"}
            </Button>
            {language === "ja" && (
              <Button
                onClick={() => void handleListen(1)}
                disabled={busyRecording || phase === "listen" || voiceState !== "ready"}
                variant="outline"
                size="lg"
              >
                Listen at normal speed
              </Button>
            )}
          </div>

          {voiceState === "unsupported" && (
            <p className="text-muted-foreground text-sm">
              This browser cannot play the original audio. You can still record yourself.
            </p>
          )}
          {speechError && <p role="alert">{speechError}</p>}

          {/* Step 2: Record */}
          <div className="flex gap-2">
            {phase === "recording" ? (
              <Button
                onClick={handleStopRecording}
                variant="destructive"
                size="lg"
              >
                <SquareIcon className="mr-2 h-5 w-5" />
                Stop Recording
              </Button>
            ) : (
              <Button
                onClick={handleRecord}
                disabled={phase === "listen" || busyRecording}
                variant="outline"
                size="lg"
              >
                <MicIcon className="mr-2 h-5 w-5" />
                {phase === "requesting"
                  ? "Waiting for microphone…"
                  : phase === "finishing"
                    ? "Finishing recording…"
                    : "2. Record Yourself"}
              </Button>
            )}
          </div>

          {recordingError && <p role="alert">{recordingError}</p>}

          {/* Step 3: Compare */}
          {phase === "compare" && recordingUrl && (
            <div className="flex w-full flex-col gap-3 rounded-lg border p-4">
              <p className="text-muted-foreground text-center text-sm font-medium">
                3. Compare
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Button onClick={() => void handlePlayOriginal()} disabled={voiceState !== "ready"} variant="outline">
                  <PlayIcon className="mr-2 h-4 w-4" />
                  Original
                </Button>
                {language === "ja" && (
                  <Button onClick={() => void handlePlayOriginal(1)} disabled={voiceState !== "ready"} variant="outline">
                    Original at normal speed
                  </Button>
                )}
                <Button onClick={handlePlayRecording} variant="outline">
                  <PlayIcon className="mr-2 h-4 w-4" />
                  Your Recording
                </Button>
              </div>
            </div>
          )}

          {/* Reset */}
          {phase !== "idle" && (
            <Button onClick={handleReset} variant="ghost" size="sm">
              <RotateCcwIcon className="mr-2 h-4 w-4" />
              Start Over
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
