import { describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { Parser, type ParseOptions } from "../../lib/lines/parser.js";

describe("Lines::Parser", () => {
  function expectLoad(str: string, opts: ParseOptions = {}) {
    return expect(Parser.parse(str, opts));
  }

  it("can load stuff", () => {
    expectLoad("foo=bar bar=33").toEqual({ foo: "bar", bar: 33 });
  });

  it("handles max_depth items", () => {
    expectLoad("x=[...]").toEqual({ x: ["..."] });
    expectLoad("x={...}").toEqual({ x: { "...": "" } });
  });

  it("handles unfinished lines", () => {
    expectLoad("x=foo ").toEqual({ x: "foo" });
  });

  it("handles \\n at the end of line", () => {
    expectLoad("x=foo\n").toEqual({ x: "foo" });
  });

  it("treats missing value in a pair as an empty string", () => {
    expectLoad("x=").toEqual({ x: "" });
  });

  it("has non-greedy string parsing", () => {
    expectLoad('x="#t" bar="baz"').toEqual({ x: "#t", bar: "baz" });
  });

  it("unscapes quotes in quoted strings", () => {
    expectLoad("x='foo\\'bar'").toEqual({ x: "foo'bar" });
    expectLoad('x="foo\\"bar"').toEqual({ x: 'foo"bar' });
  });

  it("doesn't parse literals when they are keys", () => {
    expectLoad("3=4").toEqual({ "3": 4 });
  });

  it("handles some random stuff", () => {
    expectLoad("=").toEqual({ "": "" });
    expectLoad('"\\""=zzz').toEqual({ '"': "zzz" });
  });

  it("knows how to restore iso time", () => {
    expectLoad("at=2013-07-12T21:33:47Z").toEqual({ at: Time.at(1373664827).utc() });
  });

  it("can symbolize the names", () => {
    expectLoad("foo=bar", { symbolizeNames: true }).toEqual(
      new Hash<symbol, unknown>().set(Symbol.for("foo"), "bar"),
    );
  });

  it.fails("restores escaped characters from a string", () => {
    expectLoad("'\\r\\n\\t'='\\r\\n\\t'").toEqual({ "\r\n\t": "\r\n\t" });
  });

  it("parses sample log lines", () => {
    expectLoad("commit=716f337").toEqual({ commit: "716f337" });

    const line =
      "at=2013-07-12T21:33:47Z commit=716f337 sql=\"SELECT FROM_UNIXTIME(UNIX_TIMESTAMP(created_at) - UNIX_TIMESTAMP(created_at)%(300)) as timestamp FROM `job_queue_logs` WHERE `job_queue_logs`.`account_id` = 'effe376baf553c590c02090abe512278' AND (created_at >= '2013-06-28 16:56:12') GROUP BY timestamp\" elapsed=[31.9 ms]\n";
    expectLoad(line).toEqual({
      at: Time.at(1373664827).utc(),
      commit: "716f337",
      sql: "SELECT FROM_UNIXTIME(UNIX_TIMESTAMP(created_at) - UNIX_TIMESTAMP(created_at)%(300)) as timestamp FROM `job_queue_logs` WHERE `job_queue_logs`.`account_id` = 'effe376baf553c590c02090abe512278' AND (created_at >= '2013-06-28 16:56:12') GROUP BY timestamp",
      elapsed: [31.9, "ms"],
    });
  });
});
