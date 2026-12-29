import { describe, expect, it } from "vitest";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { Base } from "../../../lib/action-controller/base.js";
import "../../support/abstract-unit.js";

describe("ParameterEncoding with Symbol names", () => {
  it("skipParameterEncoding and paramEncoding find the action a Symbol names", () => {
    class SymbolNamesController extends Base {
      static {
        this.skipParameterEncoding(":show");
        this.paramEncoding(":index", ":file_path", Encoding.SHIFT_JIS);
      }
    }
    expect(SymbolNamesController.actionEncodingTemplate("show")!.get("any")).toBe(
      Encoding.ASCII_8BIT,
    );
    expect(SymbolNamesController.actionEncodingTemplate("index")!.get("file_path")).toBe(
      Encoding.SHIFT_JIS,
    );
    expect(SymbolNamesController.actionEncodingTemplate(":index")).toBe(
      SymbolNamesController.actionEncodingTemplate("index"),
    );
  });
});
