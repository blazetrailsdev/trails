// @vitest-environment jsdom
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import { Pagy } from "../lib/index.js";

type Client = { init(arg?: HTMLElement): void };

const observed: Element[] = [];
let resize: ((entries: { target: Element }[]) => void) | undefined;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    constructor(callback: (entries: { target: Element }[]) => void) {
      resize = callback;
    }
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
});

describe("@blazetrails/pagy/client", () => {
  it("Pagy.init() builds a series_nav_js nav", async () => {
    const { default: client } = (await import(
      pathToFileURL(resolve(import.meta.dirname, "../client/pagy.ts")).href
    )) as { default: Client };
    const pagy = new Pagy.Offset({
      count: 100,
      page: 3,
      request: new Pagy.Request({
        request: { baseUrl: "http://example.com", path: "/pets", params: {} },
      }),
    });

    document.body.innerHTML = `<div id="container">${pagy.seriesNavJs()}</div>`;
    const container = document.getElementById("container")!;
    Object.defineProperty(container, "clientWidth", { value: 1000 });

    client.init();
    expect(observed).toContain(container);
    resize!([{ target: container }]);

    const nav = container.querySelector("nav.series-nav-js")!;
    expect(nav.querySelector('a[aria-current="page"]')!.textContent).toBe("3");
    expect(nav.querySelector('a[href="/pets?page=4"]')!.textContent).toBe("4");
  });
});
