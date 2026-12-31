import { RouteSet } from "@blazetrails/actionpack";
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
      // @ts-expect-error Ruby raises ArgumentError: missing keyword: :to
      this.mountEmberApp("frontend", {});
    });
  });
});
