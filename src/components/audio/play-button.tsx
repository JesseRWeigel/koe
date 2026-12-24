"use client";

import { useState, useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { Volume2Icon, VolumeXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak, stop, isSupported } from "@/lib/audio";
import type { LanguageCode } from "@/lib/languages";

// Browser speech is shared by the examples. Only the current owner can stop it.
type Playback = { release: (updateUi?: boolean) => void };
let activePlayback: Playback | undefined;

// Browser API availability is static. The first hydration render must agree
// with the server, where speech synthesis is unavailable.
const subscribeToSpeechSupport = () => () => {};
const getServerSpeechSupport = () => false;

interface PlayButtonProps {
  text: string;
  lang: LanguageCode;
  rate?: number;
  size?: "sm" | "default";
  className?: string;
  describedBy?: string;
}

export function PlayButton({
  text,
  lang,
  rate,
  size = "default",
  className,
  describedBy,
}: PlayButtonProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const supported = useSyncExternalStore(
    subscribeToSpeechSupport,
    isSupported,
    getServerSpeechSupport,
  );

  const playbackRef = useRef<Playback | undefined>(undefined);

  useEffect(() => () => {
    const playback = playbackRef.current;
    if (playback && activePlayback === playback) {
      playback.release(false);
      stop();
    }
  }, []);

  const handleClick = useCallback(async () => {
    if (activePlayback && activePlayback === playbackRef.current) {
      activePlayback.release();
      stop();
      return;
    }

    activePlayback?.release();
    setIsPlaying(true);

    const playback: Playback = {
      release(updateUi = true) {
        clearTimeout(timeout);
        if (activePlayback === playback) activePlayback = undefined;
        if (playbackRef.current === playback) {
          playbackRef.current = undefined;
          if (updateUi) setIsPlaying(false);
        }
      },
    };
    // Recover if the browser drops both completion and error events.
    const timeout = setTimeout(() => {
      if (activePlayback !== playback) return;
      playback.release();
      stop();
    }, 30000);
    playbackRef.current = playback;
    activePlayback = playback;

    try {
      await speak(text, { lang, rate });
    } catch {
      // Speech can be canceled by the browser or fail to start.
    } finally {
      playback.release();
    }
  }, [text, lang, rate]);

  if (!supported) {
    return null;
  }

  const Icon = isPlaying ? VolumeXIcon : Volume2Icon;
  const buttonSize = size === "sm" ? "icon-sm" : "icon";
  const label = isPlaying ? "Stop audio" : "Play audio";

  return (
    <Button
      variant="ghost"
      size={buttonSize}
      className={className}
      onClick={handleClick}
      aria-label={label}
      aria-describedby={describedBy}
    >
      <Icon />
    </Button>
  );
}
