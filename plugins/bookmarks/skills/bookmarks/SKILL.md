---
name: bookmarks
description: Find, read, or delete conversation bookmarks saved by the user through message menus.
---

Use `bb bookmarks list --json` to find recent bookmarks; filter by project with
`--project <project-id>`. Returns `{bookmarks, total}`, with 100 rows by default.
Use `--limit <1-200> --offset <n>` for pagination.
Read full text, notes, and the source message with `bb bookmarks show <id> --json`.
Run `bb bookmarks rm <id> --json` only when the user requests deletion.
Missing IDs and invalid arguments return nonzero exit codes; JSON errors go to stderr.
Users create bookmarks with the message action or assistant text-selection menu,
and edit notes in the Bookmarks panel. The interface and CLI use English.

For panel operations use `bb plugin rpc call bookmarks <method> --input-file input.json --json`
or `sdk.plugins.callRpc` with plugin ID `bookmarks`. Use `add` with
`{"threadId":"thr_example","messageSeq":42,"text":"Selected text"}`,
`note` with `{"id":"saved-id","note":"New note"}`, or `list` with
`{"query":"Selected"}` to search text, notes, threads and projects.
