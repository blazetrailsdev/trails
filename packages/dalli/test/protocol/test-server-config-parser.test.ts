import "../helper.js";
import { describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { DalliError } from "../../lib/dalli.js";
import { ServerConfigParser } from "../../lib/protocol/server-config-parser.js";

function rand(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function sample<T>(values: T[]): T {
  return values[Math.floor(Math.random() * values.length)];
}

function raises(klass: new (...args: never[]) => Error, block: () => unknown): Error {
  expect(block).toThrow(klass);
  try {
    block();
  } catch (e) {
    return e as Error;
  }
  throw new Error(`expected ${klass.name}`);
}

describe("Dalli::Protocol::ServerConfigParser", () => {
  describe("parse", () => {
    const port = rand(9999, 99_999);
    const weight = rand(1, 5);

    describe("when the string is not an memcached URI", () => {
      describe("tcp", () => {
        describe("when the hostname is a domain name", () => {
          const hostname = `a${SecureRandom.hex(5)}.b${SecureRandom.hex(3)}.${sample(["net", "com", "edu"])}`;

          it("parses a hostname by itself", () => {
            expect(ServerConfigParser.parse(hostname)).toEqual([hostname, 11_211, "tcp", 1, {}]);
          });

          it("parses hostname with a port", () => {
            expect(ServerConfigParser.parse(`${hostname}:${port}`)).toEqual([
              hostname,
              port,
              "tcp",
              1,
              {},
            ]);
          });

          it("parses hostname with a port and weight", () => {
            expect(ServerConfigParser.parse(`${hostname}:${port}:${weight}`)).toEqual([
              hostname,
              port,
              "tcp",
              weight,
              {},
            ]);
          });
        });

        describe("when the hostname is an IPv4 address", () => {
          const hostname = "203.0.113.28";

          it("parses a hostname by itself", () => {
            expect(ServerConfigParser.parse(hostname)).toEqual([hostname, 11_211, "tcp", 1, {}]);
          });

          it("parses hostname with a port", () => {
            expect(ServerConfigParser.parse(`${hostname}:${port}`)).toEqual([
              hostname,
              port,
              "tcp",
              1,
              {},
            ]);
          });

          it("parses hostname with a port and weight", () => {
            expect(ServerConfigParser.parse(`${hostname}:${port}:${weight}`)).toEqual([
              hostname,
              port,
              "tcp",
              weight,
              {},
            ]);
          });
        });

        describe("when the hostname is an IPv6 address", () => {
          const hostname = sample(["2001:db8:ffff:ffff:ffff:ffff:ffff:ffff", "2001:db8::"]);

          it("parses a hostname by itself", () => {
            expect(ServerConfigParser.parse(`[${hostname}]`)).toEqual([
              hostname,
              11_211,
              "tcp",
              1,
              {},
            ]);
          });

          it("parses hostname with a port", () => {
            expect(ServerConfigParser.parse(`[${hostname}]:${port}`)).toEqual([
              hostname,
              port,
              "tcp",
              1,
              {},
            ]);
          });

          it("parses hostname with a port and weight", () => {
            expect(ServerConfigParser.parse(`[${hostname}]:${port}:${weight}`)).toEqual([
              hostname,
              port,
              "tcp",
              weight,
              {},
            ]);
          });
        });
      });

      describe("unix", () => {
        const hostname = `/tmp/${SecureRandom.hex(5)}`;

        it("parses a socket by itself", () => {
          expect(ServerConfigParser.parse(hostname)).toEqual([hostname, null, "unix", 1, {}]);
        });

        it("parses socket with a weight", () => {
          expect(ServerConfigParser.parse(`${hostname}:${weight}`)).toEqual([
            hostname,
            null,
            "unix",
            weight,
            {},
          ]);
        });

        it("produces an error with a port and weight", () => {
          const err = raises(DalliError, () =>
            ServerConfigParser.parse(`${hostname}:${port}:${weight}`),
          );

          expect(err.message).toBe(`Could not parse hostname ${hostname}:${port}:${weight}`);
        });
      });
    });

    describe("when the string is a memcached URI", () => {
      const user = SecureRandom.hex(5);
      const password = SecureRandom.hex(5);
      const uriPort = rand(15_000, 16_023);
      const hostname = `a${SecureRandom.hex(3)}.b${SecureRandom.hex(3)}.com`;

      describe("when the URI is properly formed and includes all values", () => {
        const uri = `memcached://${user}:${password}@${hostname}:${uriPort}`;

        it("parses correctly", () => {
          expect(ServerConfigParser.parse(uri)).toEqual([
            hostname,
            uriPort,
            "tcp",
            1,
            { username: user, password },
          ]);
        });
      });

      describe("when the URI does not include a port", () => {
        const uri = `memcached://${user}:${password}@${hostname}`;

        it("parses correctly", () => {
          expect(ServerConfigParser.parse(uri)).toEqual([
            hostname,
            11_211,
            "tcp",
            1,
            { username: user, password },
          ]);
        });
      });

      describe("when the hostname is a bracketed IPv6 address", () => {
        it("strips the brackets from the hostname", () => {
          expect(ServerConfigParser.parse("memcached://[::1]:11211")).toEqual([
            "::1",
            11_211,
            "tcp",
            1,
            { username: null, password: null },
          ]);
        });

        it("strips the brackets when the URI includes credentials and no port", () => {
          expect(ServerConfigParser.parse(`memcached://${user}:${password}@[2001:db8::1]`)).toEqual(
            ["2001:db8::1", 11_211, "tcp", 1, { username: user, password }],
          );
        });
      });
    });

    describe("errors", () => {
      describe("when the weight is less than 1", () => {
        it("rejects a zero weight for a TCP server", () => {
          const err = raises(ArgumentError, () => ServerConfigParser.parse("abc.com:11211:0"));

          expect(err.message).toBe("Server weight must be at least 1, got 0 in abc.com:11211:0");
        });

        it("rejects a zero weight for a UNIX socket", () => {
          const err = raises(ArgumentError, () => ServerConfigParser.parse("/tmp/dalli.sock:0"));

          expect(err.message).toBe("Server weight must be at least 1, got 0 in /tmp/dalli.sock:0");
        });
      });

      describe("when the string is empty", () => {
        it("produces an error", () => {
          const err = raises(DalliError, () => ServerConfigParser.parse(""));

          expect(err.message).toBe("Could not parse hostname ");
        });
      });

      describe("when the string starts with a colon", () => {
        it("produces an error", () => {
          const err = raises(DalliError, () => ServerConfigParser.parse(":1:2"));

          expect(err.message).toBe("Could not parse hostname :1:2");
        });
      });

      describe("when the string ends with a colon", () => {
        it("produces an error", () => {
          const err = raises(DalliError, () => ServerConfigParser.parse("abc.com:"));

          expect(err.message).toBe("Could not parse hostname abc.com:");
        });
      });
    });
  });
});
