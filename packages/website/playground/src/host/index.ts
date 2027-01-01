import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/fira-code";
import "../../../src/lib/brand.css";
import { EXAMPLES } from "./examples.ts";
import { opened, reopen, requestedApp } from "./requested-app.ts";

const root = document.documentElement;
const splash = document.getElementById("splash") as HTMLDialogElement;

function load(app: string): void {
  const title =
    app === "new" ? "a new app" : Object.hasOwn(EXAMPLES, app) ? EXAMPLES[app].title : "your app";
  document.getElementById("loading-title")!.textContent = `Loading ${title}…`;
  root.dataset.loading = "window";
  opened.app = app;
  const changed = (): void => {
    if (requestedApp() !== app) reopen();
  };
  addEventListener("hashchange", changed);
  import("./main.ts").then(
    () => removeEventListener("hashchange", changed),
    (e: unknown) => {
      console.error(e);
      dispatchEvent(new Event("playground:import-failed"));
    },
  );
}

function showSplash(): void {
  delete root.dataset.loading;
  sessionStorage.removeItem("trails-browser:page-retries");
  document.getElementById("status")!.textContent = "No app open";
  const starters = Object.entries(EXAMPLES).sort(
    ([, a], [, b]) => Number(a.listed === false) - Number(b.listed === false),
  );
  document.getElementById("splash-apps")!.append(
    ...starters.map(([id, { title, blurb }]) => {
      const choice = document.createElement("a");
      choice.href = `#app=${id}`;
      const name = document.createElement("strong");
      name.textContent = title;
      const about = document.createElement("small");
      about.textContent = blurb;
      choice.append(name, about);
      return choice;
    }),
  );
  splash.prepend(document.querySelector("#loading .flame")!.cloneNode(true));
  const show = (): void => splash.showModal();
  splash.addEventListener("close", show);
  const chosen = (): void => {
    const app = requestedApp();
    if (app === null) return;
    removeEventListener("hashchange", chosen);
    splash.removeEventListener("close", show);
    splash.close();
    load(app);
  };
  addEventListener("hashchange", chosen);
  splash.showModal();
}

const requested = requestedApp();
if (requested === null) showSplash();
else load(requested);
