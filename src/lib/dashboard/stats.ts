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

function loadReviewStats(): ReviewStats {
  try {
    const raw = localStorage.getItem(REVIEW_STATS_KEY);
    if (!raw) return { correct: 0, total: 0 };
    return JSON.parse(raw) as ReviewStats;
  } catch {
    return { correct: 0, total: 0 };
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

function loadStreak(): StreakData {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (!raw) return { lastStudyDate: null, currentStreak: 0 };
    return JSON.parse(raw) as StreakData;
  } catch {
    return { lastStudyDate: null, currentStreak: 0 };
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

// In-memory cache loaded from localStorage
let reviewsCorrect = 0;
let reviewsTotal = 0;
let conversationCount: number | undefined = 0;
let lastStudyDate: string | null = null;
let currentStreak = 0;

function loadFromStorage(): void {
  conversationCount = loadConversationCount();
  const reviewStats = loadReviewStats();
  reviewsCorrect = reviewStats.correct;
  reviewsTotal = reviewStats.total;
  const streak = loadStreak();
  lastStudyDate = streak.lastStudyDate;
  currentStreak = streak.currentStreak;
}

// Initialize from localStorage
loadFromStorage();

export function resetStats(): void {
  loadFromStorage();
}

export function recordReview(correct: boolean): void {
  const next = { correct: reviewsCorrect + (correct ? 1 : 0), total: reviewsTotal + 1 };
  // Progress metrics are best effort; the reviewed card is already saved.
  // Only expose counts that were actually persisted.
  if (saveReviewStats(next)) {
    reviewsCorrect = next.correct;
    reviewsTotal = next.total;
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
  const today = new Date().toISOString().split("T")[0];
  if (lastStudyDate !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split("T")[0];

    const next = {
      lastStudyDate: today,
      currentStreak: lastStudyDate === yesterdayStr || lastStudyDate === null ? currentStreak + 1 : 1,
    };
    if (saveStreak(next)) {
      lastStudyDate = next.lastStudyDate;
      currentStreak = next.currentStreak;
    }
  }
}

export function getDashboardStats(languageCode?: string): DashboardStats {
  const words = getWords(languageCode);
  const wordsLearned = words.length;

  // Use the same active deck and due-time rule as the Review page.
  const dueToday = getDueVocabCards(words).length;

  const retention =
    reviewsTotal > 0
      ? Math.round((reviewsCorrect / reviewsTotal) * 10000) / 100
      : null;

  return {
    wordsLearned,
    dueToday,
    retention,
    conversations: conversationCount ?? 0,
    streakDays: currentStreak,
  };
}
