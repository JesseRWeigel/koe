import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/lib/context/language-context";
import userEvent from "@testing-library/user-event";
import { WritingEditor } from "./writing-editor";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function openEditor() {
  render(
    <LanguageProvider>
      <WritingEditor onCorrection={vi.fn()} />
    </LanguageProvider>,
  );
  return {
    input: screen.getByRole("textbox", { name: "Write in Japanese" }),
    prompt: screen.getByRole("button", { name: "Describe your day today" }),
    check: screen.getByRole("button", { name: "Check My Writing" }),
  };
}

it("shows a Japanese writing prompt without making the English cue a draft", () => {
  const { input, prompt, check } = openEditor();

  fireEvent.click(prompt);

  expect(input).toHaveValue("");
  expect(check).toBeDisabled();
  expect(prompt).toHaveAttribute("aria-pressed", "true");
  expect(input).toHaveAccessibleDescription("Prompt: Describe your day today");
  expect(input).toHaveFocus();
});

it("counts Japanese characters without claiming an unsegmented word count", () => {
  const { input } = openEditor();
  const draft = "今日は公園で本を読みました。";
  fireEvent.change(input, { target: { value: draft } });

  expect(screen.getByText(draft.length + " characters")).toBeVisible();
  expect(screen.queryByText(/^\d+ words$/)).not.toBeInTheDocument();
});

it("keeps an existing Japanese draft intact and submits only what the learner wrote", async () => {
  const fetchWriting = vi.fn().mockResolvedValue({ ok: false });
  vi.stubGlobal("fetch", fetchWriting);
  const { input, prompt, check } = openEditor();
  fireEvent.change(input, { target: { value: "今日は図書館へ行きました。" } });

  fireEvent.click(prompt);

  expect(input).toHaveValue("今日は図書館へ行きました。");
  fireEvent.click(screen.getByRole("button", { name: "Write about your favorite food" }));
  expect(input).toHaveAccessibleDescription("Prompt: Write about your favorite food");
  expect(prompt).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(check);
  expect(fetchWriting).toHaveBeenCalledOnce();
  expect(JSON.parse(fetchWriting.mock.calls[0][1].body)).toEqual({
    text: "今日は図書館へ行きました。",
    language: "ja",
    level: "N5",
  });
  await screen.findByRole("alert");
});

it.each([["es", "Spanish"], ["pt-BR", "Portuguese"]])(
  "preserves the existing writing-prompt behavior for %s",
  (code, label) => {
    localStorage.setItem("koe-language", code);
    render(
      <LanguageProvider>
        <WritingEditor onCorrection={vi.fn()} />
      </LanguageProvider>,
    );
    const prompt = screen.getByRole("button", { name: "Describe your day today" });

    fireEvent.click(prompt);

    expect(screen.getByRole("textbox", { name: `Write in ${label}` }))
      .toHaveValue("Describe your day today");
    expect(prompt).not.toHaveAttribute("aria-pressed");
    expect(screen.getByText("4 words")).toBeVisible();
  },
);

function SwitchToJapanese() {
  const { setLanguage } = useLanguage();
  return <button onClick={() => setLanguage("ja")}>Use Japanese in sidebar</button>;
}

it("uses JLPT when switching to Japanese from a previously selected CEFR writing level", async () => {
  localStorage.setItem("koe-language", "es");
  const fetchWriting = vi.fn().mockResolvedValue({ ok: false });
  vi.stubGlobal("fetch", fetchWriting);
  const user = userEvent.setup();

  render(<LanguageProvider><SwitchToJapanese /><WritingEditor onCorrection={vi.fn()} /></LanguageProvider>);

  const level = screen.getAllByRole("combobox")[1];
  await user.click(level);
  await user.click(await screen.findByRole("option", { name: "B2 (Upper Intermediate)" }));
  await user.click(screen.getByRole("button", { name: "Use Japanese in sidebar" }));
  await user.type(screen.getByRole("textbox", { name: "Write in Japanese" }), "日本語を書きました。");
  await user.click(screen.getByRole("button", { name: "Check My Writing" }));

  expect(fetchWriting).toHaveBeenCalledOnce();
  expect(JSON.parse(fetchWriting.mock.calls[0][1].body)).toEqual({
    text: "日本語を書きました。",
    language: "ja",
    level: "N5",
  });
  expect(level).toHaveTextContent(/^N5/);
});
