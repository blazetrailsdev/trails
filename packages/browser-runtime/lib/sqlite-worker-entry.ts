const loaded = import("./sqlite-worker.ts");

addEventListener("message", (event: MessageEvent) => {
  loaded.then(
    ({ receive }) => receive(event),
    (e: unknown) =>
      postMessage({ id: event.data.id, error: e instanceof Error ? e.message : String(e) }),
  );
});
