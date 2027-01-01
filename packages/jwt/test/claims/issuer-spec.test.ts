import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { describe, expect, it } from "vitest";
import { Issuer } from "../../lib/claims/issuer.js";
import { InvalidIssuerError } from "../../lib/error.js";

describe("JWT::Claims::Issuer", () => {
  const startsWithRuby = (iss: string) => iss.startsWith("ruby");
  const verifyBang = (issuers: unknown, payload: unknown = { iss: "ruby-jwt-gem" }) =>
    new Issuer({ issuers }).verifyBang({ context: { payload } });
  const raised = (message: RegExp) =>
    expect.toSatisfy((e) => e instanceof InvalidIssuerError && message.test(e.message));

  describe("when expected issuer is a string that matches the payload", () => {
    it("passes validation", () => {
      verifyBang("ruby-jwt-gem");
    });
  });

  describe("when expected issuer is a string that does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang("ruby-jwt-gem", { iss: "mismatched-issuer" })).toThrow(
        new InvalidIssuerError(
          'Invalid issuer. Expected ["ruby-jwt-gem"], received mismatched-issuer',
        ),
      );
    });
  });

  describe("when payload does not contain any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang("ruby-jwt-gem", {})).toThrow(
        new InvalidIssuerError('Invalid issuer. Expected ["ruby-jwt-gem"], received <none>'),
      );
    });
  });

  describe("when payload is not a Hash", () => {
    for (const nonHashPayload of [["x"], 42, null, "iss"]) {
      describe(`when payload is ${rbInspect(nonHashPayload)}`, () => {
        it("raises JWT::InvalidIssuerError", () => {
          expect(() => verifyBang("ruby-jwt-gem", nonHashPayload)).toThrow(
            new InvalidIssuerError('Invalid issuer. Expected ["ruby-jwt-gem"], received <none>'),
          );
        });
      });
    }

    describe("when payload is a String containing the expected issuer", () => {
      it("raises JWT::InvalidIssuerError", () => {
        expect(() => verifyBang("iss", "iss")).toThrow(
          new InvalidIssuerError('Invalid issuer. Expected ["iss"], received <none>'),
        );
      });
    });

    describe("when issuer is given as a Proc", () => {
      it("raises JWT::InvalidIssuerError without calling the Proc", () => {
        expect(() => verifyBang(startsWithRuby, ["x"])).toThrow(raised(/received <none>/));
      });
    });
  });

  describe("when the issuer is not a String", () => {
    const payload = { iss: 42 };

    describe("when the expected issuer is the same value", () => {
      it("passes validation", () => {
        verifyBang(42, payload);
      });
    });

    describe("when the same value is one of the expected issuers", () => {
      it("passes validation", () => {
        verifyBang([42, "other"], payload);
      });
    });

    describe("when the expected issuer is the value as a String", () => {
      it("raises JWT::InvalidIssuerError", () => {
        expect(() => verifyBang("42", payload)).toThrow(
          new InvalidIssuerError('Invalid issuer. Expected ["42"], received 42'),
        );
      });
    });

    describe("when issuer is given as a Proc", () => {
      it("raises JWT::InvalidIssuerError without calling the Proc", () => {
        expect(() => verifyBang(startsWithRuby, payload)).toThrow(raised(/received 42$/));
      });
    });

    describe("when issuer is given as a RegExp", () => {
      it("raises JWT::InvalidIssuerError", () => {
        expect(() => verifyBang(/42/, payload)).toThrow(
          raised(/Expected \[\/42\/\], received 42$/),
        );
      });
    });
  });

  describe("when the issuer is false", () => {
    it("raises JWT::InvalidIssuerError naming the received value", () => {
      expect(() => verifyBang("ruby-jwt-gem", { iss: false })).toThrow(
        new InvalidIssuerError('Invalid issuer. Expected ["ruby-jwt-gem"], received false'),
      );
    });
  });

  describe("when nil is one of the expected issuers", () => {
    describe("when payload does not contain any issuer", () => {
      it("raises JWT::InvalidIssuerError", () => {
        expect(() => verifyBang([null], {})).toThrow(
          new InvalidIssuerError("Invalid issuer. Expected [nil], received <none>"),
        );
      });
    });
  });

  describe("when expected issuer is an array that matches the payload", () => {
    it("passes validation", () => {
      verifyBang(["first", "ruby-jwt-gem", "third"]);
    });
  });

  describe("when expected issuer is an array that does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(["first", "second"])).toThrow(
        new InvalidIssuerError(
          'Invalid issuer. Expected ["first", "second"], received ruby-jwt-gem',
        ),
      );
    });
  });

  describe("when expected issuer is an array and payload does not have any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(["first", "second"], {})).toThrow(
        new InvalidIssuerError('Invalid issuer. Expected ["first", "second"], received <none>'),
      );
    });
  });

  describe("when issuer is given as a RegExp", () => {
    it("passes validation", () => {
      verifyBang(/^(first|ruby-jwt-gem|third)$/);
    });
  });

  describe("when issuer is given as a RegExp and does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(/^(first|second)$/, { iss: "mismatched-issuer" })).toThrow(
        new InvalidIssuerError(
          "Invalid issuer. Expected [/^(first|second)$/], received mismatched-issuer",
        ),
      );
    });
  });

  describe("when issuer is given as a RegExp and payload does not have any issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(/^(first|second)$/, {})).toThrow(
        new InvalidIssuerError("Invalid issuer. Expected [/^(first|second)$/], received <none>"),
      );
    });
  });

  describe("when issuer is given as a Proc", () => {
    it("passes validation", () => {
      verifyBang(startsWithRuby);
    });
  });

  describe("when issuer is given as a Proc and does not match the payload", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang(startsWithRuby, { iss: "mismatched-issuer" })).toThrow(
        /received mismatched-issuer/,
      );
    });
  });

  describe("when issuer is given as a Proc and payload does not have any issuer", () => {
    it("raises JWT::InvalidIssuerError without calling the Proc", () => {
      expect(() => verifyBang(startsWithRuby, {})).toThrow(raised(/received <none>/));
    });
  });

  describe("when issuer is given as a Proc that accepts a missing issuer", () => {
    it("raises JWT::InvalidIssuerError", () => {
      expect(() => verifyBang((iss: unknown) => iss == null, {})).toThrow(
        raised(/received <none>/),
      );
    });
  });

  describe("when issuer is given as a Method instance", () => {
    const issuerStartWithRuby = rbObjMethod({ startsWithRuby }, "startsWithRuby");

    it("passes validation", () => {
      verifyBang(issuerStartWithRuby);
    });

    describe("when payload does not have any issuer", () => {
      it("raises JWT::InvalidIssuerError without calling the Method", () => {
        expect(() => verifyBang(issuerStartWithRuby, {})).toThrow(raised(/received <none>$/));
      });
    });

    describe("when the issuer is not a String", () => {
      it("raises JWT::InvalidIssuerError without calling the Method", () => {
        expect(() => verifyBang(issuerStartWithRuby, { iss: 42 })).toThrow(raised(/received 42$/));
      });
    });
  });
});
