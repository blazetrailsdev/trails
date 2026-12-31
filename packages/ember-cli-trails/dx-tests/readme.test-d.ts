import { RouteSet, type BaseHelpers } from "@blazetrails/actionpack";
import type { SafeBuffer } from "@blazetrails/activesupport";
import type {} from "@blazetrails/ember-cli-trails/assets";
import { EmberCli, type App } from "@blazetrails/ember-cli-trails";
import { describe, expectTypeOf, it } from "vitest";

describe("EmberCli.configure", () => {
  it("adds an application with its options", () => {
    EmberCli.configure((c) => {
      expectTypeOf(c.app("frontend")).toEqualTypeOf<App>();
      c.app("admin", { path: "admin", packageManager: "pnpm", devServer: { port: 4200 } });
      // @ts-expect-error `packageManager` is "npm", "yarn" or "pnpm"
      c.app("frontend", { packageManager: "bun" });
    });
  });
});

describe("mountEmberApp", () => {
  it("is a route of the application", () => {
    new RouteSet().draw(function () {
      this.mountEmberApp("frontend", { to: "/" });
      this.mountEmberAssets("frontend", { to: "/" });
      // @ts-expect-error Ruby raises ArgumentError: missing keyword: :to
      this.mountEmberApp("frontend", {});
    });
  });
});

describe("the view helpers", () => {
  it("render the application, or its tags", async () => {
    const view = {} as BaseHelpers;
    const page = view.renderEmberApp("frontend", async (head, body) => {
      await head.append(() => "<title>Trails</title>");
      // @ts-expect-error Ruby raises NoMethodError: undefined method 'add' for a Block
      await body.add("<p>Written by Trails</p>");
    });
    expectTypeOf(await page).toEqualTypeOf<SafeBuffer>();
    expectTypeOf(await view.includeEmberScriptTags("frontend")).toEqualTypeOf<SafeBuffer | null>();
  });
});
