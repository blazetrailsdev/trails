import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { Trails } from "@blazetrails/trailties";
import { utimesSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Config } from "../../../lib/devtools/config.js";
import { EntryStore } from "../../../lib/devtools/entry-store.js";
import { Devtools, InertiaRails } from "../../../lib/index.js";
import "../../test-helper.js";

describe("InertiaRails::Devtools::EntryStore", () => {
  let store: EntryStore;
  beforeEach(() => {
    store = new EntryStore();
  });
  const devtools = () => InertiaRails.configuration().devtools;

  it("stops touching storage after a write failure, and reports it once", async () => {
    try {
      const report = vi.spyOn(Devtools, "report").mockReturnValue(undefined);

      await Dir.mktmpdir(null, null, {}, async (tmp: string) => {
        const file = File.join(tmp, "not-a-directory");
        File.write(file, "");
        devtools().storagePath = File.join(file, "entries");
        for (let i = 0; i < 2; i++) await store.write(EntryStore.generateId(), {});
      });
      await Dir.mktmpdir(null, null, {}, async (dir: string) => {
        devtools().storagePath = dir;
        await store.write(EntryStore.generateId(), {});

        expect(await store.list()).toBeEmpty();
      });
      expect(report).toHaveBeenCalledOnce();
    } finally {
      devtools().storagePath = Config.DEFAULTS.storagePath;
    }
  });

  it("resolves a relative storage path against the app root", async () => {
    const relative = `tmp/inertia-devtools-spec-${SecureRandom.hex(4)}`;
    try {
      devtools().storagePath = relative;
      const id = EntryStore.generateId();

      await store.write(id, {});

      expect(
        File.isExist(File.join(String(Trails.root()), relative, "_", `${id}.json`)),
      ).toBeTruthy();
    } finally {
      FileUtils.rmRf(File.join(String(Trails.root()), relative));
      devtools().storagePath = Config.DEFAULTS.storagePath;
    }
  });

  it("keeps expiring entries when another process deletes one first", async () => {
    try {
      await Dir.mktmpdir(null, null, {}, async (dir: string) => {
        devtools().storagePath = dir;
        const stale = [EntryStore.generateId(), EntryStore.generateId()];
        for (const id of stale) await store.write(id, {}, { tabUuid: "old-tab" });
        const files = stale.map((id) => File.join(dir, "old-tab", `${id}.json`));
        const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
        for (const file of files) utimesSync(file, twoDaysAgo, twoDaysAgo);
        const mtime = File.mtimeAsync;
        vi.spyOn(File, "mtimeAsync").mockImplementation(async (file) => {
          if (file === files[0]) throw new Errno.ENOENT();
          return mtime.call(File, file);
        });

        await store.write(EntryStore.generateId(), {}, { tabUuid: "new-tab" });

        expect(File.isExist(files.at(-1)!)).toBeFalsy();
      });
    } finally {
      devtools().storagePath = Config.DEFAULTS.storagePath;
    }
  });

  it("rejects ids that could reach outside its directory", async () => {
    await expect(store.write("../secret", {})).rejects.toThrow(
      expect.objectContaining({
        constructor: ArgumentError,
        message: expect.stringMatching(/Invalid/),
      }),
    );
  });
});
