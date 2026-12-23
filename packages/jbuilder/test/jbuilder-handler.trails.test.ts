import "./test-helper.js";
import { describe, expect, it } from "vitest";
import { Base } from "@blazetrails/actionview";
import { TopLevel } from "@blazetrails/activesupport";
import { JbuilderHandler, JbuilderTemplate } from "../lib/jbuilder-template.js";

async function compiledView(this: Base, localAssigns: Record<string, unknown>) {
  const __alreadyDefined = Object.hasOwn(localAssigns, "json");
  const json = __alreadyDefined
    ? (localAssigns.json as Awaited<ReturnType<typeof TopLevel.JbuilderTemplate.new>>)
    : await TopLevel.JbuilderTemplate.new(this);
  if (!__alreadyDefined) return json.targetBang();
}

describe("JbuilderHandler", () => {
  it("builds its template from an actionview Base as the view context", async () => {
    const source = JbuilderHandler.call({ source: "" });
    expect(source).toContain("await TopLevel.JbuilderTemplate.new(this)");
    expect(source).toContain(
      "(localAssigns.json as Awaited<ReturnType<typeof TopLevel.JbuilderTemplate.new>>)",
    );
    const view = Base.empty();
    expect(await compiledView.call(view, {})).toBe("{}");
    expect(TopLevel.JbuilderTemplate).toBe(JbuilderTemplate);
  });
});
