import { execFileSync } from "node:child_process";
export function releaseCheckout(root) {
  const git = (...args) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  git("init", "-b", "main");
  git("init", "--bare", "remote.git");
  git("remote", "add", "origin", "remote.git");
  const commit = () =>
    git(
      "-c",
      "user.name=test",
      "-c",
      "user.email=test@example.com",
      "commit",
      "--allow-empty",
      "-m",
      "snapshot",
    );
  commit();
  git("push", "origin", "main");
  const source = git("rev-parse", "HEAD");
  commit();
  git("push", "origin", "main");
  const later = git("rev-parse", "HEAD");
  git("checkout", "--detach", source);
  return { git, source, later };
}
