// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ChatInput } from "./chat-input"

afterEach(cleanup)

it.each([{ isComposing: true }, { keyCode: 229 }])(
  "preserves Japanese IME text on Enter (%j)",
  (properties) => {
    const onSend = vi.fn()
    render(<ChatInput onSend={onSend} disabled={false} />)
    const input = screen.getByRole("textbox")
    fireEvent.change(input, { target: { value: "日本語" } })

    expect(fireEvent.keyDown(input, { key: "Enter", ...properties })).toBe(true)
    expect(onSend).not.toHaveBeenCalled()
    expect(input).toHaveValue("日本語")

    expect(fireEvent.keyDown(input, { key: "Enter", shiftKey: true })).toBe(true)
    expect(onSend).not.toHaveBeenCalled()
    expect(input).toHaveValue("日本語")

    expect(fireEvent.keyDown(input, { key: "Enter" })).toBe(false)
    expect(onSend).toHaveBeenCalledExactlyOnceWith("日本語")
    expect(input).toHaveValue("")
  },
)

it("inserts a saved Japanese word into an editable prompt without sending it", () => {
  const onSend = vi.fn()
  render(<ChatInput onSend={onSend} disabled={false} practiceWord="公園" />)
  const input = screen.getByRole("textbox")
  const practice = screen.getByRole("button", { name: "Use 公園 in a practice prompt" })
  fireEvent.change(input, { target: { value: "draft to keep" } })
  expect(practice).toBeDisabled()
  fireEvent.change(input, { target: { value: "" } })
  fireEvent.click(practice)
  expect(input).toHaveValue("「公園」を使って会話の練習をしたいです。")
  expect(input).toHaveFocus()
  expect(onSend).not.toHaveBeenCalled()
})

