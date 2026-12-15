---
name: pi-provider
description: "Inspect BB Pi provider support for message editing and context compaction."
---

# Pi provider

Pi supports editing and rerunning eligible user messages and compacting idle or
errored threads through the core `bb thread edit-message` and `bb thread compact`
commands. Inspect the thread first and use live command help for arguments.
Provider confirmation determines whether the operation completed.

Use the target host's provider catalog for available models and execution options.

`promptCacheRetention` (`default` or `long`) sets Pi's `PI_CACHE_RETENTION`;
`long` asks supporting model providers to keep the prompt cache longer (1 hour
on Anthropic). Change it with
`bb plugin config provider-pi set promptCacheRetention long`; it applies from the
next Pi session. `default` leaves a `PI_CACHE_RETENTION` set on the host
unchanged.
