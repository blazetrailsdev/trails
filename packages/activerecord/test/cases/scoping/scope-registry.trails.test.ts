import { describe, it, expect } from "vitest";
import { ScopeRegistry } from "../../../lib/index.js";
import { Topic } from "../../models/topic.js";
import { Developer } from "../../models/developer.js";

describe("ScopeRegistry (trails)", () => {
  it("keys each store by model name, as scoping.rb's Hashes do", () => {
    const registry = new ScopeRegistry();
    const scope = Topic.where({ approved: true });
    registry.setCurrentScope(Topic, scope);

    expect(registry.currentScope(Topic, true)).toBe(scope);
    expect(registry.currentScope(Developer, true)).toBeNull();
  });

  it("sibling async scoping blocks each read their own current scope until they settle", async () => {
    const release: (() => void)[] = [];
    const gate = () => new Promise<void>((resolve) => release.push(resolve));
    const topics = Topic.where({ approved: true });
    const developers = Developer.where({ name: "David" });
    const seen: unknown[][] = [[], []];

    const first = topics.scoping(async () => {
      await gate();
      seen[0].push(ScopeRegistry.currentScope(Topic), ScopeRegistry.currentScope(Developer));
    });
    const second = developers.scoping(async () => {
      seen[1].push(ScopeRegistry.currentScope(Developer));
      await gate();
      seen[1].push(ScopeRegistry.currentScope(Topic), ScopeRegistry.currentScope(Developer));
    });

    release[0]();
    await first;
    release[1]();
    await Promise.all([first, second]);

    expect(seen).toEqual([
      [topics, null],
      [developers, null, developers],
    ]);
    expect(ScopeRegistry.currentScope(Topic)).toBeNull();
    expect(ScopeRegistry.currentScope(Developer)).toBeNull();
  });
});
