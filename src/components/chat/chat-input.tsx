"use client";

import { useState, useCallback, useRef, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { SendIcon } from "lucide-react";

interface ChatInputProps {
  onSend: (text: string) => void;
  disabled: boolean;
  practiceWord?: string | null;
}

export function ChatInput({ onSend, disabled, practiceWord }: ChatInputProps) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setInput("");
  }, [input, disabled, onSend]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        // Enter may still belong to the IME while it commits a candidate.
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  return (
    <div className="border-t p-4">
      {practiceWord && (
        <Button
          type="button"
          variant="outline"
          className="mb-2 max-w-full"
          disabled={disabled || !!input.trim()}
          onClick={() => {
            setInput(`「${practiceWord}」を使って会話の練習をしたいです。`);
            textareaRef.current?.focus();
          }}
        >
          <span className="truncate">Use {practiceWord} in a practice prompt</span>
        </Button>
      )}
      <div className="flex items-end gap-2">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type your message..."
          disabled={disabled}
          rows={1}
          className="h-10 max-h-32 min-h-10 w-full min-w-0 resize-none rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
        />
        <Button
          onClick={handleSend}
          disabled={disabled || !input.trim()}
          size="icon"
          aria-label="Send message"
        >
          <SendIcon />
        </Button>
      </div>
    </div>
  );
}
