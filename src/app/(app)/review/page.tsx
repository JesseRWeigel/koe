"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { Button } from "@/components/ui/button";
import { Flashcard } from "@/components/review/flashcard";
import { RatingBar } from "@/components/review/rating-bar";
import { SessionProgress } from "@/components/review/session-progress";
import { SessionSummary } from "@/components/review/session-summary";
import {
  createSession,
  getCurrentCard,
  submitRating,
  getProgress,
  isComplete,
  getSummary,
  type ReviewSession,
  type VocabCard,
} from "@/lib/srs/review-session";
import {
  getDueVocabCards,
  loadSrsState,
  saveReviewRating,
  type SrsStateMap,
} from "@/lib/srs/srs-storage";
import {
  getWords,
  resetStore,
  type VocabularyItem,
} from "@/lib/vocabulary/store";
import { useLanguage } from "@/lib/context/language-context";
import { Rating, type Grade } from "ts-fsrs";
import { createNewCard } from "@/lib/srs/engine";
import { recordReview } from "@/lib/dashboard";

function vocabToCard(item: VocabularyItem, stored: SrsStateMap): VocabCard {
  return {
    id: item.id,
    word: item.word,
    reading: item.reading ?? "",
    meaning: item.meaning,
    exampleSentence: item.contextSentences[0] ?? "",
    srsCard: stored[item.id] ?? createNewCard(),
    persistedSrsCard: stored[item.id],
  };
}

type PageState =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "caught-up"; totalCount: number }
  | { kind: "reviewing"; session: ReviewSession; revealed: boolean; saveFailed?: boolean; scheduleChanged?: boolean };

export default function ReviewPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const [state, setState] = useState<PageState>({ kind: "loading" });
  const ratedSessions = useRef(new WeakSet<ReviewSession>());

  const refreshReview = useCallback(() => {
    resetStore();
    const allWords = getWords(language);

    if (allWords.length === 0) {
      setState({ kind: "empty" });
      return;
    }

    const stored = loadSrsState();
    const dueItems = getDueVocabCards(allWords, stored);

    if (dueItems.length === 0) {
      setState({ kind: "caught-up", totalCount: allWords.length });
      return;
    }

    const cards = dueItems.map(item => vocabToCard(item, stored));
    setState({
      kind: "reviewing",
      session: createSession(cards),
      revealed: false,
    });
  }, [language]);

  useEffect(() => { refreshReview(); }, [refreshReview]);

  const handleReveal = useCallback(() => {
    setState((prev) => {
      if (prev.kind !== "reviewing") return prev;
      return { ...prev, revealed: true };
    });
  }, []);

  const handleRate = useCallback((rating: Grade) => {
    if (state.kind !== "reviewing" || !state.revealed || state.scheduleChanged ||
        ratedSessions.current.has(state.session)) return;

    const currentCard = getCurrentCard(state.session);
    if (!currentCard) return;

    // A rating belongs to the revealed card, even if more inputs arrive
    // before React commits the next card. Persist outside React's updater.
    const result = submitRating(state.session, rating);
    const saved = saveReviewRating(currentCard.id, currentCard.persistedSrsCard, result.updatedCard);
    if (saved !== "saved") {
      setState({ ...state, saveFailed: saved === "unavailable", scheduleChanged: saved === "changed" });
      return;
    }
    ratedSessions.current.add(state.session);
    // Only count successfully saved ratings, using the session summary rule.
    recordReview(rating !== Rating.Again);
    setState({ kind: "reviewing", session: result.session, revealed: false });
  }, [state]);

  const handleGoToVocabulary = useCallback(() => {
    router.push("/vocabulary");
  }, [router]);

  const handleDone = useCallback(() => {
    router.push("/dashboard");
  }, [router]);

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 h-4" />
        <h1 className="text-lg font-semibold">Review</h1>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
        {state.kind === "loading" && (
          <p className="text-muted-foreground">Loading...</p>
        )}

        {state.kind === "empty" && (
          <div className="flex flex-col items-center gap-4 text-center">
            <h2 className="text-xl font-semibold">No vocabulary words yet</h2>
            <p className="text-muted-foreground max-w-md">
              Add some words to your vocabulary first, then come back here to
              review them with spaced repetition.
            </p>
            <Button onClick={handleGoToVocabulary}>Go to Vocabulary</Button>
          </div>
        )}

        {state.kind === "caught-up" && (
          <div className="flex flex-col items-center gap-4 text-center">
            <h2 className="text-xl font-semibold">All caught up!</h2>
            <p className="text-muted-foreground max-w-md">
              No cards are due for review right now. You have{" "}
              {state.totalCount} word{state.totalCount !== 1 ? "s" : ""} in your
              vocabulary. Come back later when cards are due.
            </p>
            <Button variant="outline" onClick={handleDone}>
              Back to Dashboard
            </Button>
          </div>
        )}

        {state.kind === "reviewing" && (
          <>
            {isComplete(state.session) ? (
              <SessionSummary
                summary={getSummary(state.session)}
                onDone={handleDone}
              />
            ) : getCurrentCard(state.session) ? (
              <>
                <SessionProgress progress={getProgress(state.session)} />
                <Flashcard
                  card={getCurrentCard(state.session)!}
                  onReveal={handleReveal}
                  revealed={state.revealed}
                />
                {state.saveFailed && (
                  <p role="alert" className="text-sm text-destructive">
                    Could not save your rating. Try again by choosing a rating.
                  </p>
                )}
                {state.scheduleChanged && (
                  <div className="flex flex-col items-center gap-2">
                    <p role="alert" className="text-sm text-destructive">
                      This card changed in another tab. Refresh review to use the latest schedule.
                    </p>
                    <Button onClick={refreshReview}>Refresh review</Button>
                  </div>
                )}
                <RatingBar
                  card={getCurrentCard(state.session)!.srsCard}
                  onRate={handleRate}
                  visible={state.revealed && !state.scheduleChanged}
                />
              </>
            ) : null}
          </>
        )}
      </main>
    </>
  );
}
