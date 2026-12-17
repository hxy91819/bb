# Enhanced Linux installation

Choose x64 for x86_64 or arm64 for aarch64 on glibc 2.35 or later. Download the
archive and its adjacent checksum. Run `sha256sum -c bb-<tag>-linux-<arch>.tar.gz.sha256`
with the actual filename, extract the archive and run `bin/bb-app` inside it.
Keep the directory intact. Node, Bun, adapters, hook and built-in plugins ship
together. Installation needs no npm or GitHub access after download. Sign-in
and model requests need network access.

- Install and sign in to the official AGY CLI for Full access. Check
  `bin/bb-agy status`. History forking needs version 1.5.28 or newer. Restart
  after CLI upgrades. Back up any manual hook before `bin/bb-agy repair`.
- For Cursor Auto Review, use `bin/bb-cursor login` and `bin/bb-cursor status`.
  SDK sign-in works without cursor-agent.
- Control each provider independently in Settings → Providers. Keep existing
  custom agents and disabled providers across upgrades. To switch an existing
  custom agent to the bundled adapter, back up the provider settings, remove
  only its conflicting entry and restart when idle. Continue existing native
  Antigravity conversations with their original provider.

Check Settings → Updates or `bin/bb updates app status`. Use
`bin/bb updates app apply --when-idle` to install and restart. Older installations
showing npm need a manual upgrade first. Keep the old directory for rollback.
Configure agents on the host even when connecting from mobile.

## Optional plugins

Todo and Bookmarks ship as independent official plugins. Existing installations
keep their data. For a new installation, run `bin/bb plugin install todo` or
`bin/bb plugin install bookmarks` and select the plugin you want to enable.

The [external collection](https://github.com/hxy91819/bb-plugins) offers
`file-download` for file transfers and `machine-gateway` for self-hosted access.
The gateway requires an address and credentials. Install only the plugin you need.

```sh
bin/bb plugin install git:https://github.com/hxy91819/bb-plugins.git@aee0529b2e492ee7aa494ab8131062f4df732888 --plugin file-download
```

## Package sources

The verified bb checkout owns the wrappers, the hook command adaptation and
the AGY quota query. Staging bundles `plugins/provider-acp/src/agy-usage.ts`
with the Plugin SDK process helper. The release manifest records that checkout
as `source` and copies the [adapter pins](versions.json) into `adapters`.

| Component                                                   | Source of truth                                                                                                                                                                                                             |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AGY launcher and its LICENSE                                | [bb-plugins tools/agy-launch](https://github.com/hxy91819/bb-plugins/tree/aee0529b2e492ee7aa494ab8131062f4df732888/tools/agy-launch), pinned by `plugins`. Its repository LICENSE ships separately as `BB-PLUGINS-LICENSE`. |
| Antigravity ACP and steering hooks                          | [antigravity-acp](https://github.com/hxy91819/antigravity-acp/tree/328fae6a659761f87b6e725ac1bb95c96110bc47), pinned by `agy` and the launcher's npm lockfile. Staging points hook commands to the bundled Bun.             |
| Cursor adapter, auth, attribution patch, LICENSE and NOTICE | [cursor-acp](https://github.com/hxy91819/cursor-acp/tree/d1cbf7dd1a4d5d7fcf99ef87cb59a41e8910cd5d), pinned by `cursor`.                                                                                                     |
| Cursor SDK, ACP SDK, Bun and esbuild                        | [Enhanced npm lockfile](package-lock.json) in the verified checkout.                                                                                                                                                        |
