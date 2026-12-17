import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import { addWord, editJapaneseWord, getWord, resetStore, saveReaderWord } from "@/lib/vocabulary/store";
import { createNewCard } from "@/lib/srs";
import { getDueVocabCards, updateSrsCardState } from "@/lib/srs/srs-storage";
import { VocabularyList } from "./vocabulary-list";

const entry = {
  word: "食べる",
  reading: "たべろ",
  meaning: "to drink",
  partOfSpeech: "verb",
  languageCode: "ja",
  contextSentences: ["朝ご飯を食べる。"],
  tags: ["food"],
} as const;

beforeEach(() => {
  localStorage.clear();
  resetStore();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function seed() {
  return addWord({ ...entry, contextSentences: [...entry.contextSentences], tags: [...entry.tags] });
}

async function openEdit() {
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Edit word" }));
  return { user, dialog: within(screen.getByRole("dialog")) };
}

it("edits a Japanese word’s reading and meaning without losing its saved sentence or review schedule", async () => {
  const item = seed();
  const foreign = addWord({ ...item, word: "comer", languageCode: "es" });
  updateSrsCardState(item.id, { ...createNewCard(), due: new Date("2099-01-01T00:00:00Z") });
  const { user, dialog } = await openEdit();
  expect(dialog.getByLabelText("Reading")).toHaveValue("たべろ");
  await user.clear(dialog.getByLabelText("Reading"));
  await user.type(dialog.getByLabelText("Reading"), "たべる");
  await user.clear(dialog.getByLabelText("Meaning"));
  await user.type(dialog.getByLabelText("Meaning"), " to eat ");
  await user.click(dialog.getByRole("button", { name: "Save changes" }));

  expect(screen.getByText("to eat")).toBeVisible();
  resetStore();
  const saved = getWord(item.id);
  expect(saved).toEqual({ ...item, reading: "たべる", meaning: "to eat" });
  expect(getWord(foreign.id)).toEqual(foreign);
  expect(getDueVocabCards([saved!])).toEqual([]);
});

it("keeps the draft and the original word when storage rejects the save, then allows a retry", async () => {
  const item = seed();
  const { user, dialog } = await openEdit();
  await user.clear(dialog.getByLabelText("Meaning"));
  await user.type(dialog.getByLabelText("Meaning"), "to eat");
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
  const save = dialog.getByRole("button", { name: "Save changes" });
  await user.click(save);
  expect(dialog.getByRole("alert")).toHaveTextContent(/try again/i);
  expect(dialog.getByLabelText("Meaning")).toHaveValue("to eat");
  expect(getWord(item.id)).toEqual(item);
  await user.click(save);
  resetStore();
  expect(getWord(item.id)?.meaning).toBe("to eat");
});

it("keeps a sentence saved after the dialog opened", async () => {
  const item = seed();
  const { user, dialog } = await openEdit();
  expect(saveReaderWord(item.word, "unused", "夕飯を食べる。", "ja")).toBe("saved");
  await user.clear(dialog.getByLabelText("Meaning"));
  await user.type(dialog.getByLabelText("Meaning"), "to eat");
  await user.click(dialog.getByRole("button", { name: "Save changes" }));
  resetStore();
  expect(getWord(item.id)).toEqual({
    ...item, meaning: "to eat", contextSentences: ["朝ご飯を食べる。", "夕飯を食べる。"],
  });
});

it("does not replace a newer edit made after the dialog opened", async () => {
  const item = seed();
  const { user, dialog } = await openEdit();
  expect(editJapaneseWord(item.id, item, { ...item, meaning: "to have a meal" })).toBe("saved");
  await user.clear(dialog.getByLabelText("Meaning"));
  await user.type(dialog.getByLabelText("Meaning"), "to eat");
  await user.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(dialog.getByRole("alert")).toHaveTextContent(/changed in another tab/i);
  expect(dialog.getByLabelText("Meaning")).toHaveValue("to eat");
  resetStore();
  expect(getWord(item.id)?.meaning).toBe("to have a meal");
});

it("does not write an unrelated language, nonexistent id, or ambiguous id", () => {
  const item = seed();
  const unrelated = addWord({ ...item, word: "comer", languageCode: "es" });
  const storageKey = "koe-vocabulary";
  const original = localStorage.getItem(storageKey)!;
  const draft = { word: "食べる", reading: "たべる", meaning: "to eat" };
  expect(editJapaneseWord(unrelated.id, unrelated, draft)).toBe("changed");
  expect(editJapaneseWord("unknown-id", item, draft)).toBe("changed");
  expect(localStorage.getItem(storageKey)).toBe(original);

  const ambiguous = JSON.stringify([...JSON.parse(original), { ...unrelated, id: item.id }]);
  localStorage.setItem(storageKey, ambiguous);
  expect(editJapaneseWord(item.id, item, draft)).toBe("changed");
  expect(localStorage.getItem(storageKey)).toBe(ambiguous);
});

it("discards an unsaved draft on cancel", async () => {
  const item = seed();
  const { user, dialog } = await openEdit();
  await user.clear(dialog.getByLabelText("Meaning"));
  await user.type(dialog.getByLabelText("Meaning"), "to eat");
  await user.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(screen.getByRole("button", { name: "Edit word" })).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Edit word" }));
  expect(screen.getByLabelText("Meaning")).toHaveValue(item.meaning);
  resetStore();
  expect(getWord(item.id)).toEqual(item);
});

async function openAdd() {
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Add Word" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.type(dialog.getByLabelText(/Word \*/i), "走る");
  await user.type(dialog.getByLabelText(/Meaning \*/i), "to run");
  return { user, dialog };
}

it("keeps a newer vocabulary entry written by another tab when adding a Japanese word", async () => {
  const old = seed();
  const { user, dialog } = await openAdd();
  const key = "koe-vocabulary";
  const external = { ...old, id: "from-another-tab", word: "泳ぐ", meaning: "to swim" };
  localStorage.setItem(key, JSON.stringify([old, external]));
  await user.click(dialog.getByRole("button", { name: "Add Word" }));
  expect(JSON.parse(localStorage.getItem(key)!).map((item: { word: string }) => item.word))
    .toEqual(["食べる", "泳ぐ", "走る"]);
});

it("retains an unsaved Japanese Add Word draft and retries without adding duplicates", async () => {
  seed();
  const { user, dialog } = await openAdd();
  const key = "koe-vocabulary";
  const original = localStorage.getItem(key);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
  const save = dialog.getByRole("button", { name: "Add Word" });
  await user.click(save);
  expect(dialog.getByRole("alert")).toHaveTextContent(/try again/i);
  expect(dialog.getByLabelText(/Word \*/i)).toHaveValue("走る");
  expect(localStorage.getItem(key)).toBe(original);
  await user.click(save);
  expect(JSON.parse(localStorage.getItem(key)!).map((item: { word: string }) => item.word))
    .toEqual(["食べる", "走る"]);
});

it("does not claim a Japanese Anki import succeeded after a failed write, and retries the whole batch", async () => {
  const old = seed();
  const key = "koe-vocabulary";
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Import" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.upload(dialog.getByLabelText(/choose a/i), new File(["泳ぐ\tto swim\n走る\tto run"], "vocab.tsv"));
  const importButton = await dialog.findByRole("button", { name: "Import 2 words" });
  const external = { ...old, id: "from-another-tab", word: "読む", meaning: "to read" };
  const original = JSON.stringify([old, external]);
  localStorage.setItem(key, original);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
  await user.click(importButton);
  expect(dialog.getByRole("alert")).toHaveTextContent(/try again/i);
  expect(dialog.queryByText(/successfully imported/i)).not.toBeInTheDocument();
  expect(localStorage.getItem(key)).toBe(original);
  await user.click(importButton);
  expect(dialog.getByText(/successfully imported 2 words/i)).toBeVisible();
  expect(JSON.parse(localStorage.getItem(key)!).map((item: { word: string }) => item.word))
    .toEqual(["食べる", "読む", "泳ぐ", "走る"]);
});

it("keeps a saved Japanese word until the user confirms its removal", async () => {
  const item = seed();
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  const trigger = screen.getByRole("button", { name: "Delete word" });

  await user.click(trigger);
  expect(getWord(item.id)).toEqual(item);
  let dialog = within(screen.getByRole("dialog", { name: "Delete saved word?" }));
  expect(dialog.getByText(item.word)).toBeVisible();
  await waitFor(() => expect(dialog.getByRole("button", { name: "Cancel" })).toHaveFocus());
  await user.keyboard("{Escape}");
  await waitFor(() => expect(trigger).toHaveFocus());
  resetStore();
  expect(getWord(item.id)).toEqual(item);

  await user.click(trigger);
  await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(getWord(item.id)).toEqual(item);
  await user.click(trigger);
  dialog = within(screen.getByRole("dialog", { name: "Delete saved word?" }));
  await user.click(dialog.getByRole("button", { name: "Delete word" }));
  expect(getWord(item.id)).toBeUndefined();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("tab", { name: "Japanese" })).toHaveFocus());
  resetStore();
  expect(getWord(item.id)).toBeUndefined();
});

it("keeps the confirmation open if the browser cannot delete a Japanese word, then lets the user retry", async () => {
  const item = seed();
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Delete word" }));
  const dialog = within(screen.getByRole("dialog", { name: "Delete saved word?" }));
  const remove = dialog.getByRole("button", { name: "Delete word" });
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new DOMException("Storage rejected write", "QuotaExceededError");
  });
  await user.click(remove);
  expect(dialog.getByRole("alert")).toHaveTextContent(/could not delete/i);
  expect(getWord(item.id)).toEqual(item);
  await user.click(remove);
  expect(getWord(item.id)).toBeUndefined();
});
