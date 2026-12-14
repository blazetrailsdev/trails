import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { TimezoneDefiner } from "../../lib/format1/timezone-definer.js";

describe("Format1::TimezoneDefiner (trails)", () => {
  it("undefines subsequent_rules, which Format2 defines", () => {
    const definer = new TimezoneDefiner({ dedupe: (string: string) => string } as never);
    expect(rbObjRespondTo(definer, "subsequentRules")).toBe(false);
    expect(() => rbFSend(definer, "subsequentRules")).toThrow(NoMethodError);
    expect(rbObjRespondTo(definer, "transition")).toBe(true);
  });
});
