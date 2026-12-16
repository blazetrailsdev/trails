import { describe, it, expect } from "vitest";
import {
  MatchData,
  Simulator,
  type GtgState,
  type TransitionTableLike,
} from "../../../../lib/action-dispatch/journey/gtg/simulator.js";

class FakeTable implements TransitionTableLike {
  constructor(
    private readonly accept: ReadonlySet<number>,
    private readonly memos: Record<number, readonly unknown[]>,
    private readonly nextState: (
      state: GtgState,
      str: string,
      token: string,
      from: number,
      matchesDefault: boolean,
    ) => GtgState,
  ) {}

  move(
    state: GtgState,
    str: string,
    token: string,
    from: number,
    matchesDefault: boolean,
  ): GtgState {
    return this.nextState(state, str, token, from, matchesDefault);
  }

  memo(state: number): readonly unknown[] {
    return this.memos[state] ?? [];
  }

  isAccepting(state: number): boolean {
    return this.accept.has(state);
  }
}

describe("ActionDispatch::Journey::GTG::MatchData", () => {
  it("exposes memos", () => {
    const md = new MatchData(["a", "b"]);
    expect(md.memos).toEqual(["a", "b"]);
  });
});

describe("ActionDispatch::Journey::GTG::Simulator", () => {
  it("yields fallback when no accepting state is reached", () => {
    const tt = new FakeTable(new Set(), {}, () => []);
    const result = new Simulator(tt).memos("/foo", () => ["fallback"]);
    expect(result).toEqual(["fallback"]);
  });

  it("returns concatenated memos for accepting states", () => {
    const tt = new FakeTable(new Set([1]), { 1: ["matched"] }, () => [1, null]);
    const result = new Simulator(tt).memos("/foo", () => ["fallback"]);
    expect(result).toEqual(["matched"]);
  });

  it("ignores accepting states whose dataIndex is non-null", () => {
    const tt = new FakeTable(new Set([1]), { 1: ["matched"] }, () => [1, 0]);
    const result = new Simulator(tt).memos("/foo", () => ["fallback"]);
    expect(result).toEqual(["fallback"]);
  });

  it("scans path delimiters and runs", () => {
    const calls: Array<[number, string, boolean]> = [];
    const tt = new FakeTable(new Set(), {}, (state, _str, token, from, matchesDefault) => {
      calls.push([from, token, matchesDefault]);
      return state;
    });
    new Simulator(tt).memos("/foo.bar", () => []);
    expect(calls).toEqual([
      [0, "/", false],
      [1, "foo", true],
      [4, ".", false],
      [5, "bar", true],
    ]);
  });

  it("scans `?` as its own token", () => {
    const calls: string[] = [];
    const tt = new FakeTable(new Set(), {}, (state, _str, token) => {
      calls.push(token);
      return state;
    });
    new Simulator(tt).memos("/a?b", () => []);
    expect(calls).toEqual(["/", "a", "?", "b"]);
  });
});
