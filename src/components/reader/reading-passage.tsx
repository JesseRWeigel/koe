"use client";

import * as React from "react";
import type { LanguageCode } from "@/lib/languages";
import { saveReaderWord } from "@/lib/vocabulary/store";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  PopoverTitle,
} from "@/components/ui/popover";

interface ReadingPassageProps {
  content: string;
  language?: LanguageCode;
  canSaveWords?: boolean;
}

function WordToken({ word, source }: {
  word: string;
  source?: { sentence: string; language: "ja" | "es" };
}) {
  const [meaning, setMeaning] = React.useState("");
  const [reading, setReading] = React.useState("");
  const [status, setStatus] = React.useState<ReturnType<typeof saveReaderWord>>();
  const meaningId = React.useId();
  const readingId = React.useId();
  const trimmed = word.trim();
  if (!trimmed) return null;

  return (
    <Popover>
      <PopoverTrigger
        className={`cursor-pointer rounded transition-colors hover:bg-primary/10 focus-visible:bg-primary/20 focus-visible:outline-none ${source?.language === "ja" ? "" : "px-0.5"}`}
      >
        {trimmed}
      </PopoverTrigger>
      <PopoverContent side="top" sideOffset={8} className="w-auto max-w-xs">
        <PopoverTitle lang={source?.language === "ja" ? "ja" : undefined} className="text-sm font-medium">
          {trimmed}
        </PopoverTitle>
        {source ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setStatus(saveReaderWord(trimmed, meaning, source.sentence, source.language, reading));
            }}
          >
            {source.language === "ja" && (
              <>
                <label htmlFor={readingId}>Reading (optional)</label>
                <input
                  id={readingId}
                  lang="ja"
                  value={reading}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Kana reading"
                  className="rounded border bg-background px-2 py-1"
                  onChange={(event) => {
                    setReading(event.target.value);
                    setStatus(undefined);
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Existing readings are kept; missing readings can be filled.
                </p>
              </>
            )}
            <label htmlFor={meaningId}>Meaning</label>
            <input
              id={meaningId}
              required
              value={meaning}
              className="rounded border bg-background px-2 py-1"
              onChange={(event) => {
                setMeaning(event.target.value);
                setStatus(undefined);
              }}
            />
            <button type="submit" className="rounded bg-primary p-1 text-primary-foreground">
              Save to vocabulary
            </button>
            {status === "saved" && <p role="status">Saved with its sentence.</p>}
            {status === "already-saved" && <p role="status">Already saved with this sentence.</p>}
            {status === "invalid" && <p role="alert">Enter a meaning before saving.</p>}
            {status === "unavailable" && <p role="alert">Could not save in this browser. Try again.</p>}
          </form>
        ) : (
          <p className="text-xs text-muted-foreground">Dictionary coming soon.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

type CaptureLanguage = "ja" | "es";

// A hard wrap inside Japanese text isn't a word boundary. Keep spaces for
// mixed-script text and other languages; blank lines are split before this.
const japaneseHardWrap = /(?<=[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}])\r?\n(?=[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}])/gu;

function unwrapParagraph(paragraph: string, language?: LanguageCode) {
  const text = language === "ja" ? paragraph.replace(japaneseHardWrap, "") : paragraph;
  return text.replace(/\n/g, " ");
}

function makeSegmenter(language: CaptureLanguage, granularity: "sentence" | "word") {
  return typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(language, { granularity })
    : null;
}

const segmenters = {
  ja: { words: makeSegmenter("ja", "word"), sentences: makeSegmenter("ja", "sentence") },
  es: { words: makeSegmenter("es", "word"), sentences: makeSegmenter("es", "sentence") },
};

function PassageLine({ line, language, canSaveWords }: {
  line: string;
  language?: LanguageCode;
  canSaveWords: boolean;
}) {
  if (!line.trim()) return null;

  if (canSaveWords && (language === "ja" || language === "es")) {
    const { sentences, words } = segmenters[language];
    if (sentences && words) {
      return (
        <p className="mb-4 leading-relaxed">
          {Array.from(sentences.segment(line), ({ segment: sentence, index }) =>
            Array.from(words.segment(sentence), (token) =>
              token.isWordLike ? (
                <WordToken key={`${language}-${index + token.index}`} word={token.segment} source={{ sentence, language }} />
              ) : (
                <React.Fragment key={index + token.index}>{token.segment}</React.Fragment>
              )
            )
          )}
        </p>
      );
    }
  }

  // Keep partial passages and browsers without a segmenter readable.
  if (language === "ja") return <p className="mb-4 leading-relaxed">{line}</p>;

  // Preserve the existing display for languages without vocabulary capture.
  const tokens = line.split(/(\s+)/);

  return (
    <p className="mb-4 leading-relaxed">
      {tokens.map((token, i) => {
        if (/^\s+$/.test(token)) {
          return <span key={i}>{token}</span>;
        }
        return <WordToken key={i} word={token} />;
      })}
    </p>
  );
}

export function ReadingPassage({
  content,
  language,
  canSaveWords = false,
}: ReadingPassageProps) {
  // A streamed Japanese passage can start with blank lines before its title.
  const passageText = language === "ja" ? content.trimStart() : content;
  const lines = passageText.split("\n");
  const remainingText = lines.slice(1).join("\n").trim();
  const firstLine = lines[0]?.trim() ?? "";
  // Without a blank title separator, a complete opening sentence is likely
  // body text. Keep it selectable instead of turning it into a heading.
  const startsWithSentence = /[。！？!?][」』）】]*$/.test(firstLine) && Boolean(lines[1]?.trim());
  const isUntitled = language === "ja" && canSaveWords && (!remainingText || startsWithSentence);
  const title = isUntitled ? "" : firstLine;
  const body = isUntitled ? passageText.trim() : remainingText;
  const paragraphs = body.split(/\n\s*\n/);

  return (
    <article lang={language === "ja" ? "ja" : undefined} className="mx-auto max-w-2xl px-4 py-8">
      {title && (
        <h2 className="mb-6 text-2xl font-bold tracking-tight">{title}</h2>
      )}
      <div className="text-lg leading-loose tracking-wide">
        {paragraphs.map((para, i) => (
          <PassageLine
            key={i}
            line={unwrapParagraph(para, language)}
            language={language}
            canSaveWords={canSaveWords}
          />
        ))}
      </div>
    </article>
  );
}
