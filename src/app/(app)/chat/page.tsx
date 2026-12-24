"use client";

import { useState, useCallback, useRef, useMemo, useEffect, useSyncExternalStore } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { UIMessage } from "ai";
import { ChatHeader } from "@/components/chat/chat-header";
import { ChatMessages } from "@/components/chat/chat-messages";
import { ChatInput } from "@/components/chat/chat-input";
import { LEVELS, type Language, type Level } from "@/lib/ai/system-prompts";
import {
  getStoredConversationLanguage,
  saveConversation,
  type Conversation,
} from "@/lib/chat/history";
import { recordConversation } from "@/lib/dashboard/stats";
import { useLanguage } from "@/lib/context/language-context";
import { codeToLanguage, languageToCode } from "@/lib/languages";

import { getStoredWord, subscribeToVocabularyChanges } from "@/lib/vocabulary/store";

// This is a local reference to a saved word; the prompt is never sent on mount.
function readPracticeWord(): string | null {
  const id = new URLSearchParams(window.location.hash.slice(1)).get("practice");
  const item = id ? getStoredWord(id) : undefined;
  return item?.languageCode === "ja" ? item.word : null;
}

function subscribeToPracticeWord(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  const unsubscribeVocabulary = subscribeToVocabularyChanges(onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    unsubscribeVocabulary();
  };
}

function extractText(message: UIMessage): string {
  return (
    message.parts
      ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join("") ?? ""
  );
}

export default function ChatPage() {
  const { language: langCode, setLanguage: setLangCode } = useLanguage();
  // The sidebar sets the default for a new chat, not the language of an
  // existing transcript. Keep the current chat's header, request and history aligned.
  const [conversationLanguage, setConversationLanguage] = useState<Language | null>(null);
  const [practiceDismissed, setPracticeDismissed] = useState(false);
  const selectedPracticeWord = useSyncExternalStore(
    subscribeToPracticeWord,
    readPracticeWord,
    () => null,
  );
  const practiceWord = practiceDismissed ? null : selectedPracticeWord;
  const preferredLanguage = codeToLanguage(langCode);
  const language = conversationLanguage ?? (practiceWord ? "japanese" : preferredLanguage);
  const [selectedLevel, setLevel] = useState<Level | null>(null);
  const levels = LEVELS[language];
  const level = levels.find(({ value }) => value === selectedLevel)?.value ?? levels[0].value;
  const [scenario, setScenario] = useState("free");
  const [conversationId, setConversationId] = useState(() => crypto.randomUUID());
  const [conversationStartedAt, setConversationStartedAt] = useState(() => new Date());

  const settingsRef = useRef({ language, level, scenario });
  settingsRef.current = { language, level, scenario };

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => settingsRef.current,
      }),
    []
  );

  const { messages, sendMessage, status, setMessages } = useChat({
    transport,
  });

  // Auto-save conversation whenever messages change (and there are messages)
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    if (messages.length === 0) return;

    const conv: Conversation = {
      id: conversationId,
      language,
      level,
      startedAt: conversationStartedAt,
      messages: messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          text: extractText(m),
        })),
    };
    saveConversation(conv);
  }, [messages, conversationId, language, level, conversationStartedAt]);

  // Save current conversation before unloading the page
  useEffect(() => {
    const handleBeforeUnload = () => {
      const currentMessages = messagesRef.current;
      if (currentMessages.length === 0) return;
      saveConversation({
        id: conversationId,
        language,
        level,
        startedAt: conversationStartedAt,
        messages: currentMessages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => ({
            role: m.role as "user" | "assistant",
            text: extractText(m),
          })),
      });
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [conversationId, language, level, conversationStartedAt]);

  const startNewConversation = useCallback(() => {
    setConversationId(crypto.randomUUID());
    setConversationStartedAt(new Date());
    setMessages([]);
    hasRecordedConversation.current = false;
  }, [setMessages]);

  const handleLanguageChange = useCallback(
    (newLanguage: Language) => {
      setPracticeDismissed(true);
      setLangCode(languageToCode(newLanguage));
      setConversationLanguage(null);
      setLevel(null);
      startNewConversation();
    },
    [startNewConversation, setLangCode]
  );

  const handleLoadConversation = useCallback(
    (conv: Conversation) => {
      const storedLanguage = getStoredConversationLanguage(conv.language);
      if (!storedLanguage) return;

      // Save current conversation before loading another
      if (messagesRef.current.length > 0) {
        saveConversation({
          id: conversationId,
          language,
          level,
          startedAt: conversationStartedAt,
          messages: messagesRef.current
            .filter((m) => m.role === "user" || m.role === "assistant")
            .map((m) => ({
              role: m.role as "user" | "assistant",
              text: extractText(m),
            })),
        });
      }

      setPracticeDismissed(true);
      setConversationId(conv.id);
      setConversationStartedAt(conv.startedAt);
      setLangCode(languageToCode(storedLanguage));
      setConversationLanguage(storedLanguage);
      setLevel(conv.level as Level);
      setMessages(
        conv.messages.map((m, i) => ({
          id: `${conv.id}-${i}`,
          role: m.role,
          parts: [{ type: "text" as const, text: m.text }],
          createdAt: conv.startedAt,
        }))
      );
    },
    [conversationId, language, level, conversationStartedAt, setMessages, setLangCode]
  );

  const hasRecordedConversation = useRef(false);

  const handleSend = useCallback(
    (text: string) => {
      setConversationLanguage(language);
      if (!hasRecordedConversation.current) {
        recordConversation();
        hasRecordedConversation.current = true;
      }
      sendMessage({ text });
    },
    [language, sendMessage]
  );

  const isReplyPending = status === "streaming" || status === "submitted";

  return (
    <div className="flex h-full flex-col">
      <ChatHeader
        language={language}
        level={level}
        scenario={scenario}
        isReplyPending={isReplyPending}
        onLanguageChange={handleLanguageChange}
        onLevelChange={setLevel}
        onScenarioChange={setScenario}
        onLoadConversation={handleLoadConversation}
      />
      {language !== preferredLanguage && (
        <p className="text-muted-foreground px-4 py-2 text-sm">
          Use the conversation language menu to start a new chat in your preferred language.
        </p>
      )}
      <ChatMessages messages={messages} status={status} />
      <ChatInput onSend={handleSend} disabled={isReplyPending} practiceWord={practiceWord} />
    </div>
  );
}
