import { describe, it, expect } from "vitest";
import { inlinedFromIn, TAG } from "../../lib/api-compare/inlined-from-tags.js";
import { SOURCES } from "../../../../vendor/sources.js";
import { activeVersion } from "../../lib/vendored-sources.js";

const RAILS = `rails/${activeVersion(SOURCES.find((s) => s.name === "rails")!)}`;

const API = `ActiveModel::API#initialize ${RAILS}/activemodel/lib/active_model/api.rb:80-84`;
const CORE = `ActiveRecord::Core#initialize ${RAILS}/activerecord/lib/active_record/core.rb:471-482`;

describe("inlinedFromIn", () => {
  it("reads the one-line form", () => {
    expect(inlinedFromIn(`/** ${TAG} ${API} */`)).toEqual([
      {
        module: "ActiveModel::API",
        hook: "initialize",
        source: "rails",
        version: "v8.1.4.1",
        file: "activemodel/lib/active_model/api.rb",
        firstLine: 80,
        lastLine: 84,
      },
    ]);
  });

  it("reads the multi-line form in written order, without sorting", () => {
    const tags = inlinedFromIn(`/**\n * @internal\n * ${TAG} ${CORE}\n * ${TAG} ${API}\n */`);
    expect(tags.map((t) => t.module)).toEqual(["ActiveRecord::Core", "ActiveModel::API"]);
  });

  it("reads `new` on a ClassMethods module", () => {
    const [tag] = inlinedFromIn(
      `/** ${TAG} ActiveRecord::Inheritance::ClassMethods#new ${RAILS}/activerecord/lib/active_record/inheritance.rb:56-78 */`,
    );
    expect([tag.module, tag.hook]).toEqual(["ActiveRecord::Inheritance::ClassMethods", "new"]);
  });

  it("reads a module method whose super an includer's method inlines", () => {
    const [tag] = inlinedFromIn(
      `/** ${TAG} ActionView::Helpers::ActiveModelInstanceTag#content_tag ${RAILS}/actionview/lib/action_view/helpers/active_model_helper.rb:20-22 */`,
    );
    expect([tag.module, tag.hook]).toEqual([
      "ActionView::Helpers::ActiveModelInstanceTag",
      "content_tag",
    ]);
  });

  it.each([
    ["a bare tag", `${TAG}`],
    ["a name with no method", `${TAG} ActiveModel::API ${RAILS}/a.rb:1-2`],
    ["a lowercase module", `${TAG} api#initialize ${RAILS}/a.rb:1-2`],
    ["`new` off a ClassMethods module", `${TAG} ActiveRecord::Inheritance#new ${RAILS}/a.rb:1-2`],
    ["no citation", `${TAG} ActiveModel::API#initialize`],
    [
      "a citation spelling vendor/",
      `${TAG} ActiveModel::API#initialize vendor/rails/v8.1.4.1/a.rb:1-2`,
    ],
    ["a citation with one line", `${TAG} ActiveModel::API#initialize ${RAILS}/a.rb:80`],
    ["a backwards span", `${TAG} ActiveModel::API#initialize ${RAILS}/a.rb:84-80`],
    ["trailing prose", `${TAG} ${API} — PERMANENT`],
  ])("surfaces %s as malformed", (_what, line) => {
    expect(() => inlinedFromIn(`/**\n * ${line}\n */`, { fileName: "m.ts", startLine: 7 })).toThrow(
      /@inlinedFrom is malformed: m\.ts:8/,
    );
  });
});
