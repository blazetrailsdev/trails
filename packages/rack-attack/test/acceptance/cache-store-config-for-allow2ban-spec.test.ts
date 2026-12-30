import { get, lastResponse } from "../spec-helper.js";
import { withinSamePeriod } from "../support/freeze-time-helper.js";
import { TopLevel } from "@blazetrails/ruby-compat";
import { beforeEach, describe, expect, it } from "vitest";

import { Attack, Allow2Ban, MisconfiguredStoreError, MissingStoreError } from "../../lib/index.js";

describe("Cache store config when using allow2ban", () => {
  beforeEach(() => {
    Attack.blocklist("allow2ban pentesters", (request) =>
      Allow2Ban.filter(request.ip, { maxretry: 2, findtime: 30, bantime: 60 }, () =>
        request.path.includes("scarce-resource"),
      ),
    );
  });

  it.skipIf((TopLevel as { Trails?: unknown }).Trails !== undefined)(
    "gives semantic error if no store was configured",
    async () => {
      await expect(get("/scarce-resource")).rejects.toThrow(MissingStoreError);
    },
  );

  it("gives semantic error if store is missing #read method", async () => {
    class FakeStore {
      write(_key: string, _value: unknown): void {}

      increment(_key: string, _count: number, _options: unknown = {}): void {}
    }

    await (await Attack.cache()).setStore(new FakeStore());

    let raisedException!: Error;
    await expect(
      get("/scarce-resource").catch((error: Error) => {
        raisedException = error;
        throw error;
      }),
    ).rejects.toThrow(MisconfiguredStoreError);

    expect(raisedException.message).toEqual(
      "Configured store FakeStore doesn't respond to #read method",
    );
  });

  it("gives semantic error if store is missing #write method", async () => {
    class FakeStore {
      read(_key: string): void {}

      increment(_key: string, _count: number, _options: unknown = {}): void {}
    }

    await (await Attack.cache()).setStore(new FakeStore());

    let raisedException!: Error;
    await expect(
      get("/scarce-resource").catch((error: Error) => {
        raisedException = error;
        throw error;
      }),
    ).rejects.toThrow(MisconfiguredStoreError);

    expect(raisedException.message).toEqual(
      "Configured store FakeStore doesn't respond to #write method",
    );
  });

  it("gives semantic error if store is missing #increment method", async () => {
    class FakeStore {
      read(_key: string): void {}

      write(_key: string, _value: unknown): void {}
    }

    await (await Attack.cache()).setStore(new FakeStore());

    let raisedException!: Error;
    await expect(
      get("/scarce-resource").catch((error: Error) => {
        raisedException = error;
        throw error;
      }),
    ).rejects.toThrow(MisconfiguredStoreError);

    expect(raisedException.message).toEqual(
      "Configured store FakeStore doesn't respond to #increment method",
    );
  });

  it("works with any object that responds to #read, #write and #increment", async () => {
    class FakeStore {
      backend: Record<string, number> = {};

      read(key: string): number | undefined {
        return this.backend[key];
      }

      write(key: string, value: number, _options: unknown = {}): number {
        return (this.backend[key] = value);
      }

      increment(key: string, _count: number, _options: unknown = {}): number {
        this.backend[key] ??= 0;
        return (this.backend[key] += 1);
      }
    }

    await (await Attack.cache()).setStore(new FakeStore());

    await withinSamePeriod(async () => {
      await get("/");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(200);

      await get("/scarce-resource");
      expect(lastResponse().status).toEqual(403);

      await get("/");
      expect(lastResponse().status).toEqual(403);
    });
  });
});
