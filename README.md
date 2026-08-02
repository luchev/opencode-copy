# opencode-copy-message

TUI plugin for [opencode](https://opencode.ai) that makes copying from the terminal
easy — without fighting the TUI's mouse capture or the built-in "last assistant
message only" copy.

## Commands (command palette + keybinds)

| Keybind | Command | What it does |
|---|---|---|
| `ctrl+x o` | `copy-message` | Pick any session message from a list, copy its full text |
| `ctrl+x y` | `messages.copy` | Copy the last assistant message (replaces the built-in command) |
| `ctrl+x v` | `copy-message.nvim` | Open the full session transcript in an external editor |
| `ctrl+x p` | `copy-message.popup` | Show the transcript in a scrollable, mouse-selectable popup |
| `ctrl+x m` | `copy-message.mouse` | Toggle TUI mouse capture so native terminal selection works |

`ctrl+x` is the opencode leader key. All commands also appear in the command
palette (`ctrl+p`).

## Install

### From npm

```sh
opencode plugin add opencode-copy-message --global
```

### From a local checkout

Add the plugin to `tui.json` (global: `~/.config/opencode/tui.json`):

```json
{
  "plugin": [
    "file:///path/to/opencode-copy/copy-message.ts"
  ]
}
```

Restart opencode after changing plugin config.

## Options

Plugins accept a tuple form in `tui.json`:

```json
{
  "plugin": [
    ["opencode-copy-message", {
      "editor": "nvim",
      "keybinds": {
        "copy-message": "<leader>o",
        "copy-message.nvim": "<leader>v",
        "copy-message.popup": "<leader>p",
        "copy-message.mouse": "<leader>m"
      }
    }]
  ]
}
```

- `editor` — any executable on `PATH` used for `copy-message.nvim`
  (default `"nvim"`; e.g. `vim`, `code`, `cat`). The transcript is written to
  `/tmp/opencode-copy-<sessionID>.md` before the editor opens.
- `keybinds` — map command name to key. Set a command to `"none"` to disable
  its keybind (it stays available in the palette).

## Notes

- Copying uses OSC 52, which works in terminals that support it (WezTerm,
  Ghostty, tmux, Zellij). The popup's mouse drag-select relies on native
  terminal selection.
- `ctrl+x m` (mouse off) is useful for selecting text with the terminal's own
  selection; keyboard scrolling (`pagedown`, `ctrl+alt+d`/`u`) still works.
