import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Digest } from "@blazetrails/ruby-compat/digest";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { KeyManager, type KeyManagerOptions } from "../lib/key-manager.js";
import { KeyRegularizer } from "../lib/protocol/key-regularizer.js";

const rand = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
const sample = (chars: string[], length: number) =>
  Array.from({ length }, () => chars[rand(0, chars.length - 1)]).join("");
const alphanum = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"];
const blankKey = () => sample([" ", "\\t", "\\n"], rand(1, 5));

function raisesArgumentError(block: () => unknown): string | null {
  expect(block).toThrow(ArgumentError);
  try {
    block();
  } catch (e) {
    return (e as Error).message;
  }
  return null;
}

function truncatesTo(options: KeyManagerOptions, key: string, length: number, to: string) {
  const subject = new KeyManager(options).validateKey(key);
  expect(subject.length).toBe(length);
  expect(subject).toBe(to);
}

describe("KeyManager", () => {
  describe("options", () => {
    describe("digest_class", () => {
      describe("when there is no explicit digest_class parameter provided", () => {
        it("uses Digest::MD5 as a default", () => {
          expect(new KeyManager({}).digestClass()).toBe(Digest.MD5);
        });
      });

      describe("when there is an explicit digest_class parameter provided", () => {
        describe("and the class implements hexdigest", () => {
          it("uses the specified argument", () => {
            expect(new KeyManager({ digestClass: Digest.SHA2 }).digestClass()).toBe(Digest.SHA2);
          });
        });

        describe("and the class does not implement hexdigest", () => {
          it("raises an argument error", () => {
            const message = raisesArgumentError(() => new KeyManager({ digestClass: {} as never }));
            expect(message).toBe("The digest_class object must respond to the hexdigest method");
          });
        });
      });
    });

    describe("namespace", () => {
      describe("when there is no explicit namespace parameter provided", () => {
        it("the namespace is nil", () => {
          expect(new KeyManager({}).namespace).toBeNull();
        });
      });

      describe("when there is an explicit String provided as a namespace parameter", () => {
        it("the namespace is the string", () => {
          const namespaceAsS = SecureRandom.hex(5);
          expect(new KeyManager({ namespace: namespaceAsS }).namespace).toBe(namespaceAsS);
        });
      });

      describe("when there is an explicit symbol provided as a namespace parameter", () => {
        it("the namespace is the stringified symbol", () => {
          const namespaceAsS = SecureRandom.hex(5);
          expect(new KeyManager({ namespace: namespaceAsS }).namespace).toBe(namespaceAsS);
        });
      });

      describe("when there is a Proc provided as a namespace parameter", () => {
        const namespaceAsS = SecureRandom.hex(5);
        const namespaceAsProc = () => namespaceAsS;
        const keyManager = new KeyManager({ namespace: namespaceAsProc });

        it("the namespace is the proc", () => {
          expect(keyManager.namespace).toBe(namespaceAsProc);
        });

        it("the evaluated namespace is the stringified symbol", () => {
          expect(keyManager.evaluateNamespace()).toBe(namespaceAsS);
        });
      });

      describe("when the namespace Proc returns dynamic results", () => {
        let count = 0;
        const keyManager = new KeyManager({ namespace: () => (count += 1) });

        it("evaluates the namespace proc every time we need it", () => {
          expect(count).toBe(0);
          expect(keyManager.evaluateNamespace()).toBe("1");
          expect(keyManager.namespaceRegexp()).toEqual(/^2:/);
          expect(keyManager.evaluateNamespace()).toBe("3");
          expect(keyManager.keyWithNamespace("test")).toBe("4:test");
        });
      });
    });

    describe("namespace_separator", () => {
      describe("when there is no explicit namespace_separator parameter provided", () => {
        it("uses colon as default separator", () => {
          const keyManager = new KeyManager({ namespace: "myapp" });
          expect(keyManager.namespaceSeparator).toBe(":");
          expect(keyManager.keyWithNamespace("testkey")).toBe("myapp:testkey");
        });
      });

      describe("when there is an explicit namespace_separator parameter provided", () => {
        const keyManager = new KeyManager({ namespace: "myapp", namespaceSeparator: "/" });

        it("uses the specified separator", () => {
          expect(keyManager.namespaceSeparator).toBe("/");
          expect(keyManager.keyWithNamespace("testkey")).toBe("myapp/testkey");
        });

        it("correctly strips the namespace with custom separator", () => {
          expect(keyManager.keyWithoutNamespace("myapp/testkey")).toBe("testkey");
        });

        it("uses the custom separator in namespace_regexp", () => {
          expect(keyManager.namespaceRegexp()).toEqual(/^myapp\//);
        });
      });

      describe("when namespace_separator is used with a Proc namespace", () => {
        it("uses the custom separator with dynamic namespace", () => {
          const namespace = () => "dynamic";
          const keyManager = new KeyManager({ namespace, namespaceSeparator: "/" });
          expect(keyManager.keyWithNamespace("testkey")).toBe("dynamic/testkey");
          expect(keyManager.namespaceRegexp()).toEqual(/^dynamic\//);
        });
      });

      describe("validation", () => {
        const withSeparator = (sep: string) => () =>
          new KeyManager({ namespace: "test", namespaceSeparator: sep });

        it("accepts valid separators", () => {
          for (const sep of [..."/:|.-_#@!~^&*+"]) {
            expect(withSeparator(sep)().namespaceSeparator).toBe(sep);
          }
        });

        it("rejects alphanumeric separators", () => {
          for (const sep of ["a", "Z", "0", "9"])
            expect(raisesArgumentError(withSeparator(sep))).toMatch(/non-alphanumeric/);
        });

        it("rejects whitespace separators", () => {
          for (const sep of [" ", "\t", "\n"])
            expect(raisesArgumentError(withSeparator(sep))).toMatch(/non-alphanumeric/);
        });

        it("rejects multi-character separators", () => {
          expect(raisesArgumentError(withSeparator("::"))).toMatch(/single/);
        });

        it("rejects empty string separator", () => {
          expect(raisesArgumentError(withSeparator(""))).toMatch(/single/);
        });
      });
    });
  });

  describe("validate_key", () => {
    const raisesBlank = (options: KeyManagerOptions, key: string | null) =>
      expect(raisesArgumentError(() => new KeyManager(options).validateKey(key))).toBe(
        "key cannot be blank",
      );

    describe("when there is no namespace", () => {
      describe("when the key is nil", () => {
        it("raises an error", () => {
          raisesBlank({}, null);
        });
      });

      describe("when the key is empty", () => {
        it("raises an error", () => {
          raisesBlank({}, "");
        });
      });

      describe("when the key is blank, but not empty", () => {
        it("returns the key", () => {
          const key = blankKey();
          expect(new KeyManager({}).validateKey(key)).toBe(key);
        });
      });

      describe("when the key is shorter than 250 characters", () => {
        it("returns the key", () => {
          const keylen = rand(1, 250);
          const key = sample(alphanum, keylen);
          expect(key.length).toBe(keylen);
          expect(new KeyManager({}).validateKey(key)).toBe(key);
        });
      });

      describe("when the key is longer than 250 characters", () => {
        const key = sample(alphanum, rand(251, 500));

        describe("when there is no digest_class parameter", () => {
          it("returns the truncated key", () => {
            truncatesTo({}, key, 249, `${key.slice(0, 212)}:md5:${Digest.MD5.hexdigest(key)}`);
          });
        });

        describe("when there is a custom digest_class parameter", () => {
          it("returns the truncated key", () => {
            const truncated = `${key.slice(0, 180)}:md5:${Digest.SHA2.hexdigest(key)}`;
            truncatesTo({ digestClass: Digest.SHA2 }, key, 249, truncated);
          });
        });
      });
    });

    describe("when there is a namespace", () => {
      const halfNamespaceLen = rand(1, 5);
      const namespaceAsS = SecureRandom.hex(halfNamespaceLen);
      const options = { namespace: namespaceAsS };

      describe("when the key is nil", () => {
        it("raises an error", () => {
          raisesBlank(options, null);
        });
      });

      describe("when the key is empty", () => {
        it("raises an error", () => {
          raisesBlank(options, "");
        });
      });

      describe("when the key is blank, but not empty", () => {
        it("returns the key", () => {
          const key = blankKey();
          expect(new KeyManager(options).validateKey(key)).toBe(`${namespaceAsS}:${key}`);
        });
      });

      describe("when the key with namespace is shorter than 250 characters", () => {
        it("returns the key", () => {
          const keylen = rand(1, 249 - halfNamespaceLen * 2);
          const key = sample(alphanum, keylen);
          expect(key.length).toBe(keylen);
          expect(new KeyManager(options).validateKey(key)).toBe(`${namespaceAsS}:${key}`);
        });
      });

      describe("when the key with namespace is longer than 250 characters", () => {
        const key = sample(alphanum, rand(251, 500) - halfNamespaceLen * 2);

        describe("when there is no digest_class parameter", () => {
          it("returns the truncated key", () => {
            const keyPrefix = key.slice(0, 212 - halfNamespaceLen * 2);
            const digest = Digest.MD5.hexdigest(`${namespaceAsS}:${key}`);
            truncatesTo(options, key, 250, `${namespaceAsS}:${keyPrefix}:md5:${digest}`);
          });
        });

        describe("when there is a custom digest_class parameter", () => {
          it("returns the truncated key", () => {
            const keyPrefix = key.slice(0, 180 - halfNamespaceLen * 2);
            const digest = Digest.SHA2.hexdigest(`${namespaceAsS}:${key}`);
            const truncated = `${namespaceAsS}:${keyPrefix}:md5:${digest}`;
            truncatesTo({ digestClass: Digest.SHA2, ...options }, key, 250, truncated);
          });
        });
      });
    });
  });

  describe("validate_key wire length", () => {
    const keyManager = new KeyManager({});

    const wireBytes = (key: string) =>
      rbStrBytesize(KeyRegularizer.isRequired(key) ? KeyRegularizer.encode(key) : key);

    it("leaves keys that fit on the wire unchanged", () => {
      for (const key of ["a".repeat(250), `${"k".repeat(184)} x`, "é".repeat(93)]) {
        expect(keyManager.validateKey(key)).toBe(key);
      }
    });

    it("truncates keys that are short enough in characters but too long once base64-encoded", () => {
      const twoByte = [`search:${"é".repeat(130)}`, "é".repeat(250)];
      for (const key of [...twoByte, `${"k".repeat(185)} x`, " ".repeat(260), "😀".repeat(100)]) {
        const validated = keyManager.validateKey(key);
        expect(validated).not.toBe(key);
        expect(wireBytes(validated)).toBeLessThanOrEqual(250);
        expect(validated).toContain(":md5:");
      }
    });

    it("raises rather than looping or returning an over-long key for a digest that is too long", async () => {
      const wide = { hexdigest: () => "\xFF".repeat(200) };
      const long = { hexdigest: () => "f".repeat(300) };
      for (const digest of [wide, long]) {
        const manager = new KeyManager({ digestClass: digest });
        const validate = () => manager.validateKey("a".repeat(300));
        await expect(Timeout.timeout(2, null, null, validate)).rejects.toThrow(ArgumentError);
      }
    });

    it("gives different keys different truncated forms", () => {
      const a = keyManager.validateKey("é".repeat(200));
      const b = keyManager.validateKey(`${"é".repeat(199)}è`);
      expect(a).not.toBe(b);
    });
  });

  describe("key_with_namespace", () => {
    const rawKey = SecureRandom.hex(10);

    describe("without namespace", () => {
      it("returns the argument", () => {
        expect(new KeyManager({}).keyWithNamespace(rawKey)).toBe(rawKey);
      });
    });

    describe("with namespace", () => {
      it("returns the argument with the namespace prepended", () => {
        const namespaceAsS = SecureRandom.hex(5);
        const keyManager = new KeyManager({ namespace: namespaceAsS });
        expect(keyManager.keyWithNamespace(rawKey)).toBe(`${namespaceAsS}:${rawKey}`);
      });
    });
  });

  describe("key_without_namespace", () => {
    describe("without namespace", () => {
      describe("when the key has no colon", () => {
        it("returns the argument", () => {
          const rawKey = SecureRandom.hex(10);
          expect(new KeyManager({}).keyWithoutNamespace(rawKey)).toBe(rawKey);
        });
      });

      describe("when the key has a colon", () => {
        it("returns the argument", () => {
          const rawKey = `${SecureRandom.hex(5)}:${SecureRandom.hex(10)}`;
          expect(new KeyManager({}).keyWithoutNamespace(rawKey)).toBe(rawKey);
        });
      });
    });

    describe("with namespace", () => {
      const namespaceAsS = SecureRandom.hex(5);
      const keyManager = new KeyManager({ namespace: namespaceAsS });

      describe("when the argument starts with the namespace", () => {
        it("strips the namespace", () => {
          const keyWoutNamespace = SecureRandom.hex(5);
          const rawKey = `${namespaceAsS}:${keyWoutNamespace}`;
          expect(keyManager.keyWithoutNamespace(rawKey)).toBe(keyWoutNamespace);
        });
      });

      describe("when the argument includes the namespace in a position other than the start", () => {
        it("returns the argument", () => {
          const rawKey = `${SecureRandom.hex(5)}${namespaceAsS}:${SecureRandom.hex(5)}`;
          expect(keyManager.keyWithoutNamespace(rawKey)).toBe(rawKey);
        });
      });

      describe("when the argument does not include the namespace", () => {
        it("returns the argument", () => {
          const rawKey = SecureRandom.hex(10);
          expect(keyManager.keyWithoutNamespace(rawKey)).toBe(rawKey);
        });
      });
    });
  });
});
