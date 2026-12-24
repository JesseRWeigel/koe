import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/lib/context/language-context";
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

it("lets Japanese learners reopen every sentence captured from Reader without changing their deck", async () => {
  const item = seed();
  expect(saveReaderWord(item.word, "unused", "夕飯を食べる。", "ja")).toBe("saved");
  // Simulate a real re-open of the vocabulary screen from durable storage.
  resetStore();
  const original = localStorage.getItem("koe-vocabulary");
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  const summary = screen.getByText("Saved sentences (2)");
  const details = summary.closest("details")!;
  expect(details).not.toHaveAttribute("open");
  await user.click(summary);
  expect(details).toHaveAttribute("open");
  for (const sentence of ["朝ご飯を食べる。", "夕飯を食べる。"]) {
    const row = within(details).getByText(sentence);
    expect(row).toBeVisible();
    expect(row).toHaveAttribute("lang", "ja");
  }
  await user.click(summary);
  expect(details).not.toHaveAttribute("open");
  expect(localStorage.getItem("koe-vocabulary")).toBe(original);
});

it("does not offer empty sentence details or change other language cards", async () => {
  addWord({ ...entry, contextSentences: [], tags: [] });
  addWord({ ...entry, word: "comer", reading: null, languageCode: "es", contextSentences: ["Como una manzana."], tags: [] });
  addWord({ ...entry, word: "beber", reading: null, languageCode: "pt-BR", contextSentences: ["Bebo água."], tags: [] });
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  expect(screen.queryByText(/Saved sentences \(/)).not.toBeInTheDocument();
  await user.click(screen.getByRole("tab", { name: "All" }));
  expect(screen.getByText("comer")).toBeVisible();
  expect(screen.getByText("beber")).toBeVisible();
  expect(screen.queryByText(/Saved sentences \(/)).not.toBeInTheDocument();
  expect(screen.queryByText("Como una manzana.")).not.toBeInTheDocument();
  expect(screen.queryByText("Bebo água.")).not.toBeInTheDocument();
});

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

function VocabularyWithLanguageSwitch() {
  const { setLanguage } = useLanguage();
  return <>
    <button onClick={() => setLanguage("es")}>Study Spanish</button>
    <button onClick={() => setLanguage("ja")}>Study Japanese</button>
    <VocabularyList />
  </>;
}

it("defaults new Add Word drafts to the current vocabulary tab, including Japanese after another language", async () => {
  seed();
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyWithLanguageSwitch /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Study Spanish" }));
  expect(screen.getByRole("tab", { name: "Spanish" })).toHaveAttribute("aria-selected", "true");
  // Complete a Spanish session, then inspect the Japanese deck without
  // changing the global study language.
  await user.click(screen.getByRole("button", { name: "Add Word" }));
  const firstDialog = within(screen.getByRole("dialog"));
  fireEvent.change(firstDialog.getByLabelText(/Word \*/i), { target: { value: "leer" } });
  fireEvent.change(firstDialog.getByLabelText(/Meaning \*/i), { target: { value: "to read" } });
  await user.click(firstDialog.getByRole("button", { name: "Add Word" }));
  // A vocabulary tab is an explicit choice even when the global study language differs.
  await user.click(screen.getByRole("tab", { name: "Japanese" }));
  await user.click(screen.getByRole("button", { name: "Add Word" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/Word \*/i), { target: { value: "泳ぐ" } });
  fireEvent.change(dialog.getByLabelText("Reading"), { target: { value: "およぐ" } });
  fireEvent.change(dialog.getByLabelText(/Meaning \*/i), { target: { value: "to swim" } });
  await user.click(dialog.getByRole("button", { name: "Add Word" }));
  expect(JSON.parse(localStorage.getItem("koe-vocabulary")!)).toContainEqual(
    expect.objectContaining({ word: "泳ぐ", reading: "およぐ", languageCode: "ja" })
  );
});

it("uses the global study language for a fresh draft on the All vocabulary tab", async () => {
  seed();
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyWithLanguageSwitch /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Study Spanish" }));
  await user.click(screen.getByRole("tab", { name: "All" }));
  await user.click(screen.getByRole("button", { name: "Add Word" }));
  const allDialog = within(screen.getByRole("dialog"));
  fireEvent.change(allDialog.getByLabelText(/Word \*/i), { target: { value: "comer" } });
  fireEvent.change(allDialog.getByLabelText(/Meaning \*/i), { target: { value: "to eat" } });
  await user.click(allDialog.getByRole("button", { name: "Add Word" }));
  const saved = JSON.parse(localStorage.getItem("koe-vocabulary")!);
  expect(saved).toContainEqual(expect.objectContaining({ word: "comer", languageCode: "es", reading: null }));
});

it("defaults new Import sessions after switching to Japanese, keeping readings in that deck", async () => {
  seed();
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyWithLanguageSwitch /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Study Spanish" }));
  await user.click(screen.getByRole("button", { name: "Import" }));
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Study Japanese" }));
  await user.click(screen.getByRole("button", { name: "Import" }));
  const dialog = within(screen.getByRole("dialog"));
  await user.upload(dialog.getByLabelText(/choose a/i), new File(["泳ぐ\tおよぐ\tto swim"], "vocab.tsv"));
  await user.click(await dialog.findByRole("button", { name: "Import 1 words" }));
  const saved = JSON.parse(localStorage.getItem("koe-vocabulary")!);
  expect(saved).toContainEqual(expect.objectContaining({ word: "泳ぐ", reading: "およぐ", languageCode: "ja" }));
  expect(saved).not.toContainEqual(expect.objectContaining({ word: "泳ぐ", languageCode: "es" }));
});

it("preserves the language and contents of an unsaved Japanese draft when reopening on another tab", async () => {
  seed();
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyWithLanguageSwitch /></LanguageProvider>);
  await user.click(screen.getByRole("button", { name: "Add Word" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText(/Word \*/i), { target: { value: "読む" } });
  fireEvent.change(dialog.getByLabelText("Reading"), { target: { value: "よむ" } });
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Study Spanish" }));
  await user.click(screen.getByRole("button", { name: "Add Word" }));
  const reopened = within(screen.getByRole("dialog"));
  expect(reopened.getByLabelText(/Word \*/i)).toHaveValue("読む");
  expect(reopened.getByLabelText("Reading")).toHaveValue("よむ");
});

function publishExternalVocabulary(items: unknown[]) {
  const key = "koe-vocabulary";
  const oldValue = localStorage.getItem(key);
  const newValue = JSON.stringify(items);
  localStorage.setItem(key, newValue);
  fireEvent(window, new StorageEvent("storage", { key, oldValue, newValue, storageArea: localStorage }));
  return newValue;
}

it("shows cross-tab Reader saves and edits immediately without losing the current kana search or other languages", async () => {
  const original = seed();
  const spanish = addWord({ ...original, word: "comer", reading: null, languageCode: "es" });
  const portuguese = addWord({ ...original, word: "comer", reading: null, languageCode: "pt-BR" });
  const user = userEvent.setup();
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  await user.type(screen.getByPlaceholderText("Search words or meanings..."), "およぐ");
  expect(screen.queryByText("泳ぐ")).not.toBeInTheDocument();
  const swimmer = { ...original, id: "reader-from-other-tab", word: "泳ぐ", reading: "オヨグ", meaning: "to swim", contextSentences: ["海で泳ぐ。"] };
  const durable = publishExternalVocabulary([original, spanish, portuguese, swimmer]);
  expect(screen.getByText("泳ぐ")).toBeVisible();
  expect(screen.getByText("to swim")).toBeVisible();
  expect(screen.getByRole("tab", { name: "Japanese" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByPlaceholderText("Search words or meanings...")).toHaveValue("およぐ");
  expect(localStorage.getItem("koe-vocabulary")).toBe(durable);
  const edited = publishExternalVocabulary([original, spanish, portuguese, { ...swimmer, meaning: "to go swimming" }]);
  expect(screen.getByText("to go swimming")).toBeVisible();
  expect(localStorage.getItem("koe-vocabulary")).toBe(edited);
  publishExternalVocabulary([original, spanish, portuguese]);
  expect(screen.queryByText("泳ぐ")).not.toBeInTheDocument();
  await user.clear(screen.getByPlaceholderText("Search words or meanings..."));
  await user.click(screen.getByRole("tab", { name: "All" }));
  expect(screen.getAllByText("comer")).toHaveLength(2);
});

it("refreshes a reopened deck after another tab wrote while it was unmounted", () => {
  const original = seed();
  const first = render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  first.unmount();
  const external = { ...original, id: "reader-offscreen", word: "読む", reading: "よむ" };
  const durable = JSON.stringify([original, external]);
  localStorage.setItem("koe-vocabulary", durable);
  render(<LanguageProvider><VocabularyList /></LanguageProvider>);
  expect(screen.getByText("読む")).toBeVisible();
  expect(localStorage.getItem("koe-vocabulary")).toBe(durable);
});

it("retains an open Japanese edit draft and rejects a conflicting external edit", async () => {
  const original = seed();
  const { user, dialog } = await openEdit();
  await user.clear(dialog.getByLabelText("Meaning"));
  await user.type(dialog.getByLabelText("Meaning"), "my unsaved draft");
  const durable = publishExternalVocabulary([{ ...original, meaning: "other tab edit" }]);
  expect(dialog.getByLabelText("Meaning")).toHaveValue("my unsaved draft");
  await user.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(dialog.getByRole("alert")).toHaveTextContent(/changed in another tab/i);
  expect(dialog.getByLabelText("Meaning")).toHaveValue("my unsaved draft");
  expect(localStorage.getItem("koe-vocabulary")).toBe(durable);
});

