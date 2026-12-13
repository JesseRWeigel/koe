"use client";

import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  LANGUAGES,
  LEVELS,
  SCENARIOS,
  type Language,
  type Level,
} from "@/lib/ai/system-prompts";

import { ChatHistory } from "@/components/chat/chat-history";
import type { Conversation } from "@/lib/chat/history";

interface ChatHeaderProps {
  language: Language;
  level: Level;
  scenario: string;
  isReplyPending: boolean;
  onLanguageChange: (language: Language) => void;
  onLevelChange: (level: Level) => void;
  onScenarioChange: (scenario: string) => void;
  onLoadConversation: (conv: Conversation) => void;
}

export function ChatHeader({
  language,
  level,
  scenario,
  isReplyPending,
  onLanguageChange,
  onLevelChange,
  onScenarioChange,
  onLoadConversation,
}: ChatHeaderProps) {
  const levels = LEVELS[language];

  return (
    <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger className="-ml-1 shrink-0" />
        <Separator orientation="vertical" className="mr-2 h-4" />
        <h1 className="text-lg font-semibold">Conversation Practice</h1>
      </div>
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
        <ChatHistory onLoadConversation={onLoadConversation} disabled={isReplyPending} />
        <Select disabled={isReplyPending} value={language} onValueChange={(val: string | null) => { if (val) onLanguageChange(val as Language); }}>
          <SelectTrigger size="sm" aria-label="Conversation language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map((lang) => (
              <SelectItem key={lang.value} value={lang.value}>
                {lang.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select disabled={isReplyPending} value={level} onValueChange={(val: string | null) => { if (val) onLevelChange(val as Level); }}>
          <SelectTrigger size="sm" aria-label="Conversation level">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {levels.map((l) => (
              <SelectItem key={l.value} value={l.value}>
                {l.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select disabled={isReplyPending} value={scenario} onValueChange={(val: string | null) => { if (val) onScenarioChange(val); }}>
          <SelectTrigger size="sm" aria-label="Conversation scenario">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SCENARIOS.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </header>
  );
}
