import { beforeEach, describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { Event } from "../../lib/logstash-event/event.js";

describe("LogStash::Event", () => {
  let subject: Event;

  beforeEach(() => {
    subject = new Event({
      "@timestamp": Time.xmlschema("2013-01-01T00:00:00.000Z"),
      type: "sprintf",
      message: "hello world",
      tags: ["tag1"],
      source: "/home/foo",
      a: "b",
      c: {
        d: "f",
        e: { f: "g" },
      },
      f: { g: { h: "i" } },
      j: new Map<unknown, unknown>([
        ["k1", "v"],
        ["k2", ["w", "x"]],
        ["k3", { "4": "m" }],
        [5, 6],
        ["5", 7],
      ]),
    });
  });

  describe("#sprintf", () => {
    it("should report a unix timestamp for %{+%s}", () => {
      expect(subject.sprintf("%{+%s}")).toEqual("1356998400");
    });

    it.skipIf(!("java" in globalThis))("should report a time with %{+format} syntax", () => {
      expect(subject.sprintf("%{+YYYY}")).toEqual("2013");
      expect(subject.sprintf("%{+MM}")).toEqual("01");
      expect(subject.sprintf("%{+HH}")).toEqual("00");
    });

    it("should report fields with %{field} syntax", () => {
      expect(subject.sprintf("%{type}")).toEqual("sprintf");
      expect(subject.sprintf("%{message}")).toEqual(subject.get("message"));
    });

    it("should print deep fields", () => {
      expect(subject.sprintf("%{[j][k1]}")).toEqual("v");
      expect(subject.sprintf("%{[j][k2][0]}")).toEqual("w");
    });

    it("should be able to take a non-string for the format", () => {
      expect(subject.sprintf(2)).toEqual("2");
    });
  });

  describe("#[]", () => {
    it("should fetch data", () => {
      expect(subject.get("type")).toEqual("sprintf");
    });

    it("should fetch fields", () => {
      expect(subject.get("a")).toEqual("b");
      expect((subject.get("c") as Record<string, unknown>).d).toEqual("f");
    });

    it("should fetch deep fields", () => {
      expect(subject.get("[j][k1]")).toEqual("v");
      expect(subject.get("[c][d]")).toEqual("f");
      expect(subject.get("[f][g][h]")).toEqual("i");
      expect(subject.get("[j][k3][4]")).toEqual("m");
      expect(subject.get("[j][5]")).toEqual(7);
    });

    it.skipIf(!process.env.SPEEDTEST)("should be fast?", () => {
      for (let i = 0; i < 2; i++) {
        const start = performance.now();
        for (let j = 0; j < 100000; j++) subject.get("[j][k1]");
        console.log(`Duration: ${(performance.now() - start) / 1000}`);
      }
    });
  });

  describe("#append", () => {
    it("should append strings to an array", () => {
      subject.append(new Event({ message: "another thing" }));
      expect(subject.get("message")).toEqual(["hello world", "another thing"]);
    });

    it("should concatenate tags", () => {
      subject.append(new Event({ tags: ["tag2"] }));
      expect(subject.get("tags")).toEqual(["tag1", "tag2"]);
    });

    describe("when event field is nil", () => {
      it("should add single value as string", () => {
        subject.append(new Event({ field1: "append1" }));
        expect(subject.get("field1")).toEqual("append1");
      });

      it("should add multi values as array", () => {
        subject.append(new Event({ field1: ["append1", "append2"] }));
        expect(subject.get("field1")).toEqual(["append1", "append2"]);
      });
    });

    describe("when event field is a string", () => {
      beforeEach(() => {
        subject.set("field1", "original1");
      });

      it("should append string to values, if different from current", () => {
        subject.append(new Event({ field1: "append1" }));
        expect(subject.get("field1")).toEqual(["original1", "append1"]);
      });

      it("should not change value, if appended value is equal current", () => {
        subject.append(new Event({ field1: "original1" }));
        expect(subject.get("field1")).toEqual("original1");
      });

      it("should concatenate values in an array", () => {
        subject.append(new Event({ field1: ["append1"] }));
        expect(subject.get("field1")).toEqual(["original1", "append1"]);
      });

      it("should join array, removing duplicates", () => {
        subject.append(new Event({ field1: ["append1", "original1"] }));
        expect(subject.get("field1")).toEqual(["original1", "append1"]);
      });
    });

    describe("when event field is an array", () => {
      beforeEach(() => {
        subject.set("field1", ["original1", "original2"]);
      });

      it("should append string values to array, if not present in array", () => {
        subject.append(new Event({ field1: "append1" }));
        expect(subject.get("field1")).toEqual(["original1", "original2", "append1"]);
      });

      it("should not append string values, if the array already contains it", () => {
        subject.append(new Event({ field1: "original1" }));
        expect(subject.get("field1")).toEqual(["original1", "original2"]);
      });

      it("should join array, removing duplicates", () => {
        subject.append(new Event({ field1: ["append1", "original1"] }));
        expect(subject.get("field1")).toEqual(["original1", "original2", "append1"]);
      });
    });
  });
});
