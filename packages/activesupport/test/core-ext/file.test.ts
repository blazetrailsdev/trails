import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { atomicWrite, probeStatIn } from "../../lib/core-ext/file/atomic.js";
import { assert, assertNot, assertNil } from "../../lib/testing/assertions.js";

describe("AtomicWriteTest", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "trails-atomic-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function fileName(): string {
    return join(dir, "atomic.file");
  }

  function fileMode(): number {
    return statSync(fileName()).mode;
  }

  it("atomic write without errors", async () => {
    const contents = "Atomic Text";
    await atomicWrite(fileName(), dir, (file) => {
      file.write(contents);
      assertNot(existsSync(fileName()));
    });
    assert(existsSync(fileName()));
    expect(readFileSync(fileName(), "utf-8")).toEqual(contents);
  });

  it("atomic write doesnt write when block raises", async () => {
    try {
      await atomicWrite(fileName(), (file) => {
        file.write("testing");
        throw new Error("something bad");
      });
    } catch {
      assertNot(existsSync(fileName()));
    }
  });

  it("atomic write preserves file permissions", async () => {
    const contents = "Atomic Text";
    writeFileSync(fileName(), contents);
    chmodSync(fileName(), 0o755);
    assert(existsSync(fileName()));
    assert(existsSync(fileName()));
    expect(fileMode()).toEqual(0o100755);
    expect(readFileSync(fileName(), "utf-8")).toEqual(contents);

    await atomicWrite(fileName(), dir, (file) => {
      file.write(contents);
      assert(existsSync(fileName()));
    });
    assert(existsSync(fileName()));
    expect(fileMode()).toEqual(0o100755);
    expect(readFileSync(fileName(), "utf-8")).toEqual(contents);
  });

  it("atomic write preserves default file permissions", async () => {
    const contents = "Atomic Text";
    await atomicWrite(fileName(), dir, (file) => {
      file.write(contents);
      assertNot(existsSync(fileName()));
    });
    assert(existsSync(fileName()));
    expect(fileMode()).toEqual((await probeStatIn(dir))!.mode);
    expect(readFileSync(fileName(), "utf-8")).toEqual(contents);
  });

  it("atomic write preserves file permissions same directory", async () => {
    chmodSync(dir, 0o700);

    const probedPermissions = (await probeStatIn(dir))!.mode.toString(8);

    await atomicWrite(join(dir, "atomic.file"), () => undefined);

    const actualPermissions = statSync(join(dir, "atomic.file")).mode.toString(8);

    expect(actualPermissions).toBe(probedPermissions);
  });

  it("atomic write returns result from yielded block", async () => {
    const blockReturnValue = await atomicWrite(fileName(), dir, () => "Hello world!");

    expect(blockReturnValue).toBe("Hello world!");
  });

  it("probe stat in when no dir", async () => {
    assertNil(await probeStatIn("/dir/does/not/exist"));
  });
});
