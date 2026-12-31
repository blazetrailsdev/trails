import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { Flipper as FlipperModule } from "../../lib/flipper.js";
import type { NamedProxy } from "../../lib/named-proxy.js";
import "../spec-helper.js";

const Flipper = FlipperModule as typeof FlipperModule & { crossApp: NamedProxy };

describe("named Flipper instances accessor during configuration replacement", () => {
  it("keeps an accessor defined when the new configuration has the same name", () => {
    Flipper.configure((config) => config.named("cross_app"));

    const replacement = new Flipper.Configuration();
    replacement.named("cross_app");
    Flipper.configuration = replacement;
    const removed = ["crossApp"].filter((name) => !rbObjRespondTo(Flipper, name));

    expect(removed).not.toContain("crossApp");
    expect(Flipper.crossApp.instance).toBeInstanceOf(Flipper.DSL);
  });

  it("still removes accessors for names the new configuration drops", () => {
    Flipper.configure((config) => config.named("cross_app"));

    Flipper.configuration = new Flipper.Configuration();

    expect(Flipper).not.toRespondTo("crossApp");
  });
});
