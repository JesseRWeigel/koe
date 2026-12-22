import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ImportDialog } from "./import-dialog";

afterEach(cleanup);

it("imports Japanese vocabulary from an Anki text export without treating headers as cards", async () => {
  const user = userEvent.setup();
  const onImport = vi.fn(() => true);
  const { container } = render(<ImportDialog onImport={onImport} defaultLanguage="ja" />);
  await user.click(screen.getByRole("button", { name: "Import" }));
  const input = document.querySelector<HTMLInputElement>("#import-file") ?? container.querySelector<HTMLInputElement>("#import-file");
  expect(input).not.toBeNull();
  await user.upload(input!, new File(["#separator:tab\n#html:false\n食べる\tたべる\tto eat\n飲む\tのむ\tto drink"], "Japanese.txt", { type: "text/plain" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Import 2 words" })).toBeEnabled());
  expect(screen.getByText("食べる")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Import 2 words" }));
  expect(onImport).toHaveBeenCalledWith([
    expect.objectContaining({ word: "食べる", reading: "たべる", meaning: "to eat", languageCode: "ja" }),
    expect.objectContaining({ word: "飲む", reading: "のむ", meaning: "to drink", languageCode: "ja" }),
  ]);
  expect(screen.getByText("Successfully imported 2 words.")).toBeVisible();
});
