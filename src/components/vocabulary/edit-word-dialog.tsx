"use client";

import { useId, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { editJapaneseWord, type VocabularyItem } from "@/lib/vocabulary/store";

const errors = {
  invalid: "Enter a word and a meaning before saving.",
  changed: "This word changed in another tab. Reload Vocabulary before editing it again.",
  unavailable: "Could not save the changes in this browser. Try again.",
};

export function EditWordDialog({ item, onSaved }: {
  item: VocabularyItem;
  onSaved: () => void;
}) {
  const baseId = useId();
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState(item);
  const [word, setWord] = useState("");
  const [reading, setReading] = useState("");
  const [meaning, setMeaning] = useState("");
  const [error, setError] = useState<keyof typeof errors>();

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (next) {
        setOriginal(item);
        setWord(item.word);
        setReading(item.reading ?? "");
        setMeaning(item.meaning);
        setError(undefined);
      }
      setOpen(next);
    }}>
      <DialogTrigger
        render={<Button type="button" variant="ghost" size="icon-xs" aria-label="Edit word" />}
      >
        <Pencil />
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={(event) => {
          event.preventDefault();
          const result = editJapaneseWord(original.id, original, { word, reading, meaning });
          if (result !== "saved") {
            setError(result);
            return;
          }
          setOpen(false);
          onSaved();
        }}>
          <DialogHeader>
            <DialogTitle>Edit Japanese word</DialogTitle>
            <DialogDescription>Your saved sentences and review schedule will stay with this word.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-4">
            <Label htmlFor={`${baseId}-word`}>Word</Label>
            <Input id={`${baseId}-word`} lang="ja" required value={word} onChange={(event) => setWord(event.target.value)} />
            <Label htmlFor={`${baseId}-reading`}>Reading</Label>
            <Input id={`${baseId}-reading`} lang="ja" value={reading} onChange={(event) => setReading(event.target.value)} />
            <Label htmlFor={`${baseId}-meaning`}>Meaning</Label>
            <Input id={`${baseId}-meaning`} required value={meaning} onChange={(event) => setMeaning(event.target.value)} />
            {error && <p role="alert" className="text-sm text-destructive">{errors[error]}</p>}
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit">Save changes</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
