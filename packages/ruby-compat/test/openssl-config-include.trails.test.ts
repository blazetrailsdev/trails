import { describe, expect, it } from "vitest";
import { Dir } from "../lib/dir.js";
import { File } from "../lib/file.js";
import { OpenSSL } from "../lib/openssl.js";

async function inTmpdir<T>(block: () => Promise<T>): Promise<T> {
  return Dir.mktmpdir(null, null, {}, async (dir) =>
    Dir.chdir(await File.realpathAsync(dir), () => block()),
  );
}

describe("OpenSSL::Config.parse .include", () => {
  it("keeps a trailing backslash inside its own file", async () => {
    await inTmpdir(async () => {
      await File.writeAsync("cont.conf", "a = 1\\\n");
      const c = await OpenSSL.Config.parse(".include cont.conf\nb = 2\n");
      expect(c.get("default")).toEqual({ a: "1", b: "2" });
    });
  });

  it("skips a file already being read and a directory included from a directory", async () => {
    await inTmpdir(async () => {
      await File.writeAsync("self.conf", "a = 1\n.include self.conf\nb = 2\n");
      expect((await OpenSSL.Config.parse(".include self.conf\nz = 9\n")).get("default")).toEqual({
        a: "1",
        b: "2",
        z: "9",
      });
      Dir.mkdir("d1");
      Dir.mkdir("d2");
      Dir.mkdir("d1/sub.conf");
      await File.writeAsync("d1/x.conf", "k = 1\n.include d2\n");
      await File.writeAsync("d1/w.conf", "m = 2\n");
      await File.writeAsync("d2/y.conf", "n = 3\n");
      expect((await OpenSSL.Config.parse(".include d1\n")).get("default")).toEqual({
        k: "1",
        m: "2",
      });
    });
  });

  it("opens a directory's files one at a time and keeps the directory flag through a file", async () => {
    await inTmpdir(async () => {
      Dir.mkdir("d");
      await File.writeAsync("d/a.conf", ".include d/b.conf\ny = $x\n");
      await File.writeAsync("d/b.conf", "x = 1\n");
      expect((await OpenSSL.Config.parse(".include d\n")).get("default")).toEqual({
        x: "1",
        y: "1",
      });
      Dir.mkdir("e");
      Dir.mkdir("e2");
      await File.writeAsync("e/a.conf", ".include f.cnf\n");
      await File.writeAsync("f.cnf", ".include e2\n");
      await File.writeAsync("e2/z.conf", "z = 1\n");
      expect((await OpenSSL.Config.parse(".include e\n")).get("default")).toEqual({});
    });
  });

  it("caps an expansion at 65535 characters", async () => {
    await expect(OpenSSL.Config.parse(`a = ${"x".repeat(65536)}\nb = $a\n`)).rejects.toThrow(
      "error in line 2: variable expansion too long (line 2)",
    );
    expect(
      (await OpenSSL.Config.parse(`a = ${"x".repeat(65535)}\nb = $a\n`)).getValue("", "b"),
    ).toHaveLength(65535);
  });

  it("reads the rest of a directory before resuming the file that included a file", async () => {
    await inTmpdir(async () => {
      Dir.mkdir("d");
      await File.writeAsync("d/a.conf", ".include f.cnf\nk = a\ny = $x\n");
      await File.writeAsync("d/b.conf", "k = b\nx = 1\n");
      await File.writeAsync("f.cnf", "j = 1\n");
      expect((await OpenSSL.Config.parse(".include d\n")).get("default")).toEqual({
        j: "1",
        k: "a",
        x: "1",
        y: "1",
      });
    });
  });

  it("allows a directory include once the directory has no files left", async () => {
    await inTmpdir(async () => {
      Dir.mkdir("d");
      Dir.mkdir("d2");
      await File.writeAsync("d/z.conf", ".include f.cnf\n.include d2\n");
      await File.writeAsync("f.cnf", "j = 1\n");
      await File.writeAsync("d2/m.conf", "m = 2\n");
      expect((await OpenSSL.Config.parse(".include d\n")).get("default")).toEqual({
        j: "1",
        m: "2",
      });
    });
  });

  it("skips an unreadable directory entry before resuming the including file", async () => {
    await inTmpdir(async () => {
      Dir.mkdir("d");
      Dir.mkdir("d/b.conf");
      await File.writeAsync("d/a.conf", ".include f.cnf\ny = $x\n");
      await File.writeAsync("d/c.conf", "x = 1\n");
      await File.writeAsync("f.cnf", "j = 1\n");
      expect((await OpenSSL.Config.parse(".include d\n")).get("default")).toEqual({
        j: "1",
        x: "1",
        y: "1",
      });
    });
  });
});
