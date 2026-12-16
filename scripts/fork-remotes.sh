remote_settings="$(node "$here/fork-inputs.mjs" remotes "$root")"
eval "$remote_settings"

fetch_inputs() {
  git fetch --quiet --no-tags "$upstream_remote" "refs/tags/desktop-v*:refs/tags/desktop-v*"
  git fetch --quiet --no-tags --prune "$fork_remote" "+refs/heads/*:refs/remotes/$fork_remote/*"
}
