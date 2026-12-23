import { describe, expect, it } from "vitest";

import { Crass } from "../../lib/crass.js";
import { Parser as CP } from "../../lib/crass/parser.js";

describe("Crass", () => {
  it("parse_properties() should call Crass::Parser.parse_properties", () => {
    expect(Crass.parseProperties("a:b; c:d 42!important;\n")).toEqual(
      CP.parseProperties("a:b; c:d 42!important;\n"),
    );

    expect(Crass.parseProperties(";; /**/ ; ;", { preserveComments: true })).toEqual(
      CP.parseProperties(";; /**/ ; ;", { preserveComments: true }),
    );
  });

  it("parse() should call Crass::Parser.parse_stylesheet", () => {
    expect(Crass.parse(" /**/ .foo {} #bar {}")).toEqual(
      CP.parseStylesheet(" /**/ .foo {} #bar {}"),
    );

    expect(Crass.parse(" /**/ .foo {} #bar {}", { preserveComments: true })).toEqual(
      CP.parseStylesheet(" /**/ .foo {} #bar {}", { preserveComments: true }),
    );
  });
});
