import { hashAref } from "@blazetrails/ruby-compat/hash";
import type { RackResponse } from "@blazetrails/rack";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { afterEach, describe, expect, it } from "vitest";
import { Application } from "../lib/application.js";
import { Trails } from "../lib/trails.js";

describe("a generated app renders its own views", () => {
  afterEach(() => {
    Trails.application = null;
    Application.appClass = null;
  });

  it("renders a .tse template wrapped in the application layout", async () => {
    await import("./fixtures/boot-app/config/application.js");
    const app = Trails.application!;
    app.config.setRoot(new URL("./fixtures/boot-app", import.meta.url).pathname);

    await Trails.initialize();
    const order = app.initializers.tsort().map((i) => i.name);
    expect(order.indexOf("setup_main_autoloader")).toBeGreaterThan(
      order.indexOf("action_controller.set_helpers_path"),
    );

    const [status, headers, body] = await (rbFSend(app.app(), "call", {
      REQUEST_METHOD: "GET",
      PATH_INFO: "/posts/show",
      HTTP_ACCEPT: "*/*",
    }) as Promise<RackResponse>);
    const html = [...(body as Iterable<string>)].join("");
    expect(status).toBe(200);
    expect(hashAref(headers, "content-type")).toMatch(/text\/html/);
    expect(html).toContain("<h1>Posts</h1>");
    expect(html).toContain("<p>Hello from TSE</p>");
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("&lt;span class=&quot;badge&quot;&gt;ready&lt;/span&gt;");
    expect(html).toContain("&lt;em&gt;rendered&lt;/em&gt;");
  }, 15_000);
});
