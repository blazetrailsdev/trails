import { it } from "vitest";
import { ref, tsClass } from "@blazetrails/trailties/template-builder";

it("tsClass takes a Ref, not a string, as extends", () => {
  tsClass({
    name: "User",
    // @ts-expect-error - extends requires a Ref, not a string
    extends: "ApplicationRecord",
    body: [],
  });

  tsClass({
    name: "User",
    extends: ref("Base", "@blazetrails/activerecord"),
    body: [],
  });
});
