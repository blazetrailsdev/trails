import type { Json } from "../test-helper.js";
import { describe, expect, it, vi } from "vitest";
import "../test-helper.js";
import { RawJson } from "../../lib/index.js";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { JSON } from "@blazetrails/ruby-compat/json";

describe("InertiaRails::RawJson", () => {
  describe("#to_json", () => {
    it("returns the raw JSON string", () => {
      const raw = new RawJson("[1,2,3]");
      expect(ActiveSupportJSON.encode(raw)).toBe("[1,2,3]");
    });
  });

  describe("#as_json", () => {
    describe("when the encoder embeds fragments", () => {
      it("hands the encoder a JSON::Fragment to write as it is", () => {
        const json = '{"items":[1,2,3]}';
        const raw = new RawJson(json);
        expect(raw.asJson()).toEqual(new JSON.Fragment(json));
        expect(ActiveSupportJSON.encode({ data: raw })).toEqual(`{"data":${json}}`);
      });
    });

    describe("when the encoder does not embed fragments", () => {
      it("returns the parsed data for the encoder to serialize again", () => {
        vi.spyOn(RawJson, "isEncoderEmbedsFragments").mockReturnValue(false);
        const json = '{"items":[1,2,3]}';
        const raw = new RawJson(json);
        expect(raw.asJson()).toEqual({ items: [1, 2, 3] });
        expect(ActiveSupportJSON.encode({ data: raw })).toEqual(`{"data":${json}}`);
      });
    });
  });

  describe("embedding in JSON.generate", () => {
    it("embeds the raw string without double-escaping", () => {
      const raw = new RawJson('{"items":[1,2,3]}');
      const hash = { component: "Test", props: { data: raw, name: "Bob" } };
      const json = JSON.generate(hash);
      const parsed: Json = JSON.parse(json) as Json;
      expect(parsed.props.data).toEqual({ items: [1, 2, 3] });
      expect(parsed.props.name).toBe("Bob");
    });

    it("embeds arrays correctly", () => {
      const raw = new RawJson('[{"id":1},{"id":2}]');
      const hash = { items: raw };
      const parsed: Json = JSON.parse(JSON.generate(hash)) as Json;
      expect(parsed.items).toEqual([{ id: 1 }, { id: 2 }]);
    });
  });

  describe("embedding in ActiveSupport::JSON.encode", () => {
    it("embeds the raw string without double-escaping", () => {
      const raw = new RawJson('{"items":[1,2,3]}');
      const hash = { component: "Test", props: { data: raw } };
      const parsed: Json = JSON.parse(ActiveSupportJSON.encode(hash)) as Json;
      expect(parsed.props.data).toEqual({ items: [1, 2, 3] });
    });
  });

  describe("embedding in Hash#to_json", () => {
    it("embeds the raw string without double-escaping", () => {
      const raw = new RawJson("[1,2,3]");
      const hash = { data: raw };
      const parsed: Json = JSON.parse(globalThis.JSON.stringify(hash)) as Json;
      expect(parsed.data).toEqual([1, 2, 3]);
    });
  });

  describe(".encoder_embeds_fragments?", () => {
    it("is true where Active Support embeds JSON::Fragment values (Active Support 8.1+)", () => {
      expect(RawJson.isEncoderEmbedsFragments()).toBe(true);
    });
  });
});
