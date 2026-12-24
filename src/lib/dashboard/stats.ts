import { getWords } from "@/lib/vocabulary/store";
import { getDueVocabCards } from "@/lib/srs/srs-storage";
import {
  loadConversationCount,
  saveConversationCount,
} from "@/lib/conversation-storage";

export interface DashboardStats {
  wordsLearned: number;
  dueToday: number;
  retention: number | null; // percentage, null if no reviews yet
  conversations: number;
  streakDays: number;
}

const REVIEW_STATS_KEY = "koe-review-stats";
const STREAK_KEY = "koe-streak";

interface ReviewStats {
  correct: number;
  total: number;
}

interface StreakData {
  lastStudyDate: string | null;
  currentStreak: number;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// A failed read or invalid payload is not equivalent to an empty store.
// Never overwrite unreadable metrics with a new zero-based counter.
function loadReviewStats(): ReviewStats | undefined {
  try {
    const raw = localStorage.getItem(REVIEW_STATS_KEY);
    if (raw === null) return { correct: 0, total: 0 };
    const stats = JSON.parse(raw);
    if (!stats || !isCount(stats.correct) || !isCount(stats.total) || stats.correct > stats.total) return undefined;
    return { correct: stats.correct, total: stats.total };
  } catch {
    return undefined;
  }
}

function saveReviewStats(stats: ReviewStats): boolean {
  try {
    localStorage.setItem(REVIEW_STATS_KEY, JSON.stringify(stats));
    return true;
  } catch {
    return false;
  }
}

function loadStreak(): StreakData | undefined {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (raw === null) return { lastStudyDate: null, currentStreak: 0 };
    const streak = JSON.parse(raw);
    if (!streak || !isCount(streak.currentStreak)) return undefined;
    const date = streak.lastStudyDate;
    if (date !== null && (
      typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date
    )) return undefined;
    return { lastStudyDate: date, currentStreak: streak.currentStreak };
  } catch {
    return undefined;
  }
}

function saveStreak(data: StreakData): boolean {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

// Conversation history has its own legacy migration; review metrics and
// streaks read the durable store each time rather than overwriting another tab.
let conversationCount = loadConversationCount();

export function resetStats(): void {
  conversationCount = loadConversationCount();
}

export function recordReview(correct: boolean): void {
  const stats = loadReviewStats();
  if (stats && stats.total < Number.MAX_SAFE_INTEGER) {
    // Progress metrics are best effort; the reviewed card is already saved.
    saveReviewStats({ correct: stats.correct + (correct ? 1 : 0), total: stats.total + 1 });
  }
  updateStreak();
}

export function recordConversation(): void {
  if (conversationCount === undefined) {
    conversationCount = loadConversationCount();
    if (conversationCount === undefined) return;
  }
  conversationCount++;
  saveConversationCount(conversationCount);
  updateStreak();
}

function updateStreak(): void {
  const streak = loadStreak();
  if (!streak) return;
  const { lastStudyDate, currentStreak } = streak;
  const today = new Date().toISOString().split("T")[0];
  if (lastStudyDate !== today) {
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayStr = yesterday.toISOString().split("T")[0];

    saveStreak({
      lastStudyDate: today,
      currentStreak: lastStudyDate === yesterdayStr || lastStudyDate === null ? Math.min(Number.MAX_SAFE_INTEGER, currentStreak + 1) : 1,
    });
  }
}

export function getDashboardStats(languageCode?: string): DashboardStats {
  const words = getWords(languageCode);
  const wordsLearned = words.length;

  // Use the same active deck and due-time rule as the Review page.
  const dueToday = getDueVocabCards(words).length;

  const reviewStats = loadReviewStats();
  const retention =
    reviewStats && reviewStats.total > 0
      ? Math.round((reviewStats.correct / reviewStats.total) * 10000) / 100
      : null;

  return {
    wordsLearned,
    dueToday,
    retention,
    conversations: conversationCount ?? 0,
    streakDays: loadStreak()?.currentStreak ?? 0,
  };
}
