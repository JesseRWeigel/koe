"use client";

import { useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardAction,
} from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { EditWordDialog } from "./edit-word-dialog";
import type { VocabularyItem } from "@/lib/vocabulary/store";

interface WordCardProps {
  item: VocabularyItem;
  onEdit?: () => void;
  onDelete: (id: string) => boolean;
  onDeleted: () => void;
  afterDeleteFocus: RefObject<HTMLDivElement | null>;
}

export function WordCard({ item, onEdit, onDelete, onDeleted, afterDeleteFocus }: WordCardProps) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deleted = useRef(false);
  const savedSentences = item.languageCode === "ja" && Array.isArray(item.contextSentences)
    ? item.contextSentences.filter((sentence) => typeof sentence === "string" && sentence.trim())
    : [];

  const confirmDelete = () => {
    if (deleted.current) return;
    if (!onDelete(item.id)) {
      setDeleteFailed(true);
      return;
    }
    deleted.current = true;
    setDeleteOpen(false);
  };
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">
          <span className="text-lg">{item.word}</span>
          {item.reading && (
            <span className="text-sm text-muted-foreground">
              {item.reading}
            </span>
          )}
        </CardTitle>
        <CardAction>
          <div className="flex gap-1">
            {item.languageCode === "ja" && onEdit && (
              <EditWordDialog item={item} onSaved={onEdit} />
            )}
            <Dialog
              open={deleteOpen}
              onOpenChange={(open) => {
                if (open && deleted.current) return;
                if (open) setDeleteFailed(false);
                setDeleteOpen(open);
              }}
              onOpenChangeComplete={(open) => {
                // Keep the card mounted until the dialog can restore focus.
                if (!open && deleted.current) onDeleted();
              }}
            >
              <DialogTrigger
                render={<Button type="button" variant="ghost" size="icon-xs" aria-label="Delete word" />}
              >
                <Trash2 />
              </DialogTrigger>
              <DialogContent
                showCloseButton={false}
                initialFocus={cancelRef}
                finalFocus={() => deleted.current
                  ? afterDeleteFocus.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? true
                  : true}
              >
                <DialogHeader>
                  <DialogTitle>Delete saved word?</DialogTitle>
                  <DialogDescription className="[overflow-wrap:anywhere]">
                    <strong>{item.word}</strong> and its saved sentences will be removed from your vocabulary.
                  </DialogDescription>
                </DialogHeader>
                {deleteFailed && (
                  <p role="alert" className="text-sm text-destructive">
                    Could not delete this word. Try again, or cancel and reload Vocabulary.
                  </p>
                )}
                <DialogFooter className="flex-col">
                  <DialogClose render={<Button ref={cancelRef} type="button" variant="outline" />}>
                    Cancel
                  </DialogClose>
                  <Button type="button" variant="destructive" onClick={confirmDelete}>
                    Delete word
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-sm">{item.meaning}</p>
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary">{item.partOfSpeech}</Badge>
          {item.tags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
        {savedSentences.length > 0 && (
          <details className="text-sm">
            <summary className="min-h-9 cursor-pointer py-2 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
              Saved sentences ({savedSentences.length})
            </summary>
            <ul className="space-y-2 pl-4 list-disc [overflow-wrap:anywhere]">
              {savedSentences.map((sentence, index) => (
                <li key={`${index}:${sentence}`} lang="ja">{sentence}</li>
              ))}
            </ul>
          </details>
        )}
        {item.languageCode === "ja" && (
          <Link
            href={`/chat#practice=${encodeURIComponent(item.id)}`}
            className="inline-flex min-h-9 items-center text-sm font-medium underline underline-offset-4"
            aria-label={`Practice ${item.word} in Conversation`}
          >
            Practice in Conversation
          </Link>
        )}
        <p className="text-xs text-muted-foreground">
          Added{" "}
          <time dateTime={item.createdAt.toISOString()}>
            {item.createdAt.toLocaleDateString()}
          </time>
        </p>
      </CardContent>
    </Card>
  );
}
