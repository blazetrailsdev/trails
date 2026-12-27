import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { Trails } from "@blazetrails/trailties";
import { describe, expect, it } from "vitest";
import { SourceLocator } from "../../../lib/devtools/source-locator.js";
import "../../test-helper.js";

describe("InertiaRails::Devtools::SourceLocator", () => {
  it("has no source when no public method backs the action", () => {
    const hidden = class {
      private index?: undefined;
    };

    expect(SourceLocator.methodSource(class {}, "index")).toBeNull();
    expect(SourceLocator.methodSource(hidden, "index")).toBeNull();
  });

  it("skips gems installed inside the app", () => {
    const root = String(Trails.root());
    const gemFrame = { absolutePath: `${root}/node_modules/alba/lib/alba.js` };
    const appFrame = { absolutePath: `${root}/app/x.js`, lineno: 7 };

    expect(SourceLocator.callerSource([gemFrame, appFrame] as never)).toEqual({
      file: `${root}/app/x.js`,
      line: 7,
    });
  });

  describe(".key_sources", () => {
    it("finds the line of each key inside the call, or falls back to the call", async () => {
      await Dir.mktmpdir(null, null, {}, async (dir: string) => {
        const file = File.join(dir, "controller.ts");
        File.write(
          file,
          `this.render({ inertia: "Users/Show", props: {
  user: User.findBy({ name: params.get("name") }),
  name: "Brandon",
  "title": "Hi",
  auth: { badge: "A" },
} })
`,
        );
        const sources = await SourceLocator.keySources({ file, line: 1 }, [
          "name",
          "title",
          "auth.badge",
          "missing",
        ]);

        expect(
          Object.fromEntries(Object.entries(sources).map(([key, source]) => [key, source.line])),
        ).toEqual({ name: 3, title: 4, "auth.badge": 5, missing: 1 });
      });
    });
  });
});
