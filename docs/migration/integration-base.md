# Mainline consolidation inputs

The integration merge for [#53](https://github.com/invclaw/bb/issues/53) uses these revisions from `invclaw/bb`.

- First parent, `origin/main` and initial `origin/feature/mainline-consolidation` — `69acb2f0ffad3c3d983326fed7ce179efb1bee44`
- Second parent, verified release `fork-v0.52.0-20261216.3` and `origin/aggregate` — `4909806832737a1332a0f2edb9d640218100f9f3`
- Security baseline, `origin/security/baseline` — `c3274d1b42c006b070cf1f7040d6103cae845b31`
- Tooling reference, `origin/fork-tooling` — `cb5c58b45391b89de411709a20db467faa5046b6`

Both parents include the security baseline. The release already includes the build scripts from their shared tooling history at `c460d69f7f0aee970696f440d37e3ecd1ed57893`. Later tooling changes cover the repository rename and documentation. The product build needs no separate import. Release workflow changes belong to [#56](https://github.com/invclaw/bb/issues/56).

With `merge` set to the integration merge commit, `git diff --name-status "$merge^2" "$merge"` shows only this record and six paths from main. `README.md`, `CONTRIBUTING.md`, `docs/DEVELOPMENT.md`, `docs/ROADMAP.md` and `docs/VISION.md` match main exactly. Git combined main's fork maintenance instructions in `AGENTS.md` with the release's task, UI and verification guidance automatically.
