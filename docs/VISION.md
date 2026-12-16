# Vision

## Our direction

[invclaw/bb](https://github.com/invclaw/bb) is an independent fork of
[get-bb/bb](https://github.com/get-bb/bb). We keep the name **bb** and set our
own [roadmap](ROADMAP.md).

People should be able to keep using their bb plugins as the core evolves.
When changing a public plugin API, check existing plugins against the change
and document any compatibility gaps and migration steps.

## Working with upstream

We are moving toward a single mainline for features and security fixes. We no
longer maintain separate copies of our changes for upstream submission.

We can still integrate a full upstream release when the changes fit. When a
release would disrupt existing workflows or break plugins, we can cherry-pick
individual fixes and features, review their dependencies and test them here.
Our releases follow our own priorities.

## What bb Is

bb is a programmable workspace for coding agents. It should be a system that
users, teams, and agents can shape around their own tools, infrastructure, and
workflows.

## Principles

- **Users and agents are both first-class operators**: bb is meant to be used
  directly by users and programmatically by agents. The web app, CLI, managers,
  and future surfaces should expose the same core functionality. The CLI should
  not be treated as a sidecar or an afterthought.
- **Extensible**: bb should support custom providers, environments,
  LLM-backed services, CLI integrations, UI surfaces, and future extension
  points. The system should adapt to a user's infrastructure and workflows, not
  force them to fork bb.
- **Flexible, not rigid**: bb should provide strong defaults and built-in flows
  without forcing users into one blessed way of working. Managed and unmanaged
  flows should both feel natural, and bb should be built from reusable
  primitives instead of hard-coded special cases.
- **Works wherever you are**: bb should work well on one machine today without
  closing off remote orchestration, cloud execution, peer-backed environments,
  or mobile access later.
- **Fast and understandable**: bb should stay responsive, lightweight, and
  understandable. Performance, operational simplicity, and low cognitive
  overhead are part of the product.
- **Easy to trust and adopt**: bb should remain easy to evaluate and adopt in a
  local mode, especially for teams with security and trust constraints. Hosted
  features can extend bb later, but they should not replace the core product.
