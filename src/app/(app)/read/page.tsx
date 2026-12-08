"use client";

import * as React from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { TopicSelector } from "@/components/reader/topic-selector";
import { ReadingPassage } from "@/components/reader/reading-passage";
import { ReaderControls } from "@/components/reader/reader-controls";
import type { LanguageLevel } from "@/lib/ai/system-prompts";
import { useLanguage } from "@/lib/context/language-context";
import type { LanguageCode } from "@/lib/languages";

const emptyPassageMessage = "No passage was generated. Please try again.";

export default function ReadPage() {
  const { language, setLanguage: setContextLanguage } = useLanguage();
  // The context can change after hydration or outside the reader's selector.
  const [levelsByLanguage, setLevelsByLanguage] = React.useState<
    Partial<Record<LanguageCode, LanguageLevel>>
  >({});
  const level = levelsByLanguage[language] ?? (language === "ja" ? "N5" : "A1");
  const [passage, setPassage] = React.useState<{ content: string; language: LanguageCode } | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [currentTopic, setCurrentTopic] = React.useState<string | null>(null);

  const generatePassage = React.useCallback(
    async (topic: string) => {
      setLoading(true);
      setError(null);
      setCurrentTopic(topic);
      setPassage(null);

      try {
        const res = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language, level, topic }),
        });

        if (!res.ok) {
          throw new Error("Failed to generate passage");
        }

        if (!res.body) {
          throw new Error(emptyPassageMessage);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder("utf-8", { fatal: true });
        function decode(bytes?: Uint8Array) {
          try {
            return decoder.decode(bytes, { stream: bytes !== undefined });
          } catch {
            // Do not offer vocabulary capture from malformed or truncated text.
            void reader.cancel().catch(() => {});
            throw new Error("Could not read the complete passage. Please try again.");
          }
        }
        let content = "";
        let hasText = false;

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            const chunk = decode(value);
            content += chunk;
            hasText ||= chunk.trim().length > 0;
            if (hasText && chunk) setPassage({ content, language });
          }
          const tail = decode();
          if (!hasText && !tail.trim()) throw new Error(emptyPassageMessage);
          if (tail) setPassage({ content: content + tail, language });
        } finally {
          reader.releaseLock();
        }
      } catch (err) {
        setPassage(null);
        setError(
          err instanceof Error ? err.message : "Failed to generate passage"
        );
      } finally {
        setLoading(false);
      }
    },
    [language, level]
  );

  function handleNewPassage() {
    if (currentTopic) {
      generatePassage(currentTopic);
    } else {
      setPassage(null);
    }
  }

  function handleLanguageChange(lang: string) {
    setContextLanguage(lang as LanguageCode);
  }

  function handleLevelChange(nextLevel: LanguageLevel) {
    setLevelsByLanguage(previous => ({ ...previous, [language]: nextLevel }));
  }

  function handleStartOver() {
    setPassage(null);
    setCurrentTopic(null);
    setError(null);
  }

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 h-4" />
        <h1 className="text-lg font-semibold">Graded Reader</h1>
      </header>

      {(passage !== null || loading) && (
        <ReaderControls
          language={language}
          level={level}
          loading={loading}
          onLanguageChange={handleLanguageChange}
          onLevelChange={handleLevelChange}
          onNewPassage={handleNewPassage}
        />
      )}

      <main className="flex flex-1 flex-col overflow-y-auto">
        {passage === null && !loading && !error && (
          <>
            <div className="mx-auto max-w-2xl px-4 pt-8">
              <ReaderControls
                language={language}
                level={level}
                loading={loading}
                onLanguageChange={handleLanguageChange}
                onLevelChange={handleLevelChange}
                onNewPassage={handleNewPassage}
              />
            </div>
            <TopicSelector onSelect={generatePassage} />
          </>
        )}

        {loading && passage === null && (
          <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-8">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}

        {error && (
          <div className="mx-auto max-w-2xl px-4 py-8 text-center">
            <p role="alert" className="text-destructive mb-4">{error}</p>
            <div className="flex flex-wrap justify-center gap-4">
              <button
                type="button"
                className="text-sm text-primary underline underline-offset-4"
                onClick={handleNewPassage}
              >
                Try again
              </button>
              <button
                type="button"
                className="text-sm text-muted-foreground underline underline-offset-4"
                onClick={handleStartOver}
              >
                Choose a different topic
              </button>
            </div>
          </div>
        )}

        {passage !== null && !error && (
          <>
            <ReadingPassage
              content={passage.content}
              language={passage.language}
              canSaveWords={!loading}
            />
            {!loading && (
              <div className="mx-auto max-w-2xl px-4 pb-8 text-center">
                <button
                  className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  onClick={handleStartOver}
                >
                  Choose a different topic
                </button>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
