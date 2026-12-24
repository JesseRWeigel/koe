"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { Search, BookOpen } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { WordCard } from "./word-card";
import { AddWordDialog } from "./add-word-dialog";
import { ImportDialog } from "./import-dialog";
import {
  addVocabularyItems,
  getWords,
  deleteWord,
  searchWords,
  subscribeToVocabularyChanges,
  type NewVocabularyItem,
} from "@/lib/vocabulary/store";
import { type LanguageCode, LANGUAGE_LIST } from "@/lib/languages";
import { useLanguage } from "@/lib/context/language-context";
import { useBrowserReady } from "@/lib/context/use-browser-ready";
import { getSeedVocabulary } from "@/lib/vocabulary/seed";

export function VocabularyList() {
  const { language: activeLanguage } = useLanguage();
  const ready = useBrowserReady();
  const [query, setQuery] = useState("");
  const [activeTab, setActiveTab] = useState<string>(activeLanguage);
  const [revision, setRevision] = useState(0);
  const tabsRef = useRef<HTMLDivElement>(null);

  // When the global language changes, switch the active tab to match
  useEffect(() => {
    setActiveTab(activeLanguage);
  }, [activeLanguage]);

  // Refresh from durable storage on mount and cross-tab changes. Local
  // writes still use the explicit callbacks so deletion focus is restored
  // before a card is removed.
  useEffect(() => subscribeToVocabularyChanges(() => setRevision((r) => r + 1)), []);

  // Auto-seed vocabulary for languages that have seed data
  useEffect(() => {
    const seedWords = getSeedVocabulary(activeLanguage);
    if (seedWords.length > 0 && getWords(activeLanguage).length === 0) {
      if (addVocabularyItems(seedWords, activeLanguage)) {
        setRevision((r) => r + 1);
      }
    }
  }, [activeLanguage]);

  const VOCAB_TABS = [
    { value: "all", label: "All" },
    ...LANGUAGE_LIST.map((l) => ({ value: l.code, label: l.label })),
  ];

  const languageFilter =
    activeTab === "all" ? undefined : (activeTab as LanguageCode);

  const dialogLanguage = languageFilter ?? activeLanguage;

  const words = useMemo(() => {
    // revision is used to trigger re-computation
    void revision;
    if (!ready) return [];
    if (query.trim()) {
      return searchWords(query, languageFilter);
    }
    return getWords(languageFilter);
  }, [ready, query, languageFilter, revision]);

  const handleAdd = (item: NewVocabularyItem) => {
    return handleImport([item]);
  };

  const handleImport = (items: NewVocabularyItem[]) => {
    if (!addVocabularyItems(items)) return false;
    setRevision((r) => r + 1);
    return true;
  };

  const refreshWords = () => setRevision((r) => r + 1);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search words or meanings..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <ImportDialog
          onImport={handleImport}
          defaultLanguage={dialogLanguage}
        />
        <AddWordDialog
          onAdd={handleAdd}
          defaultLanguage={dialogLanguage}
        />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList ref={tabsRef}>
          {VOCAB_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {VOCAB_TABS.map((tab) => (
          <TabsContent key={tab.value} value={tab.value}>
            {words.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                <BookOpen className="size-12 text-muted-foreground/50" />
                <div>
                  <p className="text-lg font-medium text-muted-foreground">
                    No words yet
                  </p>
                  <p className="text-sm text-muted-foreground/70">
                    {query
                      ? "No words match your search."
                      : "Add your first vocabulary word to get started."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {words.map((word) => (
                  <WordCard
                    key={word.id}
                    item={word}
                    onEdit={refreshWords}
                    onDelete={deleteWord}
                    onDeleted={refreshWords}
                    afterDeleteFocus={tabsRef}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>

      {words.length > 0 && (
        <p className="text-xs text-muted-foreground">
          <span className="font-mono">{words.length}</span>{" "}
          {words.length === 1 ? "word" : "words"}
        </p>
      )}
    </div>
  );
}

