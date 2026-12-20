"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createStudyBackup, MAX_STUDY_BACKUP_BYTES, previewStudyBackup } from "@/lib/study-backup/codec";

export function StudyBackup() {
  const [includeConversations, setIncludeConversations] = useState(false);
  const [notice, setNotice] = useState("");

  const [preview, setPreview] = useState("");
  const requestId = useRef(0);

  async function inspect(file: File) {
    const id = ++requestId.current;
    setPreview("Checking backup…");
    try {
      if (file.size > MAX_STUDY_BACKUP_BYTES) throw new Error("File is too large.");
      const raw = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const info = previewStudyBackup(raw);
      const show = (count: number | null) => count ?? "not included";
      if (id === requestId.current) {
        setPreview(`Valid Koe backup. Vocabulary: ${show(info.vocabulary)}. Review cards: ${show(info.reviewCards)}. Saved conversations: ${show(info.primaryConversationRecords)}. Legacy conversation records: ${show(info.legacyConversationRecords)}. No data was changed.`);
      }
    } catch {
      if (id === requestId.current) {
        setPreview("Could not preview the file. Choose a valid Koe backup no larger than 5 MiB. No data was changed.");
      }
    }
  }

  function download() {
    let url: string | undefined;
    let link: HTMLAnchorElement | undefined;
    try {
      const json = createStudyBackup(window.localStorage, { includeConversations });
      url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      link = document.createElement("a");
      link.href = url;
      link.download = "koe-study-data.json";
      document.body.append(link);
      link.click();
      setNotice("Download started. Keep the file somewhere private.");
    } catch (error) {
      setNotice(error instanceof Error && error.message === "No saved study data to export yet."
        ? error.message
        : "Could not prepare the download. No saved data was changed.");
    } finally {
      link?.remove();
      if (url) {
        const downloadUrl = url;
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 30_000);
      }
    }
  }

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle>Download study data</CardTitle>
      </CardHeader>
      <CardContent className="grid justify-items-start gap-4">
        <p className="text-muted-foreground text-sm">
          Save local vocabulary, review progress, streak and saved conversation count from this browser as a JSON file.
          Nothing is uploaded. This version cannot restore or sync the file.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0"
            checked={includeConversations}
            onChange={(event) => {
              setIncludeConversations(event.target.checked);
              setNotice("");
            }}
          />
          Also include saved conversation text
        </label>
        <p className="text-muted-foreground text-xs">
          The file is unencrypted and can contain personal text. Store or share it accordingly.
        </p>
        <Button type="button" variant="outline" onClick={download}>Download JSON</Button>
        <p role="status" className="text-sm">{notice}</p>
        <label className="grid gap-2 text-sm">
          Preview a Koe backup (read only)
          <input
            type="file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void inspect(file);
            }}
          />
        </label>
        <p role="status" className="text-sm">{preview}</p>
      </CardContent>
    </Card>
  );
}
