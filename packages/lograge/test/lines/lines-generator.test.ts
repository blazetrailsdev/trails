import { describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { Generator, type GenerateOptions } from "../../lib/lines/generator.js";

describe("Lines::Generator", () => {
  function expectDump(obj: Record<string, unknown>, opts: GenerateOptions = {}) {
    return expect(Generator.generate(obj, opts));
  }

  it("can dump stuff", () => {
    expectDump({ foo: "bar", bar: 33 }).toEqual("foo=bar bar=33");
  });

  it("handles max_depth items", () => {
    expectDump({ x: [444] }, { maxNesting: 1 }).toEqual("x=[...]");
    expectDump({ x: { y: 444 } }, { maxNesting: 1 }).toEqual("x={...}");
  });

  it("handles max_size items", () => {
    expectDump({ a: "aaa", b: "bbb", c: "cccc" }, { maxBytesize: 18 }).toEqual(
      "a=aaa b=bbb c=cccc",
    );
    expectDump({ a: "aaa", b: "bbb", c: "cccc" }, { maxBytesize: 17 }).toEqual("a=aaa b=bbb ...");
    expectDump({ a: "aaa", b: "bbb", c: "cccc" }, { maxBytesize: 15 }).toEqual("a=aaa b=bbb ...");
    expectDump({ a: "aaa", b: "bbb", c: "cccc" }, { maxBytesize: 14 }).toEqual("a=aaa ...");
  });

  it("treats missing value in a pair as an empty string", () => {
    expectDump({ x: "" }).toEqual("x=");
  });

  it("escapes quotes in quoted strings", () => {
    expectDump({ x: "foo'bar" }).toEqual('x="foo\'bar"');
    expectDump({ x: 'foo"bar' }).toEqual("x='foo\"bar'");
  });

  it("doesn't parse literals when they are keys", () => {
    expectDump({ 3: 4 }).toEqual("3=4");
  });

  it("escapes ambiguous strings", () => {
    expectDump({ x: "4", y: "-3.3" }).toEqual("x='4' y='-3.3'");
    expectDump({ a: "#t", b: "#f", c: "nil" }).toEqual("a='#t' b='#f' c='nil'");
  });

  it("handles some random stuff", () => {
    expectDump({ "": "" }).toEqual("=");
    expectDump({ '"': "zzz" }).toEqual("'\"'=zzz");
  });

  it("escapes various whitespace characters", () => {
    expectDump({ "\r\n\t": "\r\n\t" }).toEqual("'\\r\\n\\t'='\\r\\n\\t'");
  });

  it("generates sample log lines", () => {
    expectDump({ commit: "716f337" }).toEqual("commit=716f337");

    const line =
      "at=2013-07-12T21:33:47Z commit=716f337 sql=\"SELECT FROM_UNIXTIME(UNIX_TIMESTAMP(created_at) - UNIX_TIMESTAMP(created_at)%(300)) as timestamp FROM `job_queue_logs` WHERE `job_queue_logs`.`account_id` = 'effe376baf553c590c02090abe512278' AND (created_at >= '2013-06-28 16:56:12') GROUP BY timestamp\" elapsed=[31.9 ms]";
    expectDump({
      at: Time.at(1373664827).utc(),
      commit: "716f337",
      sql: "SELECT FROM_UNIXTIME(UNIX_TIMESTAMP(created_at) - UNIX_TIMESTAMP(created_at)%(300)) as timestamp FROM `job_queue_logs` WHERE `job_queue_logs`.`account_id` = 'effe376baf553c590c02090abe512278' AND (created_at >= '2013-06-28 16:56:12') GROUP BY timestamp",
      elapsed: [31.9, "ms"],
    }).toEqual(line);
  });
});
