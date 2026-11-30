import { describe, expect, it } from "vitest";
import "./test-helper.js";
import { DependencyTracker } from "../lib/jbuilder-dependency-tracker.js";

class FakeTemplate {
  readonly source: string;
  readonly handler: string;

  constructor(source: string, handler = ":jbuilder") {
    [this.source, this.handler] = [source, handler];
  }
}

describe("JbuilderDependencyTrackerTest", () => {
  const makeTracker = (name: string, source: string) => {
    const template = new FakeTemplate(source);
    return new DependencyTracker(name, template);
  };

  const trackDependencies = (source: string) =>
    makeTracker("jbuilder_template", source).dependencies();

  it("detects dependency via direct partial! call", () => {
    const dependencies = trackDependencies(`
        await json.partialBang('path/to/partial', { foo: bar })
        await json.partialBang('path/to/another/partial', { fizz: buzz })
    `);

    expect(dependencies).toEqual(["path/to/partial", "path/to/another/partial"]);
  });

  it("detects dependency via direct partial! call with parens", () => {
    const dependencies = trackDependencies(`
        await json.partialBang("path/to/partial")
    `);

    expect(dependencies).toEqual(["path/to/partial"]);
  });

  it("detects partial with options (1.9 style)", () => {
    const dependencies = trackDependencies(`
        await json.partialBang({ hello: 'world', partial: 'path/to/partial', foo: 'bar' })
    `);

    expect(dependencies).toEqual(["path/to/partial"]);
  });

  it("detects partial with options (1.8 style)", () => {
    const dependencies = trackDependencies(`
        json.partial! :hello => 'world', :partial => 'path/to/partial', :foo => :bar
    `);

    expect(dependencies).toEqual(["path/to/partial"]);
  });

  it("detects partial in indirect collection calls", () => {
    const dependencies = trackDependencies(`
        await json.comments(this.post.comments, { partial: 'comments/comment', as: 'comment' })
    `);

    expect(dependencies).toEqual(["comments/comment"]);
  });

  it("detects explicit dependency", () => {
    const dependencies = trackDependencies(`
        // # Template Dependency: path/to/partial
        await json.foo('bar')
    `);

    expect(dependencies).toEqual(["path/to/partial"]);
  });
});
