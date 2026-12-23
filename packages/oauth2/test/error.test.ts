import type {} from "@blazetrails/vitest-matchers";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { rbStrLines } from "@blazetrails/ruby-compat/string/each";
import { beforeEach, describe, expect, it } from "vitest";
import { Headers } from "../lib/connection.js";
import { OAuth2 } from "../lib/oauth2.js";

const lines = (string: string) => rbStrLines({ string }) as string[];
type Params = Record<string, unknown>;

class StirredHash extends Hash<string, unknown> {
  toStr(): string {
    return '{"hello":"\uFFFD Cool \uFFFD StirredHash"}';
  }
}

const XML = `
<things>
<thing id="101">
<name>\uFFFD Cool \uFFFD XmledString</name>
</thing>
</things>
`;

const binary = (body: string, target?: string): Uint8Array => {
  const bytes = (string: string) => [...new TextEncoder().encode(string)];
  if (target === undefined) return Uint8Array.from(bytes(body));
  const [before, ...after] = body.split(target);
  return Uint8Array.from([
    ...bytes(before),
    ...after.flatMap((part) => [0xad, ...bytes(" invalid "), 0xad, ...bytes(part)]),
  ]);
};

describe("OAuth2::Error", () => {
  let responseHeaders: Record<string, string>;
  let responseHash: Params;

  const buildResponse = (body: unknown) =>
    new OAuth2.Response({ status: 418, headers: new Headers(responseHeaders), body });
  const subject = (body: unknown = JSON.generate(responseHash)) =>
    new OAuth2.Error(buildResponse(body));

  beforeEach(() => {
    responseHeaders = { "Content-Type": "application/json" };
    responseHash = { text: "Coffee brewing failed" };
  });

  it("sets the response object to #response on self", () => {
    const response = buildResponse(JSON.generate(responseHash));
    const error = new OAuth2.Error(response);
    expect(error.response).toBe(response);
  });

  describe("attr_readers", () => {
    it("has code", () => {
      expect(subject()).toRespondTo("code");
    });

    it("has description", () => {
      expect(subject()).toRespondTo("description");
    });

    it("has response", () => {
      expect(subject()).toRespondTo("response");
    });
  });

  const itReplacesInvalidCharacters = (target = "stout") =>
    describe("with invalid characters present", () => {
      it("replaces them", () => {
        const responseBody = binary(JSON.generate(responseHash), target);

        expect(subject(responseBody).message).toContain("\uFFFD invalid \uFFFD");
      });
    });

  const itReplacesUndefinedCharacters = () =>
    describe("with undefined characters present", () => {
      beforeEach(() => {
        responseHash["error_description"] += ": 'A magical voyage of tea 🍵'";
      });

      it("replaces them", () => {
        const responseBody = binary(JSON.generate(responseHash));

        expect(subject(responseBody).message).toContain("tea \uFFFD");
      });
    });

  const itDoesNotEncodeAHash = () =>
    describe("when the response is not an encodable thing", () => {
      const responseBody = { text: "Coffee brewing failed" };

      beforeEach(() => {
        responseHeaders = { "Content-Type": "who knows" };
        expect(responseBody).not.toRespondTo("encode");
      });

      it("does not try to encode the message string", () => {
        expect(subject(responseBody).message).toBe(rbObjAsString(responseBody));
      });
    });

  describe("when the response is parsed", () => {
    describe("when the response has an error and error_description", () => {
      beforeEach(() => {
        responseHash["error_description"] = "Short and stout";
        responseHash["error"] = "i_am_a_teapot";
      });

      it("sets the code attribute", () => {
        expect(subject().code).toBe("i_am_a_teapot");
      });

      it("sets the description attribute", () => {
        expect(subject().description).toBe("Short and stout");
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "i_am_a_teapot: Short and stout\n",
          '{"text":"Coffee brewing failed","error_description":"Short and stout","error":"i_am_a_teapot"}',
        ]);
      });

      describe("when the response needs to be encoded", () => {
        itReplacesInvalidCharacters();
        itReplacesUndefinedCharacters();
      });

      itDoesNotEncodeAHash();

      describe("when using :json parser with non-encodable data", () => {
        let responseBody: StirredHash;

        beforeEach(() => {
          responseHeaders = { "Content-Type": "application/hal+json" };
          responseBody = new StirredHash();
          responseBody.set("_links", {
            self: { href: "/orders/523" },
            warehouse: { href: "/warehouse/56" },
            invoice: { href: "/invoices/873" },
          });
          responseBody.set("currency", "USD");
          responseBody.set("status", "shipped");
          responseBody.set("total", 10.2);
          expect(responseBody).not.toRespondTo("forceEncoding");
          expect(responseBody).toRespondTo("toStr");
        });

        it("does not force encode the message", () => {
          expect(subject(responseBody).message).toBe('{"hello":"\uFFFD Cool \uFFFD StirredHash"}');
        });
      });

      describe("when using :xml parser", () => {
        it("parses the XML", () => {
          responseHeaders = { "Content-Type": "text/xml" };

          expect(subject(XML).message).toBe(XML);
        });
      });

      describe("when using :xml parser with non-String-like thing", () => {
        const responseBody = { hello: ":world" };

        beforeEach(() => {
          responseHeaders = { "Content-Type": "text/xml" };
          expect(responseBody).not.toRespondTo("toStr");
        });

        it("just returns the thing if it can", () => {
          expect(subject(responseBody).message).toBe(rbObjAsString({ hello: ":world" }));
        });
      });
    });

    it("sets the code attribute to nil", () => {
      expect(subject().code).toBeNil();
    });

    it("sets the description attribute", () => {
      expect(subject().description).toBeNil();
    });

    describe("when there is no error description", () => {
      beforeEach(() => {
        expect(responseHash).not.toHaveKey("error");
        expect(responseHash).not.toHaveKey("error_description");
      });

      it("does not prepend anything to the message", () => {
        expect(lines(subject().message).length).toBe(1);
        expect(subject().message).toBe('{"text":"Coffee brewing failed"}');
      });

      it("does not set code", () => {
        expect(subject().code).toBeNil();
      });

      it("does not set description", () => {
        expect(subject().description).toBeNil();
      });
    });

    describe("when there is code (error)", () => {
      beforeEach(() => {
        responseHash["error_description"] = "Short and stout";
        responseHash["error"] = "i_am_a_teapot";
        responseHash["status"] = "418";
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "i_am_a_teapot: Short and stout\n",
          JSON.generate({
            text: "Coffee brewing failed",
            error_description: "Short and stout",
            error: "i_am_a_teapot",
            status: "418",
          }),
        ]);
      });

      describe("when the response needs to be encoded", () => {
        itReplacesInvalidCharacters();
        itReplacesUndefinedCharacters();
      });

      itDoesNotEncodeAHash();

      it("sets the code attribute", () => {
        expect(subject().code).toBe("i_am_a_teapot");
      });

      it("sets the description attribute", () => {
        expect(subject().description).toBe("Short and stout");
      });
    });

    describe("when there is code (error) but no error_description", () => {
      beforeEach(() => {
        delete responseHash["error_description"];
        responseHash["error"] = "i_am_a_teapot";
        responseHash["status"] = "418";
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "i_am_a_teapot: \n",
          JSON.generate({ text: "Coffee brewing failed", error: "i_am_a_teapot", status: "418" }),
        ]);
      });

      describe("when the response needs to be encoded", () => {
        itReplacesInvalidCharacters("brewing");
      });

      itDoesNotEncodeAHash();

      it("sets the code attribute from error", () => {
        expect(subject().code).toBe("i_am_a_teapot");
      });

      it("does not set the description attribute", () => {
        expect(subject().description).toBeNil();
      });
    });

    describe("when there is error_description but no code (error)", () => {
      beforeEach(() => {
        responseHash["error_description"] = "Short and stout";
        delete responseHash["error"];
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "Short and stout\n",
          JSON.generate({ text: "Coffee brewing failed", error_description: "Short and stout" }),
        ]);
      });

      describe("when the response needs to be encoded", () => {
        itReplacesInvalidCharacters();
        itReplacesUndefinedCharacters();
      });

      itDoesNotEncodeAHash();

      it("sets the code attribute", () => {
        expect(subject().code).toBeNil();
      });

      it("sets the description attribute", () => {
        expect(subject().description).toBe("Short and stout");
      });
    });
  });

  describe("when the response is simple hash, not parsed", () => {
    const subject = () => new OAuth2.Error(responseHash);

    it("sets the code attribute to nil", () => {
      expect(subject().code).toBeNil();
    });

    it("sets the description attribute", () => {
      expect(subject().description).toBeNil();
    });

    describe("when the response has an error and error_description", () => {
      beforeEach(() => {
        responseHash["error_description"] = "Short and stout";
        responseHash["error"] = "i_am_a_teapot";
      });

      it("sets the code attribute", () => {
        expect(subject().code).toBe("i_am_a_teapot");
      });

      it("sets the description attribute", () => {
        expect(subject().description).toBe("Short and stout");
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "i_am_a_teapot: Short and stout\n",
          rbObjAsString({
            text: "Coffee brewing failed",
            error_description: "Short and stout",
            error: "i_am_a_teapot",
          }),
        ]);
      });

      describe("when using :xml parser with non-String-like thing", () => {
        beforeEach(() => {
          responseHash = {
            hello: ":world",
            error_description: "Short and stout",
            error: "i_am_a_teapot",
          };
          expect(responseHash).not.toRespondTo("toStr");
        });

        it("just returns whatever it can", () => {
          expect(lines(subject().message)).toEqual([
            "i_am_a_teapot: Short and stout\n",
            rbObjAsString({
              hello: ":world",
              error_description: "Short and stout",
              error: "i_am_a_teapot",
            }),
          ]);
        });
      });
    });

    describe("when using :xml parser with non-String-like thing", () => {
      beforeEach(() => {
        responseHash = { hello: ":world" };
        expect(responseHash).not.toRespondTo("toStr");
      });

      it("just returns the thing if it can", () => {
        expect(subject().message).toBe(rbObjAsString({ hello: ":world" }));
      });
    });

    describe("when there is no error description", () => {
      beforeEach(() => {
        expect(responseHash).not.toHaveKey("error");
        expect(responseHash).not.toHaveKey("error_description");
      });

      it("does not prepend anything to the message", () => {
        expect(lines(subject().message).length).toBe(1);
        expect(subject().message).toBe(rbObjAsString({ text: "Coffee brewing failed" }));
      });

      it("does not set code", () => {
        expect(subject().code).toBeNil();
      });

      it("does not set description", () => {
        expect(subject().description).toBeNil();
      });
    });

    describe("when there is code (error)", () => {
      beforeEach(() => {
        responseHash["error_description"] = "Short and stout";
        responseHash["error"] = "i_am_a_teapot";
        responseHash["status"] = "418";
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "i_am_a_teapot: Short and stout\n",
          rbObjAsString({
            text: "Coffee brewing failed",
            error_description: "Short and stout",
            error: "i_am_a_teapot",
            status: "418",
          }),
        ]);
      });

      it("sets the code attribute", () => {
        expect(subject().code).toBe("i_am_a_teapot");
      });

      it("sets the description attribute", () => {
        expect(subject().description).toBe("Short and stout");
      });
    });

    describe("when there is code (error) but no error_description", () => {
      beforeEach(() => {
        delete responseHash["error_description"];
        responseHash["error"] = "i_am_a_teapot";
        responseHash["status"] = "418";
      });

      it("sets the code attribute from error", () => {
        expect(subject().code).toBe("i_am_a_teapot");
      });

      it("does not set the description attribute", () => {
        expect(subject().description).toBeNil();
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "i_am_a_teapot: \n",
          rbObjAsString({ text: "Coffee brewing failed", error: "i_am_a_teapot", status: "418" }),
        ]);
      });
    });

    describe("when there is error_description but no code (error)", () => {
      beforeEach(() => {
        responseHash["error_description"] = "Short and stout";
        delete responseHash["error"];
      });

      it("prepends to the error message with a return character", () => {
        expect(lines(subject().message)).toEqual([
          "Short and stout\n",
          rbObjAsString({ text: "Coffee brewing failed", error_description: "Short and stout" }),
        ]);
      });

      describe("when the response is not an encodable thing", () => {
        beforeEach(() => {
          expect(responseHash).not.toRespondTo("encode");
        });

        it("does not try to encode the message string", () => {
          expect(lines(subject().message)).toEqual([
            "Short and stout\n",
            rbObjAsString({ text: "Coffee brewing failed", error_description: "Short and stout" }),
          ]);
        });
      });

      it("sets the code attribute", () => {
        expect(subject().code).toBeNil();
      });

      it("sets the description attribute", () => {
        expect(subject().description).toBe("Short and stout");
      });
    });
  });

  describe("when the response is not a hash, not parsed", () => {
    const responseThing = [200, "Success"];
    const subject = () => new OAuth2.Error(responseThing);

    it("sets the code attribute to nil", () => {
      expect(subject().code).toBeNil();
    });

    it("sets the description attribute", () => {
      expect(subject().description).toBeNil();
    });

    it("sets the body attribute", () => {
      expect(subject().body).toEqual(responseThing);
    });

    it("sets the response attribute", () => {
      expect(subject().response).toEqual(responseThing);
    });
  });

  describe("when the response does not parse to a hash", () => {
    const responseBody =
      "<!DOCTYPE html><html><head>Hello, I am a teapot</head><body></body></html>";

    beforeEach(() => {
      responseHeaders = { "Content-Type": "text/html" };
      expect(rbObjIsKindOf(buildResponse(responseBody).parsed(), Hash)).toBe(false);
    });

    it("does not do anything to the message", () => {
      expect(lines(subject(responseBody).message).length).toBe(1);
      expect(subject(responseBody).message).toBe(responseBody);
    });

    it("does not set code", () => {
      expect(subject(responseBody).code).toBeNil();
    });

    it("does not set description", () => {
      expect(subject(responseBody).description).toBeNil();
    });
  });

  describe("parsing json", () => {
    it("does not blow up", () => {
      expect(() => JSON.generate(subject())).not.toThrow();
      expect(() => JSON.generate(subject().response)).not.toThrow();
    });
  });
});
