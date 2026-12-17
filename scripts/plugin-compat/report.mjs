export function verdict(rows) {
  if (rows.some((row) => row.result === "break")) return "break";
  if (
    !rows.length ||
    rows.some(
      (row) =>
        !["pass", "addition", "experimental", "break"].includes(row.result),
    )
  )
    return "inconclusive";
  return "pass";
}

export function failure(rows, { phase, name }, code) {
  const stable = ["stable RPC", "disable", "reload", "bridge codecs"];
  const reference = {
    candidate: "baseline",
    rebuilt: "baseline-host",
    upgrade: "baseline-host",
  }[phase];
  return code === "ERR_ASSERTION" &&
    reference &&
    stable.includes(name) &&
    rows.some(
      (row) =>
        row.phase === reference && row.name === name && row.result === "pass",
    )
    ? "break"
    : "inconclusive";
}
