import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageProvider } from "@/lib/context/language-context";
import GrammarPage from "@/app/(app)/grammar/page";

vi.mock("@/components/ui/sidebar", () => ({ SidebarTrigger: () => null }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

function stream(...chunks: Array<string | Error>) {
  const read = vi.fn();
  for (const chunk of chunks) {
    if (chunk instanceof Error) read.mockRejectedValueOnce(chunk);
    else read.mockResolvedValueOnce({
      done: false,
      value: new TextEncoder().encode(chunk),
    });
  }
  read.mockResolvedValue({ done: true });
  return { ok: true, body: { getReader: () => ({ read }) } };
}

function openExplainer() {
  render(
    <LanguageProvider>
      <GrammarPage />
    </LanguageProvider>,
  );
  const text = screen.getByRole("textbox", { name: "Grammar pattern or sentence" });
  fireEvent.change(text, { target: { value: "食べられる" } });
  const explain = () => fireEvent.click(screen.getByRole("button", { name: "Explain" }));
  return { text, explain };
}

it.each([
  ["empty", stream()],
  ["whitespace", stream("　\n")],
  ["interrupted", stream("Incomplete Japanese explanation", new Error("interrupted"))],
])("keeps an %s Japanese result out of the panel and history and allows retry", async (_name, firstResponse) => {
  const request = vi.fn()
    .mockResolvedValueOnce(firstResponse)
    .mockResolvedValueOnce(stream("This is the potential form of 食べる."));
  vi.stubGlobal("fetch", request);
  const { explain, text } = openExplainer();

  explain();

  await screen.findByRole("button", { name: "Explain" });
  expect(screen.queryByRole("heading", { name: "Explanation" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Previous Explanations" })).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("Please try again");
  expect(text).toHaveValue("食べられる");

  explain();

  expect(await screen.findByRole("heading", { name: "Previous Explanations" })).toBeInTheDocument();
  expect(screen.getAllByText("This is the potential form of 食べる.")).toHaveLength(2);
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
    language: "ja",
    text: "食べられる",
  });
  expect(request).toHaveBeenCalledTimes(2);
});
