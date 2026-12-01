import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider, useLanguage } from "@/lib/context/language-context";
import ReadPage from "./page";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

function ExternalLanguageSwitch() {
  const { language, setLanguage } = useLanguage();
  return <button onClick={() => setLanguage("ja")}>Switch from {language} to Japanese</button>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it.each(["es", "pt-BR", "fr"])("uses the correct level when restoring %s and switching back to Japanese", async (language) => {
  localStorage.setItem("koe-language", language);
  const fetchMock = vi.fn(async () => new Response("A sample passage"));
  vi.stubGlobal("fetch", fetchMock);

  render(
    <LanguageProvider>
      <ExternalLanguageSwitch />
      <ReadPage />
    </LanguageProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Daily Life" }));
  await screen.findByRole("button", { name: "Choose a different topic" });
  expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/content", expect.objectContaining({
    body: JSON.stringify({ language, level: "A1", topic: "Daily Life" }),
  }));

  fireEvent.click(screen.getByRole("button", { name: `Switch from ${language} to Japanese` }));
  fireEvent.click(screen.getByRole("button", { name: "New Passage" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/content", expect.objectContaining({
    body: JSON.stringify({ language: "ja", level: "N5", topic: "Daily Life" }),
  }));
  await screen.findByRole("button", { name: "Choose a different topic" });
});

it("remembers the selected JLPT level after switching away and back", async () => {
  const fetchMock = vi.fn(async () => new Response("日本語のサンプル"));
  vi.stubGlobal("fetch", fetchMock);

  render(
    <LanguageProvider>
      <ReadPage />
    </LanguageProvider>,
  );

  const user = userEvent.setup();
  await user.click(screen.getByText("N5", { exact: true }));
  await user.click(await screen.findByRole("option", { name: "N3" }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(await screen.findByRole("option", { name: "Spanish" }));
  await user.click(screen.getAllByRole("combobox")[0]);
  await user.click(await screen.findByRole("option", { name: "Japanese" }));
  await user.click(screen.getByRole("button", { name: "Travel" }));

  await screen.findByRole("button", { name: "Choose a different topic" });
  expect(fetchMock).toHaveBeenCalledWith("/api/content", expect.objectContaining({
    body: JSON.stringify({ language: "ja", level: "N3", topic: "Travel" }),
  }));
});
