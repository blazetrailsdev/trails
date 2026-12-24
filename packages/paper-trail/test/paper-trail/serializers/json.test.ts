import { beforeEach, describe, expect, it } from "vitest";
import "../../spec-helper.js";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { Nodes } from "@blazetrails/arel";
import { PaperTrail } from "@blazetrails/paper-trail";
import { kernelRand } from "@blazetrails/ruby-compat/kernel-rand";
import { FFaker } from "../../support/ffaker.js";
import { arelValue } from "../../support/pt-arel-helpers.js";

const { JSON } = PaperTrail.Serializers;

describe("JSON", () => {
  let wordHash: Record<string, string>;
  let wordArray: string[];

  beforeEach(() => {
    wordHash = Object.fromEntries([1, 2, 3, 4].map((i) => [`key${i}`, FFaker.Lorem.word()]));
    wordArray = Array.from({ length: 4 + Number(kernelRand(5)) }, () => FFaker.Lorem.word());
  });

  describe(".load", () => {
    it("deserialize JSON to Ruby", () => {
      expect(JSON.load(ActiveSupportJSON.encode(wordHash))).toEqual(wordHash);
      expect(JSON.load(ActiveSupportJSON.encode(wordArray))).toEqual(wordArray);
    });
  });

  describe(".dump", () => {
    it("serializes Ruby to JSON", () => {
      expect(JSON.dump(wordHash)).toBe(ActiveSupportJSON.encode(wordHash));
      expect(JSON.dump(wordArray)).toBe(ActiveSupportJSON.encode(wordArray));
    });
  });

  describe(".where_object_condition", () => {
    describe("when value is a string", () => {
      it("construct correct WHERE query", () => {
        const matches = JSON.whereObjectCondition(
          PaperTrail.Version.arelTable.get("object"),
          "arg1",
          "Val 1",
        ) as Nodes.Matches;
        expect(matches.constructor === Nodes.Matches).toBe(true);
        expect(arelValue(matches.right)).toBe('%"arg1":"Val 1"%');
      });
    });

    describe("when value is null", () => {
      it("construct correct WHERE query", () => {
        const matches = JSON.whereObjectCondition(
          PaperTrail.Version.arelTable.get("object"),
          "arg1",
          null,
        ) as Nodes.Matches;
        expect(matches.constructor === Nodes.Matches).toBe(true);
        expect(arelValue(matches.right)).toBe('%"arg1":null%');
      });
    });

    describe("when value is a number", () => {
      it("construct correct WHERE query", () => {
        const grouping = JSON.whereObjectCondition(
          PaperTrail.Version.arelTable.get("object"),
          "arg1",
          -3.5,
        ) as Nodes.Grouping;
        expect(grouping.constructor === Nodes.Grouping).toBe(true);
        const disjunction = grouping.expr as Nodes.Or;
        expect(disjunction).toBeInstanceOf(Nodes.Or);
        const djLeft = disjunction.left as Nodes.Matches;
        expect(djLeft).toBeInstanceOf(Nodes.Matches);
        expect(arelValue(djLeft.right)).toBe('%"arg1":-3.5,%');
        const djRight = disjunction.right as Nodes.Matches;
        expect(djRight).toBeInstanceOf(Nodes.Matches);
        expect(arelValue(djRight.right)).toBe('%"arg1":-3.5}%');
      });
    });
  });
});
