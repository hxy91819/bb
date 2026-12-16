import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseLinuxRelease, readLinuxFork } from "../src/linux-fork.js";

it("distinguishes a tag, a published update and the installed runtime", () => {
  const tag = "fork-v1.0.0-20261217.1";
  const version = "1.0.0-fork.20261217.1";
  for (const arch of ["x64", "arm64"] as const) {
    const release = {
      tag_name: tag,
      prerelease: false,
      assets: [
        {
          name: `bb-${tag}-linux-${arch}.tar.gz`,
          size: 10,
          digest: "sha256:" + "a".repeat(64),
        },
      ],
    };
    expect(parseLinuxRelease({ tag_name: tag }, arch)).toBeNull();
    expect(parseLinuxRelease({ ...release, draft: true }, arch)).toBeNull();
    expect(parseLinuxRelease({ ...release, draft: false }, arch)?.version).toBe(
      version,
    );
  }
  if (process.arch !== "x64" && process.arch !== "arm64") return;
  const root = mkdtempSync(join(tmpdir(), "bb-install-"));
  try {
    expect(readLinuxFork(root)).toBeNull();
    const source = "a".repeat(40);
    writeFileSync(
      join(root, "release.json"),
      JSON.stringify({
        tag,
        source,
        version: "1.0.0",
        updateVersion: version,
        arch: process.arch,
        platform: "linux",
      }),
    );
    expect(readLinuxFork(root)).toBeNull();
    mkdirSync(join(root, "enhanced"));
    writeFileSync(join(root, "enhanced/versions.json"), "{}");
    expect(readLinuxFork(root)?.source).toBe(source);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
