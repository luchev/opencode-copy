import type { Part } from "@opencode-ai/sdk/v2"
import type { TuiPlugin, TuiDialogSelectOption, TuiPluginApi } from "@opencode-ai/plugin/tui"
import { jsx } from "@opentui/solid/jsx-runtime"
import { TextAttributes } from "@opentui/core"

type MessageEntry = {
  id: string
  role: string
}

type ClipboardRenderer = {
  copyToClipboardOSC52: (text: string) => boolean
}

// Bun globals used at runtime; declared here so the file type-checks without @types/bun.
declare const Bun: {
  write: (path: string, data: string) => Promise<number>
  spawn: (cmd: readonly string[], opts?: { stdio?: unknown }) => { exited: Promise<number> }
}

export function assembleMessageText(parts: readonly Part[]): string {
  return parts
    .filter((part): part is Extract<Part, { type: "text" }> =>
      part.type === "text" && !part.synthetic && !part.ignored,
    )
    .map((part) => part.text)
    .join("\n")
    .trim()
}

export function toPickerOptions(
  messages: readonly MessageEntry[],
  textByMessage: ReadonlyMap<string, string>,
): TuiDialogSelectOption<string>[] {
  return messages
    .slice()
    .reverse()
    .flatMap((message, index) => {
      const text = textByMessage.get(message.id) ?? ""
      if (!text) return []

      const firstLine = text.split("\n", 1)[0]
      return [{
        title: `${index + 1}. ${message.role}`,
        description: firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine,
        value: message.id,
      }]
    })
}

export type TranscriptEntry = {
  role: string
  text: string
}

export function toTranscriptEntries(
  messages: readonly MessageEntry[],
  textByMessage: ReadonlyMap<string, string>,
): TranscriptEntry[] {
  return messages.flatMap((message) => {
    const text = textByMessage.get(message.id) ?? ""
    if (!text) return []
    return [{ role: message.role, text }]
  })
}

export function assembleTranscript(
  messages: readonly MessageEntry[],
  textByMessage: ReadonlyMap<string, string>,
): string {
  return toTranscriptEntries(messages, textByMessage)
    .map((entry) => `**${entry.role}:**\n${entry.text}`)
    .join("\n\n")
}

export function findLastAssistant(messages: readonly MessageEntry[]): MessageEntry | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "assistant") return messages[i]
  }
  return undefined
}

export function mergeKeybinds(
  defaults: Record<string, string>,
  overrides: Record<string, unknown> | undefined,
): Record<string, string> {
  const merged = { ...defaults }
  if (!overrides) return merged
  for (const [name, key] of Object.entries(overrides)) {
    if (typeof key === "string" && key !== "none") merged[name] = key
    else delete merged[name]
  }
  return merged
}

// TuiRouteCurrent's session branch doesn't narrow through the generic
// `{ name: string; params? }` fallback, so extract the id defensively.
function currentSessionID(api: TuiPluginApi): string | undefined {
  const route = api.route.current
  if (route.name !== "session") return undefined
  const { sessionID } = route.params as { sessionID?: string }
  return sessionID
}

function loadTranscript(
  api: TuiPluginApi,
): { sessionID: string; transcript: string; entries: TranscriptEntry[] } | undefined {
  const sessionID = currentSessionID(api)
  if (!sessionID) {
    api.ui.toast({ variant: "warning", message: "Open a session first" })
    return undefined
  }

  const messages = api.state.session.messages(sessionID)
  const textByMessage = new Map(
    messages.map((message) => [message.id, assembleMessageText(api.state.part(message.id))]),
  )
  const entries = toTranscriptEntries(messages, textByMessage)

  if (entries.length === 0) {
    api.ui.toast({ variant: "info", message: "No messages with text" })
    return undefined
  }

  const transcript = assembleTranscript(messages, textByMessage)

  return { sessionID, transcript, entries }
}

const DEFAULT_KEYBINDS: Record<string, string> = {
  "copy-message": "<leader>o",
  "copy-message.nvim": "<leader>v",
  "copy-message.popup": "<leader>p",
  "copy-message.mouse": "<leader>m",
}

const tui: TuiPlugin = async (api, options) => {
  const editor = typeof options?.editor === "string" && options.editor ? options.editor : "nvim"
  const keybinds = mergeKeybinds(DEFAULT_KEYBINDS, options?.keybinds as Record<string, unknown> | undefined)

  const copyLastMessage = () => {
    const sessionID = currentSessionID(api)
    if (!sessionID) {
      api.ui.toast({ variant: "warning", message: "Open a session first" })
      return
    }

    const lastAssistant = findLastAssistant(api.state.session.messages(sessionID))
    if (!lastAssistant) {
      api.ui.toast({ variant: "error", message: "No assistant messages found" })
      return
    }

    const text = assembleMessageText(api.state.part(lastAssistant.id))
    if (!text) {
      api.ui.toast({ variant: "info", message: "No text in the last message" })
      return
    }

    const copied = (api.renderer as ClipboardRenderer).copyToClipboardOSC52(text)
    api.ui.toast({
      variant: copied ? "success" : "error",
      message: copied ? "Message copied" : "Clipboard unavailable",
    })
  }

  const copyMessage = () => {
    const sessionID = currentSessionID(api)
    if (!sessionID) {
      api.ui.toast({ variant: "warning", message: "Open a session first" })
      return
    }

    const messages = api.state.session.messages(sessionID)
    const textByMessage = new Map(
      messages.map((message) => [message.id, assembleMessageText(api.state.part(message.id))]),
    )
    const options = toPickerOptions(messages, textByMessage)

    if (options.length === 0) {
      api.ui.toast({ variant: "info", message: "No messages with text" })
      return
    }

    api.ui.dialog.replace(() => api.ui.DialogSelect({
      title: "Copy message",
      placeholder: "Choose a message",
      options,
      onSelect: (option) => {
        const copied = (api.renderer as ClipboardRenderer).copyToClipboardOSC52(
          textByMessage.get(option.value) ?? "",
        )
        api.ui.toast({
          variant: copied ? "success" : "error",
          message: copied ? "Message copied" : "Clipboard unavailable",
        })
      },
    }))
  }

  const openInNvim = async () => {
    const loaded = loadTranscript(api)
    if (!loaded) return

    const file = `/tmp/opencode-copy-${loaded.sessionID}.md`
    await Bun.write(file, loaded.transcript)

    api.renderer.suspend()
    try {
      await Bun.spawn([editor, file], { stdio: ["inherit", "inherit", "inherit"] }).exited
    } finally {
      api.renderer.resume()
    }

    api.ui.toast({ variant: "success", message: `Transcript opened in ${editor}` })
  }

  const openPopup = () => {
    const loaded = loadTranscript(api)
    if (!loaded) return

    const theme = api.theme.current
    // Host Dialog caps the panel at 116 cols (xlarge) and never clamps height,
    // so bound height ourselves and let the scrollbox fill the rest.
    const panelHeight = Math.max(20, Math.floor(api.renderer.terminalHeight * 0.7))

    api.ui.dialog.setSize("xlarge")
    api.ui.dialog.replace(() =>
      jsx("box", {
        flexDirection: "column",
        width: "100%",
        height: panelHeight,
        paddingLeft: 3,
        paddingRight: 3,
        paddingBottom: 1,
        gap: 1,
        children: [
          jsx("box", {
            flexDirection: "row",
            justifyContent: "space-between",
            children: [
              jsx("text", {
                attributes: TextAttributes.BOLD,
                children: [
                  jsx("span", { fg: theme.primary, attributes: TextAttributes.BOLD, children: "Transcript" }),
                  jsx("span", { fg: theme.text, attributes: TextAttributes.BOLD, children: ` · ${loaded.sessionID}` }),
                ],
              }),
              jsx("text", { fg: theme.textMuted, children: "esc" }),
            ],
          }),
          jsx("box", { height: 1, border: ["bottom"], borderColor: theme.borderSubtle }),
          jsx("scrollbox", {
            flexGrow: 1,
            stickyScroll: true,
            stickyStart: "bottom",
            scrollY: true,
            verticalScrollbarOptions: { showArrows: false },
            gap: 1,
            children: loaded.entries.map((entry) =>
              jsx("box", {
                flexDirection: "column",
                gap: 1,
                children: [
                  jsx("text", { fg: theme.primary, attributes: TextAttributes.BOLD, children: entry.role }),
                  jsx("text", { fg: theme.text, children: entry.text }),
                ],
              }),
            ),
          }),
          jsx("text", { fg: theme.textMuted, children: "scroll to read · esc to close" }),
        ],
      }),
    )
  }

  const toggleMouse = () => {
    const next = !api.renderer.useMouse
    api.renderer.useMouse = next
    api.ui.toast({
      variant: "info",
      message: `Mouse capture ${next ? "on" : "off"}`,
    })
  }

  const unregister = api.keymap.registerLayer({
    priority: 100,
    commands: [
      {
        namespace: "palette",
        name: "messages.copy",
        title: "Copy last message",
        category: "Session",
        run: () => {
          copyLastMessage()
        },
      },
      {
        namespace: "palette",
        name: "copy-message",
        title: "Copy message",
        category: "Session",
        run: () => {
          copyMessage()
        },
      },
      {
        namespace: "palette",
        name: "copy-message.nvim",
        title: "Open session in editor",
        category: "Session",
        run: () => {
          openInNvim()
        },
      },
      {
        namespace: "palette",
        name: "copy-message.popup",
        title: "Open session in built-in editor",
        category: "Session",
        run: () => {
          openPopup()
        },
      },
      {
        namespace: "palette",
        name: "copy-message.mouse",
        title: "Toggle mouse capture",
        desc: "Enable or disable TUI mouse capture so terminal selection works",
        category: "Session",
        run: () => {
          toggleMouse()
        },
      },
    ],
    bindings: Object.entries(keybinds).map(([cmd, key]) => ({ key, cmd })),
  })

  api.lifecycle.onDispose(unregister)
}

export default { id: "copy-message", tui }
