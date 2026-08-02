import { describe, expect, test } from "bun:test"
import type { Part } from "@opencode-ai/sdk/v2"
import {
  assembleMessageText,
  assembleTranscript,
  findLastAssistant,
  mergeKeybinds,
  toPickerOptions,
  toTranscriptEntries,
} from "./copy-message"

describe("assembleMessageText", () => {
  test("joins visible text and ignores reasoning and synthetic parts", () => {
    const parts = [
      { type: "text", text: " first " },
      { type: "reasoning", text: "hidden" },
      { type: "text", text: "second", synthetic: true },
      { type: "text", text: "third" },
    ] as Part[]

    expect(assembleMessageText(parts)).toBe("first \nthird")
  })

  test("returns empty text when no visible text exists", () => {
    expect(assembleMessageText([{ type: "reasoning", text: "hidden" }] as Part[])).toBe("")
  })
})

describe("assembleTranscript", () => {
  test("renders role headers and skips empty messages", () => {
    const messages = [
      { id: "old", role: "user" },
      { id: "empty", role: "assistant" },
      { id: "new", role: "assistant" },
    ]
    const text = new Map([
      ["old", "older"],
      ["empty", ""],
      ["new", "newer"],
    ])

    expect(assembleTranscript(messages, text)).toBe("**user:**\nolder\n\n**assistant:**\nnewer")
  })

  test("returns empty string when nothing has text", () => {
    const messages = [{ id: "only", role: "user" }]
    expect(assembleTranscript(messages, new Map([["only", ""]]))).toBe("")
  })
})

describe("toTranscriptEntries", () => {
  test("returns role/text entries in order and skips empty messages", () => {
    const messages = [
      { id: "old", role: "user" },
      { id: "empty", role: "assistant" },
      { id: "new", role: "assistant" },
    ]
    const text = new Map([
      ["old", "older"],
      ["empty", ""],
      ["new", "newer"],
    ])

    expect(toTranscriptEntries(messages, text)).toEqual([
      { role: "user", text: "older" },
      { role: "assistant", text: "newer" },
    ])
  })

  test("returns empty array when nothing has text", () => {
    const messages = [{ id: "only", role: "user" }]
    expect(toTranscriptEntries(messages, new Map([["only", ""]]))).toEqual([])
  })
})

describe("toPickerOptions", () => {
  test("lists newest messages first and excludes empty messages", () => {
    const messages = [
      { id: "old", role: "user" },
      { id: "empty", role: "assistant" },
      { id: "new", role: "assistant" },
    ]
    const text = new Map([
      ["old", "older"],
      ["empty", ""],
      ["new", "newer"],
    ])

    expect(toPickerOptions(messages, text)).toEqual([
      { title: "1. assistant", description: "newer", value: "new" },
      { title: "3. user", description: "older", value: "old" },
    ])
  })
})

describe("findLastAssistant", () => {
  test("returns the last assistant message", () => {
    const messages = [
      { id: "a", role: "user" },
      { id: "b", role: "assistant" },
      { id: "c", role: "assistant" },
    ]

    expect(findLastAssistant(messages)).toEqual({ id: "c", role: "assistant" })
  })

  test("returns undefined when there is no assistant message", () => {
    expect(findLastAssistant([{ id: "a", role: "user" }])).toBeUndefined()
  })

  test("returns undefined for an empty list", () => {
    expect(findLastAssistant([])).toBeUndefined()
  })
})

describe("mergeKeybinds", () => {
  test("keeps defaults when no overrides are given", () => {
    expect(mergeKeybinds({ "copy-message": "<leader>Y" }, undefined)).toEqual({
      "copy-message": "<leader>Y",
    })
  })

  test("overrides string values and drops non-string ones", () => {
    const defaults = { a: "<leader>a", b: "<leader>b" }
    expect(mergeKeybinds(defaults, { a: "<leader>x", b: false })).toEqual({ a: "<leader>x" })
  })

  test("removes a binding set to none", () => {
    expect(mergeKeybinds({ a: "<leader>a" }, { a: "none" })).toEqual({})
  })
})
