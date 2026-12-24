import "./helper.js";
import "@blazetrails/date";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { ServersArgNormalizer } from "../lib/servers-arg-normalizer.js";

describe("Dalli::ServersArgNormalizer", () => {
  describe("normalize_servers", () => {
    const subject = (arg: unknown) => ServersArgNormalizer.normalizeServers(arg);

    describe("when the argument is nil", () => {
      const arg = null;

      describe("when the MEMCACHE_SERVERS environment is set", () => {
        const serverString = "example.com:1234";
        let original: string | undefined;

        beforeEach(() => {
          original = process.env.MEMCACHE_SERVERS;
          process.env.MEMCACHE_SERVERS = serverString;
        });

        afterEach(() => {
          if (original === undefined) delete process.env.MEMCACHE_SERVERS;
          else process.env.MEMCACHE_SERVERS = original;
        });

        it("returns the value from the environment", () => {
          expect(subject(arg)).toEqual([serverString]);
        });
      });

      describe("when the MEMCACHE_SERVERS environment is not set", () => {
        let original: string | undefined;

        beforeEach(() => {
          original = process.env.MEMCACHE_SERVERS;
          delete process.env.MEMCACHE_SERVERS;
        });

        afterEach(() => {
          if (original !== undefined) process.env.MEMCACHE_SERVERS = original;
        });

        it("returns the expected default", () => {
          expect(subject(arg)).toEqual(["127.0.0.1:11211"]);
        });
      });
    });

    describe("when the argument is a single string", () => {
      describe("when the string is a single entry", () => {
        const arg = "example.com:1234";

        it("returns the single entry as an array", () => {
          expect(subject(arg)).toEqual([arg]);
        });
      });

      describe("when the string is multiple comma separated entries", () => {
        const [server1, server2, server3] = [
          "example.com:1234",
          "127.0.0.1:11111",
          "abc.def.com:7890",
        ];
        const arg = [server1, server2, server3].join(",");

        it("splits the string and returns an array", () => {
          expect(subject(arg)).toEqual([server1, server2, server3]);
        });
      });

      describe("when the string is multiple comma separated entries with empty entries", () => {
        const [server1, server2, server3] = [
          "example.com:1234",
          "127.0.0.1:11111",
          "abc.def.com:7890",
        ];
        const arg = [server1, server2, "", server3, ""].join(",");

        it("splits the string and returns an array, discarding the empty elements", () => {
          expect(subject(arg)).toEqual([server1, server2, server3]);
        });
      });
    });

    describe("when the argument is an array of strings", () => {
      describe("when there is a single entry, with no commas", () => {
        const arg = ["example.com:1234"];

        it("returns the single entry as an array", () => {
          expect(subject(arg)).toEqual(arg);
        });
      });

      describe("when there is a single entry, with commas", () => {
        const [server1, server2, server3] = [
          "example.com:1234",
          "127.0.0.1:11111",
          "abc.def.com:7890",
        ];
        const arg = [[server1, server2, server3].join(",")];

        it("returns the servers as an array", () => {
          expect(subject(arg)).toEqual([server1, server2, server3]);
        });
      });

      describe("when there are multiple entries", () => {
        const [server1, server2, server3] = [
          "example.com:1234",
          "127.0.0.1:11111",
          "abc.def.com:7890",
        ];
        const server4 = "localhost";
        const server5 = "192.168.0.6:11211:3";
        const server6 = "192.168.0.6:11211:3";
        const arg = [
          [server1, server2, server3].join(","),
          server4,
          [server5, "", server6].join(","),
        ];

        it("returns the individual servers as an array", () => {
          expect(subject(arg)).toEqual([server1, server2, server3, server4, server5, server6]);
        });
      });
    });

    describe("when the argument is an array with non-strings", () => {
      const arg = [1, 2, 3, 4];

      it("raises an error", () => {
        expect(() => subject(arg)).toThrow(ArgumentError);
        const err = rescue(() => subject(arg));

        expect(err.message).toEqual(
          "An explicit servers argument must be a comma separated string or an array containing strings.",
        );
      });
    });

    describe("when the argument is neither a string nor an array of strings", () => {
      const arg = {};

      it("raises an error", () => {
        expect(() => subject(arg)).toThrow(ArgumentError);
        const err = rescue(() => subject(arg));

        expect(err.message).toEqual(
          "An explicit servers argument must be a comma separated string or an array containing strings.",
        );
      });
    });

    describe("when a memcached:// URI has credentials", () => {
      const arg =
        "memcached://user:hunter2@example.com:1234,memcached://[::1]:11211,memcached://other@example.org";

      it("drops them, keeping the rest of each URI", () => {
        expect(subject(arg)).toEqual([
          "memcached://example.com:1234",
          "memcached://[::1]:11211",
          "memcached://example.org",
        ]);
      });
    });
  });
});

function rescue(block: () => unknown): Error {
  try {
    block();
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected the block to raise");
}
