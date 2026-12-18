import type {} from "@blazetrails/vitest-matchers";
import { Hashie } from "@blazetrails/hashie/logger";
import { Mash } from "@blazetrails/hashie/mash";
import { Hash } from "@blazetrails/ruby-compat/hash";
import type { Logger } from "@blazetrails/ruby-compat/logger";
import { stringToSym } from "@blazetrails/ruby-compat/symbol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthHash, InfoHash } from "../lib/auth-hash.js";

describe("OmniAuth::AuthHash", () => {
  let subject: AuthHash;
  beforeEach(() => {
    subject = new AuthHash();
  });

  it("converts a supplied info key into an InfoHash object", () => {
    subject.info = { firstName: "Awesome" };
    expect(subject.info).toBeInstanceOf(InfoHash);
    expect(subject.info.firstName).toBe("Awesome");
  });

  it("keeps a supplied InfoHash as is", () => {
    const info = new InfoHash({ name: "Awesome" });
    subject.info = info;
    expect(subject.info).toBe(info);
  });

  it("keeps a supplied InfoHash subclass as is", () => {
    const info = new (class extends InfoHash {})({ name: "Awesome" });
    subject.info = info;
    expect(subject.info).toBe(info);
  });

  it("converts info written with a symbol key", () => {
    subject.set(stringToSym("info"), { firstName: "Awesome" });
    expect(subject.get("info")).toBeExactInstanceOf(InfoHash);
  });

  it("does not try to parse `string` as InfoHash", () => {
    subject.weirdField = { info: "string" };
    expect(subject.weirdField.info).toBe("string");
  });

  it("has a subkey_class", () => {
    expect(AuthHash.subkeyClass()).toBe(Mash);
  });

  describe("#valid?", () => {
    beforeEach(() => {
      subject = new AuthHash({ uid: "123", provider: "example", info: { name: "Steven" } });
    });

    it("is valid with the right parameters", () => {
      expect(subject.isValid()).toBe(true);
    });

    it("requires an info hash", () => {
      expect(new AuthHash({ uid: "123", provider: "example" }).isValid()).toBe(false);
    });

    it("requires a uid", () => {
      subject.uid = null;
      expect(subject.isValid()).toBeFalsy();
    });

    it("requires a provider", () => {
      subject.provider = null;
      expect(subject.isValid()).toBeFalsy();
    });

    it("requires a name in the user info hash", () => {
      subject.info.name = null;
      expect(subject.isValid()).toBeFalsy();
    });
  });

  describe("#name", () => {
    beforeEach(() => {
      subject = new AuthHash({
        info: {
          name: "Phillip J. Fry",
          firstName: "Phillip",
          lastName: "Fry",
          nickname: "meatbag",
          email: "fry@planetexpress.com",
        },
      });
    });

    it("defaults to the name key", () => {
      expect(subject.info.name).toBe("Phillip J. Fry");
    });

    it("falls back to go to first_name last_name concatenation", () => {
      subject.info.name = null;
      expect(subject.info.name).toBe("Phillip Fry");
    });

    it("displays only a first or last name if only that is available", () => {
      subject.info.name = null;
      subject.info.firstName = null;
      expect(subject.info.name).toBe("Fry");
    });

    it("displays only the first name if the last name is not available", () => {
      subject.info.name = null;
      subject.info.lastName = null;
      expect(subject.info.name).toBe("Phillip");
    });

    it("displays the nickname if no name, first, or last is available", () => {
      subject.info.name = null;
      for (const k of ["firstName", "lastName"]) subject.info.set(k, null);
      expect(subject.info.name).toBe("meatbag");
    });

    it("displays the email if no name, first, last, or nick is available", () => {
      subject.info.name = null;
      for (const k of ["firstName", "lastName", "nickname"]) subject.info.set(k, null);
      expect(subject.info.name).toBe("fry@planetexpress.com");
    });

    it("is nil if no name, first, last, nick, or email is available", () => {
      for (const k of ["name", "firstName", "lastName", "nickname", "email"]) {
        subject.info.set(k, null);
      }
      expect(subject.info.name).toBeNull();
    });

    it("is nil if the email is false", () => {
      for (const k of ["name", "firstName", "lastName", "nickname"]) subject.info.set(k, null);
      subject.info.email = false;
      expect(subject.info.name).toBeNull();
    });
  });

  describe("#to_hash", () => {
    beforeEach(() => {
      subject = new AuthHash({ uid: "123", provider: "test", name: "Example User" });
    });
    const hash = () => subject.toHash();

    it("is a plain old hash", () => {
      expect(hash().constructor).toBe(Hash);
    });

    it("has string keys", () => {
      expect([...hash().keys()].includes("uid")).toBeTruthy();
    });

    it("converts an info hash as well", () => {
      subject.info = { firstName: "Example", lastName: "User" };
      expect(subject.info.constructor).toBe(InfoHash);
      expect((subject.toHash().get("info") as object).constructor).toBe(Hash);
    });

    it("supplies the calculated name in the converted hash", () => {
      subject.info = { firstName: "Examplar", lastName: "User" };
      expect((hash().get("info") as Hash<string, unknown>).get("name")).toBe("Examplar User");
    });

    it("does not pollute the URL hash with 'name' etc", () => {
      subject.info = { urls: { Homepage: "http://homepage.com" } };
      const urls = (subject.toHash().get("info") as Hash<string, unknown>).get("urls") as Hash<
        string,
        unknown
      >;
      expect(Object.fromEntries(urls)).toEqual({ Homepage: "http://homepage.com" });
    });
  });

  describe("OmniAuth::AuthHash::InfoHash", () => {
    describe("#valid?", () => {
      it("is valid if there is a name", () => {
        expect(new InfoHash({ name: "Awesome" }).isValid()).toBe(true);
      });
    });

    describe("#name?", () => {
      it("is true if a name can be calculated", () => {
        expect(new InfoHash({ firstName: "Awesome" }).isName).toBe(true);
      });

      it("is false if no name can be calculated", () => {
        expect(new InfoHash({ image: "awesome.png" }).isName).toBe(false);
      });
    });

    it("has a subkey_class", () => {
      expect(InfoHash.subkeyClass()).toBe(Mash);
    });

    describe("subsets", () => {
      const info = () => new InfoHash({ email: "fry@planetexpress.com", nickname: "meatbag" });

      it("does not add a calculated name to a slice", () => {
        expect(Object.fromEntries(info().slice("email").toHash())).toEqual({
          email: "fry@planetexpress.com",
        });
      });

      it("does not add a calculated name to an except", () => {
        expect(Object.fromEntries(info().except("nickname").toHash())).toEqual({
          email: "fry@planetexpress.com",
        });
      });

      it("does not add a calculated name to a select", () => {
        expect(
          Object.fromEntries(
            info()
              .select((_, value) => String(value).includes("@"))
              .toHash(),
          ),
        ).toEqual({ email: "fry@planetexpress.com" });
      });

      it("does not add a calculated name to a reject", () => {
        expect(
          Object.fromEntries(
            info()
              .reject((key) => key === "nickname")
              .toHash(),
          ),
        ).toEqual({
          email: "fry@planetexpress.com",
        });
      });

      it("still adds a calculated name to the full hash", () => {
        expect(info().toHash().get("name")).toBe("meatbag");
      });
    });

    describe("with Hashie 3.5.1+", () => {
      let originalLogger: Logger;
      beforeEach(() => {
        originalLogger = Hashie.logger;
      });
      afterEach(() => {
        Hashie.logger = originalLogger;
      });

      it("does not log anything in Hashie 3.5.1+", () => {
        const logger = { warn: vi.fn() };

        Hashie.logger = logger as unknown as Logger;

        subject.name = "test";
        expect(logger.warn).not.toHaveBeenCalled();
      });
    });
  });
});
