if (process.argv[2] === "status") {
  const { CursorAuth } = await import("./auth.mjs");
  const auth = await new CursorAuth().status();
  console.log(
    JSON.stringify({
      status: auth.loggedIn ? "ready" : "unauthenticated",
      statusMessage: auth.loggedIn
        ? null
        : "Run bb-cursor login to sign in with the Cursor SDK.",
    }),
  );
} else {
  await import("./cursor-agent.mjs");
}
