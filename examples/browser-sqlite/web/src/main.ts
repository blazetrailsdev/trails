const sources = import.meta.glob<string>(["../../{app,config,db}/**/*", "../../config.ts"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const app = document.getElementById("app") as HTMLIFrameElement;
const status = document.getElementById("status")!;
const tab = crypto.randomUUID().slice(0, 8);
const files = Object.fromEntries(
  Object.entries(sources).map(([key, source]) => [key.slice("../..".length), source]),
);
let db: Uint8Array | null = null;
let cookies: Record<string, string> = {};
let runtime: HTMLIFrameElement | null = null;

function fail(text: string): void {
  status.textContent = "";
  const pre = document.createElement("pre");
  pre.textContent = `The app did not boot.\n\n${text}`;
  document.body.replaceChildren(pre);
}

addEventListener("message", (event: MessageEvent) => {
  if (event.origin !== location.origin || event.source !== runtime?.contentWindow) return;
  const data = event.data as {
    type: string;
    level?: "log" | "info" | "warn" | "error" | "debug";
    text?: string;
    bytes?: Uint8Array;
    cookies?: Record<string, string>;
  };
  switch (data.type) {
    case "runtime:waiting":
      runtime.contentWindow!.postMessage(
        {
          type: "host:image",
          app: "browser-sqlite",
          starters: {},
          legacy: { files, meta: { name: "browser-sqlite" } },
          db,
          cookies,
        },
        location.origin,
      );
      break;
    case "console":
      console[data.level ?? "log"](data.text);
      break;
    case "status":
      status.textContent = data.text === "Running" ? "" : (data.text ?? "");
      break;
    case "db":
      db = data.bytes!;
      break;
    case "cookies":
      cookies = data.cookies!;
      break;
    case "boot-failed":
      fail(data.text ?? "");
      break;
    case "booted":
      app.src = `${import.meta.env.BASE_URL}preview/${tab}/`;
      break;
  }
});

async function start(): Promise<void> {
  if (!("serviceWorker" in navigator)) throw new Error("this browser has no service workers here");
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
    scope: import.meta.env.BASE_URL,
  });
  const registration = await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    const claimed = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }),
    );
    registration.active?.postMessage({ type: "sw:claim" });
    await claimed;
  }
  runtime = document.createElement("iframe");
  runtime.src = `${import.meta.env.BASE_URL}runtime.html?tab=${tab}&session=1`;
  document.getElementById("runtime-holder")!.append(runtime);
}

start().catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
