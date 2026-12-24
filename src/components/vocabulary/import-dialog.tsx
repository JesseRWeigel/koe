"use client";

import { useState, useCallback, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Upload, FileUp, CheckCircle } from "lucide-react";
import {
  parseAnkiExport,
  mapToVocabulary,
  type ImportedCard,
  type ImportMapping,
} from "@/lib/import";
import type { NewVocabularyItem } from "@/lib/vocabulary/store";
import { type LanguageCode, LANGUAGE_LIST } from "@/lib/languages";

const FIELD_OPTIONS = [
  { value: "skip", label: "Skip" },
  { value: "word", label: "Word" },
  { value: "reading", label: "Reading" },
  { value: "meaning", label: "Meaning" },
] as const;

interface ImportDialogProps {
  onImport: (items: NewVocabularyItem[]) => boolean;
  defaultLanguage?: LanguageCode;
}

export function ImportDialog({
  onImport,
  defaultLanguage = "ja",
}: ImportDialogProps) {
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState<ImportedCard[]>([]);
  const [columnMappings, setColumnMappings] = useState<string[]>([]);
  const [languageCode, setLanguageCode] = useState<LanguageCode>(
    defaultLanguage
  );
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [saveFailed, setSaveFailed] = useState(false);
  const [readStatus, setReadStatus] = useState<"idle" | "reading" | "error">("idle");
  const readRevision = useRef(0);

  const resetState = useCallback(() => {
    // Closing a dialog invalidates any outstanding file reads.
    readRevision.current += 1;
    setReadStatus("idle");
    setCards([]);
    setColumnMappings([]);
    setLanguageCode(defaultLanguage);
    setImportedCount(null);
    setSaveFailed(false);
    setFileName("");
  }, [defaultLanguage]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // A replacement must never leave the previous deck importable while its
    // read is pending, even when reads complete in a different order.
    const revision = ++readRevision.current;
    setReadStatus("reading");
    setCards([]);
    setColumnMappings([]);
    setImportedCount(null);
    setSaveFailed(false);
    setFileName(file.name);
    // Allow retrying the same file after a failed read.
    e.target.value = "";

    const reader = new FileReader();
    const fail = () => {
      if (revision === readRevision.current) setReadStatus("error");
    };
    reader.onerror = fail;
    reader.onabort = fail;
    reader.onload = (event) => {
      if (revision !== readRevision.current) return;
      try {
        const text = event.target?.result;
        if (typeof text !== "string") {
          fail();
          return;
        }
        const parsed = parseAnkiExport(text);
        const colCount = parsed[0]?.fields.length ?? 0;
        const mappings: string[] = new Array(colCount).fill("skip");
        if (colCount >= 1) mappings[0] = "word";
        if (colCount >= 2) mappings[1] = colCount === 2 ? "meaning" : "reading";
        if (colCount >= 3) mappings[2] = "meaning";
        setCards(parsed);
        setColumnMappings(mappings);
        setReadStatus("idle");
      } catch {
        fail();
      }
    };
    try {
      reader.readAsText(file);
    } catch {
      fail();
    }
  };

  const handleColumnMapping = (index: number, value: string | null) => {
    if (!value) return;
    setColumnMappings((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  };

  const buildMapping = (): ImportMapping | null => {
    const wordIdx = columnMappings.indexOf("word");
    const meaningIdx = columnMappings.indexOf("meaning");
    const readingIdx = columnMappings.indexOf("reading");

    if (wordIdx === -1 || meaningIdx === -1) return null;

    return {
      wordField: wordIdx,
      readingField: readingIdx === -1 ? null : readingIdx,
      meaningField: meaningIdx,
    };
  };

  const handleImport = () => {
    const mapping = buildMapping();
    if (!mapping || readStatus !== "idle") return;

    const items = mapToVocabulary(cards, mapping, languageCode);
    if (!onImport(items)) {
      setSaveFailed(true);
      return;
    }
    setSaveFailed(false);
    setImportedCount(items.length);
  };

  const mapping = buildMapping();
  const previewCards = cards.slice(0, 5);
  const columnCount = cards[0]?.fields.length ?? 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) setLanguageCode(defaultLanguage);
        else resetState();
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline">
            <Upload />
            Import
          </Button>
        }
      />
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import Vocabulary</DialogTitle>
          <DialogDescription>
            Import vocabulary from an Anki deck export (CSV/TSV file).
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          {/* File upload */}
          <div className="grid gap-2">
            <Label htmlFor="import-file">File</Label>
            <label
              htmlFor="import-file"
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-input px-4 py-3 text-sm text-muted-foreground transition-colors hover:border-foreground/30"
            >
              <FileUp className="size-4" />
              {fileName || "Choose a .csv, .tsv, or .txt file"}
              <input
                id="import-file"
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {/* Language selector */}
          <div className="grid gap-2">
            <Label htmlFor="import-language">Language</Label>
            <Select
              value={languageCode}
              onValueChange={(val: string | null) => {
                if (val) setLanguageCode(val as LanguageCode);
              }}
            >
              <SelectTrigger className="w-full" id="import-language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LANGUAGE_LIST.map((lang) => (
                  <SelectItem key={lang.code} value={lang.code}>
                    {lang.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Column mapping */}
          {cards.length > 0 && (
            <div className="grid gap-2">
              <Label>Column Mapping</Label>
              <div className="flex gap-2">
                {Array.from({ length: columnCount }, (_, i) => (
                  <div key={i} className="flex-1">
                    <Select
                      value={columnMappings[i] ?? "skip"}
                      onValueChange={(val: string | null) =>
                        handleColumnMapping(i, val)
                      }
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FIELD_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Preview */}
          {previewCards.length > 0 && (
            <div className="grid gap-2">
              <Label>
                Preview ({Math.min(5, cards.length)} of {cards.length} rows)
              </Label>
              <div className="overflow-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {Array.from({ length: columnCount }, (_, i) => (
                        <TableHead key={i}>
                          {columnMappings[i] === "skip"
                            ? `Column ${i + 1}`
                            : columnMappings[i]?.charAt(0).toUpperCase() +
                              columnMappings[i]?.slice(1)}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewCards.map((card, rowIdx) => (
                      <TableRow key={rowIdx}>
                        {card.fields.map((field, colIdx) => (
                          <TableCell key={colIdx} className="max-w-48 truncate">
                            {field}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {readStatus === "reading" && (
            <p role="status" className="text-sm text-muted-foreground">Reading file…</p>
          )}
          {readStatus === "error" && (
            <p role="alert" className="text-sm text-destructive">
              Could not read this file. Choose it again or select a different file.
            </p>
          )}

          {saveFailed && <p role="alert" className="text-sm text-destructive">
            Could not save these words. Try again.
          </p>}

          {/* Success message */}
          {importedCount !== null && (
            <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-400">
              <CheckCircle className="size-4" />
              Successfully imported {importedCount}{" "}
              {importedCount === 1 ? "word" : "words"}.
            </div>
          )}
        </div>

        <DialogFooter>
          {importedCount === null ? (
            <Button
              onClick={handleImport}
              disabled={readStatus !== "idle" || !mapping || cards.length === 0}
            >
              Import {cards.length > 0 ? `${cards.length} words` : ""}
            </Button>
          ) : (
            <Button
              onClick={() => {
                setOpen(false);
                resetState();
              }}
            >
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
