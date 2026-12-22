import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  chmodSync,
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { Errno } from "../lib/errno.js";
import { File } from "../lib/file.js";
import { Dir } from "../lib/dir.js";
import { getOs, osAdapterConfig, registerOsAdapter } from "../lib/os-adapter.js";
import { Pathname } from "../lib/pathname.js";
import { env, setEnv } from "../lib/process-adapter.js";
import {
  fsAdapterConfig,
  getFs,
  registerFsAdapter,
  type FsAdapter,
  type PathAdapter,
} from "../lib/fs-adapter.js";

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "trails-file-"));
  mkdirSync(join(root, "sub"));
  writeFileSync(join(root, "a.rb"), "puts 1\n");
  symlinkSync(join(root, "nonexistent"), join(root, "broken"));
  return root;
}

const posixPath: PathAdapter = {
  join: (...parts) => parts.join("/"),
  dirname: (p) => p.slice(0, p.lastIndexOf("/")),
  basename: (p) => p.slice(p.lastIndexOf("/") + 1),
  resolve: (...parts) => parts.join("/"),
  extname: () => "",
  sep: "/",
};

function withWindowsPath(block: () => void): void {
  const previous = fsAdapterConfig.adapter;
  registerFsAdapter("windows-path", {} as unknown as FsAdapter, { ...posixPath, sep: "\\" });
  fsAdapterConfig.adapter = "windows-path";
  try {
    block();
  } finally {
    fsAdapterConfig.adapter = previous;
  }
}

describe("File", () => {
  it("exist? follows the symlink, so a broken one is false", () => {
    // vendor/ruby/v3.3.11/file.c:1806 stats the symlink TARGET.
    const root = fixture();
    expect(File.isExist(join(root, "a.rb"))).toBe(true);
    expect(File.isExist(join(root, "broken"))).toBe(false);
    expect(File.isExist(new Pathname(join(root, "a.rb")))).toBe(true);
  });

  it("join squeezes one separator at the boundary and does not normalize", () => {
    // vendor/ruby/v3.3.11/file.c:5013, verified against ruby 3.3.11.
    expect(File.join("a", "/b")).toBe("a/b");
    expect(File.join("a/", "/b")).toBe("a/b");
    expect(File.join("a//", "/b")).toBe("a/b");
    expect(File.join("a", "//b")).toBe("a//b");
    expect(File.join("a//", "b")).toBe("a//b");
    expect(File.join("a", "..", "b")).toBe("a/../b");
    expect(File.join("a", "b", "")).toBe("a/b/");
    expect(File.join("", "b")).toBe("/b");
    expect(File.join("a")).toBe("a");
  });

  it("join splices an Array component, and an empty one away", () => {
    // vendor/ruby/v3.3.11/file.c:5048-5054, verified against ruby 3.3.11.
    expect(File.join("lib", "generators", [], "x")).toBe("lib/generators/x");
    expect(File.join("lib", "generators", [])).toBe("lib/generators/");
    expect(File.join("a", ["b", ["c"]], "d")).toBe("a/b/c/d");
    expect(File.join(["a"], "b")).toBe("a/b");
    const ary: unknown[] = ["a"];
    ary.push(ary);
    expect(() => File.join(ary as string[])).toThrow("recursive array");
  });

  it("extname keeps a trailing dot and skips a leading one", () => {
    // vendor/ruby/v3.3.11/file.c:4954.
    expect(File.extname("a/b.tar.gz")).toBe(".gz");
    expect(File.extname("a/.bashrc")).toBe("");
    expect(File.extname("a/b.")).toBe(".");
  });

  it("basename strips a suffix, and .* strips whatever extension is there", () => {
    // vendor/ruby/v3.3.11/file.c:4705.
    expect(File.basename("/a/b/")).toBe("b");
    expect(File.basename("/a/b.rb", ".rb")).toBe("b");
    expect(File.basename("/a/b.rb", ".*")).toBe("b");
    expect(File.basename("/a/b", ".*")).toBe("b");
  });

  it("dirname, expand_path and absolute_path? answer MRI's values", () => {
    expect(File.dirname("/a/b/")).toBe("/a");
    expect(File.dirname("a")).toBe(".");
    expect(File.expandPath("b", "/a")).toBe("/a/b");
    expect(File.isAbsolutePath("a")).toBe(false);
    expect(File.isAbsolutePath("/a")).toBe(true);
    expect(File.isAbsolutePath(new Pathname("/a"))).toBe(true);
    expect(File.isAbsolutePath(new Pathname("a"))).toBe(false);
    expect(() => File.isAbsolutePath(1 as never)).toThrow(
      "no implicit conversion of Integer into String",
    );
  });

  it("reading a directory raises Errno::EISDIR with MRI's message", () => {
    const root = fixture();
    expect(() => File.open(root, "r", (f) => f.read())).toThrow(new Errno.EISDIR(root, "io_fread"));
    expect(() => File.open(root, "rb:bom|utf-8", (f) => f.read())).toThrow(
      /^Is a directory @ io_fillbuf - fd:\d+ \//,
    );
  });

  describe("expand_path with a leading ~", () => {
    const { HOME, USER, LOGNAME } = env;
    const { username, homedir } = userInfo();

    beforeEach(() => setEnv("HOME", "/rubyspec_home"));

    afterEach(() => {
      osAdapterConfig.adapter = null;
      setEnv("HOME", HOME);
      setEnv("USER", USER);
      setEnv("LOGNAME", LOGNAME);
    });

    function useOs(userInfo?: () => { username: string; homedir: string } | null) {
      registerOsAdapter("file-test", { ...getOs(), userInfo });
      osAdapterConfig.adapter = "file-test";
    }

    it("reads HOME for ~ in the name and the base", () => {
      expect(File.expandPath("~")).toBe("/rubyspec_home");
      expect(File.expandPath("~", "/tmp/gumby/ddd")).toBe("/rubyspec_home");
      expect(File.expandPath("~//a", "/tmp/gumby/ddd")).toBe("/rubyspec_home/a");
      expect(File.expandPath("~/..badfilename")).toBe("/rubyspec_home/..badfilename");
      expect(File.expandPath("../foo", "~/dir")).toBe("/rubyspec_home/foo");
      setEnv("HOME", "non-absolute");
      expect(() => File.expandPath("~")).toThrow("non-absolute home");
    });

    it("leaves the base alone when the name is absolute", () => {
      expect(File.expandPath("/a", "~a_not_existing_user")).toBe("/a");
      expect(File.expandPath("/~a_not_existing_user/a")).toBe("/~a_not_existing_user/a");
    });

    it("reads the password database for ~user, whatever HOME and USER say", () => {
      setEnv("USER", null);
      setEnv("LOGNAME", null);
      expect(File.expandPath(`~${username}/a`)).toBe(join(homedir, "a"));
      expect(() => File.expandPath("~a_not_existing_user/x")).toThrow(
        "user a_not_existing_user doesn't exist",
      );
    });

    it("reads the password database for ~ when HOME is unset", () => {
      setEnv("HOME", null);
      expect(File.expandPath("~/a")).toBe(join(homedir, "a"));
      expect(Dir.home()).toBe(homedir);
      useOs(() => null);
      expect(() => File.expandPath("~")).toThrow(/^couldn't find home for uid `\d+'$/);
    });

    it("reads HOME for the login user on a host with no password database", () => {
      useOs();
      setEnv("USER", "rubyspec");
      expect(File.expandPath("~RubySpec/a")).toBe("/rubyspec_home/a");
      expect(() => File.expandPath("~other")).toThrow("user other doesn't exist");
      setEnv("HOME", null);
      expect(() => File.expandPath("~")).toThrow("couldn't find HOME environment -- expanding `~'");
    });
  });

  it("read, binread, write and delete round-trip a file", () => {
    const root = fixture();
    const path = join(root, "sub", "w.txt");
    expect(File.write(path, "héllo")).toBe(6);
    expect(File.read(path)).toBe("héllo");
    expect(File.binread(path)).toEqual(Uint8Array.of(0x68, 0xc3, 0xa9, 0x6c, 0x6c, 0x6f));
    expect(File.binread(path).length).toBe(File.stat(path).size);
    expect(File.isFile(path)).toBe(true);
    expect(File.isDirectory(join(root, "sub"))).toBe(true);
    expect(File.delete(path)).toBe(1);
    expect(File.isExist(path)).toBe(false);
  });

  it("unlink is delete", () => {
    const path = join(fixture(), "u.txt");
    File.write(path, "x");
    expect(File.unlink(path)).toBe(1);
    expect(File.isExist(path)).toBe(false);
  });

  it("executable? answers the stat's execute bit, and false on a missing path", () => {
    // vendor/ruby/v3.3.11/file.c:1966.
    const root = fixture();
    const path = join(root, "x.sh");
    writeFileSync(path, "");
    chmodSync(path, 0o644);
    expect(File.isExecutable(path)).toBe(false);
    chmodSync(path, 0o755);
    expect(File.isExecutable(path)).toBe(true);
    expect(File.isExecutable("/nope/nope")).toBe(false);
  });

  it("directory? and file? answer false rather than raising on a missing path", () => {
    // vendor/ruby/v3.3.11/file.c:1622.
    expect(File.isDirectory("/nope/nope")).toBe(false);
    expect(File.isFile("/nope/nope")).toBe(false);
  });

  it("size? is nil both for a missing file and for an empty one", () => {
    // vendor/ruby/v3.3.11/file.c:2047 answers nil in BOTH cases, not 0.
    const root = fixture();
    writeFileSync(join(root, "empty.rb"), "");
    expect(File.isSize(join(root, "a.rb"))).toBe(7);
    expect(File.isSize(join(root, "empty.rb"))).toBe(null);
    expect(File.isSize(join(root, "nonexistent"))).toBe(null);
  });

  it("stat raises where the predicates swallow, and mtime reads through it", () => {
    // vendor/ruby/v3.3.11/file.c:1329 raises Errno::ENOENT rather than answering nil.
    const root = fixture();
    expect(File.stat(join(root, "a.rb")).size).toBe(7);
    expect(File.mtime(join(root, "a.rb"))).toBeInstanceOf(Date);
    expect(() => File.stat(join(root, "nonexistent"))).toThrow();
  });

  it("mtime truncates a sub-millisecond mtime, as new Date() truncates the clock", () => {
    const root = fixture();
    utimesSync(join(root, "a.rb"), 1000.0007, 1000.0007);
    expect(File.mtime(join(root, "a.rb")).getTime()).toBe(1_000_000);
  });

  it("mtime truncates toward the epoch on both sides of it, through every stat entry point", async () => {
    const root = fixture();
    const path = join(root, "a.rb");
    utimesSync(path, "-0.0007", "-0.0007");
    expect(File.mtime(path).getTime()).toBe(0);
    utimesSync(path, 1000.0007, 1000.0007);
    const fs = getFs();
    const fd = openSync(path, "r");
    expect(fs.fstatSync!(fd).mtime.getTime()).toBe(1_000_000);
    closeSync(fd);
    expect(fs.lstatSync(path).mtime.getTime()).toBe(1_000_000);
    expect((await fs.stat!(path)).mtime.getTime()).toBe(1_000_000);
    expect((await fs.lstat!(path)).mtime.getTime()).toBe(1_000_000);
  });

  it("readable? is an access check, not the existence check exist? is", () => {
    // vendor/ruby/v3.3.11/file.c:1826 is eaccess(R_OK), not the stat exist? does.
    const root = fixture();
    const path = join(root, "a.rb");
    chmodSync(path, 0o000);
    let accessible = true;
    try {
      readFileSync(path);
    } catch {
      accessible = false;
    }

    expect(File.isExist(path)).toBe(true);
    expect(File.isReadable(path)).toBe(accessible);
  });

  it("ALT_SEPARATOR is the backslash where the path backend is DOSISH, and nil elsewhere", () => {
    expect(File.ALT_SEPARATOR).toBe(null);
    expect(File.SEPARATOR).toBe("/");
    withWindowsPath(() => {
      expect(File.ALT_SEPARATOR).toBe("\\");
      expect(File.SEPARATOR).toBe("/");
    });
  });

  it("NULL is the null device of the path backend's platform", () => {
    expect(File.NULL).toBe("/dev/null");
    withWindowsPath(() => {
      expect(File.NULL).toBe("NUL");
    });
  });

  it("join treats ALT_SEPARATOR as a boundary separator where one is defined", () => {
    expect(File.join("a\\", "b")).toBe("a\\/b");
    expect(File.join("a", "\\b")).toBe("a/\\b");
    withWindowsPath(() => {
      expect(File.join("a\\", "b")).toBe("a\\b");
      expect(File.join("a", "\\b")).toBe("a\\b");
      expect(File.join("a/", "b")).toBe("a/b");
    });
  });

  it("chown ignores a nil owner or group", () => {
    const calls: [string, number, number][] = [];
    const previous = fsAdapterConfig.adapter;
    registerFsAdapter(
      "chown-recorder",
      {
        chownSync: (path: string, uid: number, gid: number) => {
          calls.push([path, uid, gid]);
        },
      } as unknown as FsAdapter,
      posixPath,
    );
    fsAdapterConfig.adapter = "chown-recorder";
    try {
      expect(File.chown(null, 100, "testfile")).toBe(1);
      expect(File.chown(500, null, "testfile")).toBe(1);
      expect(File.chown(null, null)).toBe(0);
    } finally {
      fsAdapterConfig.adapter = previous;
    }
    expect(calls).toEqual([
      ["testfile", -1, 100],
      ["testfile", 500, -1],
    ]);
  });

  it("identical? compares device and inode, and reads them off an open stream", () => {
    const root = fixture();
    const path = join(root, "ident.txt");
    const file = File.open(path, "w+");
    expect(File.isIdentical(file, path)).toBe(true);
    expect(File.isIdentical(path, root)).toBe(false);
    file.close();
    expect(File.isIdentical(path, join(root, "missing.txt"))).toBe(false);
  });

  it("identical? awaited compares device and inode, and reads them off an open stream", async () => {
    const root = fixture();
    const path = join(root, "ident.txt");
    const file = File.open(path, "w+");
    expect(await File.isIdenticalAsync(file, path)).toBe(true);
    expect(await File.isIdenticalAsync(path, root)).toBe(false);
    file.close();
    expect(await File.isIdenticalAsync(path, join(root, "missing.txt"))).toBe(false);
  });

  it("symlink and link answer 0 and make the two names identical", async () => {
    const root = fixture();
    const source = join(root, "a.rb");
    expect(await File.isSymlinkAsync(join(root, "broken"))).toBe(true);
    expect(await File.isSymlinkAsync(join(root, "missing"))).toBe(false);
    expect(await File.chmodAsync(0o600, source)).toBe(1);
    expect(statSync(source).mode & 0o777).toBe(0o600);

    expect(await File.symlinkAsync(source, join(root, "soft"))).toBe(0);
    expect(await File.isSymlinkAsync(join(root, "soft"))).toBe(true);
    expect(await File.isIdenticalAsync(source, join(root, "soft"))).toBe(true);

    expect(await File.linkAsync(source, join(root, "hard"))).toBe(0);
    expect(await File.isSymlinkAsync(join(root, "hard"))).toBe(false);
    expect(await File.isIdenticalAsync(source, join(root, "hard"))).toBe(true);

    await expect(File.symlinkAsync(source, join(root, "soft"))).rejects.toThrow(/EEXIST/);
  });

  it("exist? follows a symlink, and write takes a String held as its bytes", async () => {
    const root = fixture();
    expect(await File.isExistAsync(join(root, "a.rb"))).toBe(true);
    expect(await File.isExistAsync(join(root, "broken"))).toBe(false);

    expect(await File.writeAsync(join(root, "raw"), Uint8Array.from([0xff, 0x61]))).toBe(2);
    expect(Array.from(readFileSync(join(root, "raw")))).toEqual([0xff, 0x61]);
  });

  it("symlink and link raise NotImplementedError on a backend with neither", async () => {
    const previous = fsAdapterConfig.adapter;
    registerFsAdapter("linkless", {} as unknown as FsAdapter, posixPath);
    fsAdapterConfig.adapter = "linkless";
    try {
      await expect(File.symlinkAsync("a", "b")).rejects.toThrow(
        "symlink() function is unimplemented on this machine",
      );
      await expect(File.linkAsync("a", "b")).rejects.toThrow(
        "link() function is unimplemented on this machine",
      );
      expect(await File.chmodAsync(0o644, "a", "b")).toBe(2);
      expect(await File.isSymlinkAsync("a")).toBe(false);
    } finally {
      fsAdapterConfig.adapter = previous;
    }
  });
});

describe("File.fnmatch", () => {
  const cases: Array<[string, string, number, boolean]> = [
    ["*/*.tse", "foo/bar.tse", 0, true],
    ["*.tse", "foo/bar.tse", 0, true],
    ["**/*.tse", "a/b/c.tse", 0, true],
    ["**/*.tse", "c.tse", 0, false],
    ["a?c", "abc", 0, true],
    ["a[bc]d", "abd", 0, true],
    ["a[!bc]d", "aed", 0, true],
    ["a[!bc]d", "abd", 0, false],
    ["[a-c]x", "bx", 0, true],
    ["{a,b}.rb", "b.rb", 0, false],
    ["{a,b}.rb", "b.rb", File.FNM_EXTGLOB, true],
    ["{a,{b,c}}x", "cx", File.FNM_EXTGLOB, true],
    ["*", ".foo", 0, false],
    ["*", ".foo", File.FNM_DOTMATCH, true],
    ["a/*", "a/.foo", 0, true],
    ["?foo", ".foo", 0, false],
    ["a*", "a/b", 0, true],
    ["a*", "a/b", File.FNM_PATHNAME, false],
    ["**/foo", "a/b/foo", File.FNM_PATHNAME, true],
    ["**/foo", "foo", File.FNM_PATHNAME, true],
    ["*/foo", "a/b/foo", File.FNM_PATHNAME, false],
    ["\\*", "*", 0, true],
    ["\\*", "*", File.FNM_NOESCAPE, false],
    ["A*", "abc", File.FNM_CASEFOLD, true],
    ["[]]", "]", 0, false],
    ["[ab]", "A", File.FNM_CASEFOLD, false],
    ["[ab]", "B", File.FNM_CASEFOLD, true],
    ["[b]", "B", File.FNM_CASEFOLD, false],
    ["app/views/*/*.tse", "app/views/users/index.tse", 0, true],
    ["?", "\u{1F600}", 0, true],
    ["[\u{1F600}]", "\u{1F600}", 0, true],
    ["*\u{1F600}", "ab\u{1F600}", 0, true],
    ["a?c", "a\u{1F600}c", 0, true],
    ["[\u{1F600}-\u{1F602}]", "\u{1F601}", 0, true],
    ["\u{1F600}*", "\u{1F600}bc", 0, true],
  ];

  cases.forEach(([pattern, path, flags, matches]) => {
    it(`matches ${pattern} against ${path} with flags ${flags}`, () => {
      expect(File.fnmatch(pattern, path, flags)).toBe(matches);
    });
  });

  it("read decodes through the encoding: option, rather than always as UTF-8", () => {
    // vendor/ruby/v3.3.11/io.c:12163 open_key_args — the opt hash opens the stream.
    const path = File.join(mkdtempSync(join(tmpdir(), "trails-file-")), "latin1.txt");
    File.binwrite(path, Uint8Array.of(0x68, 0xe9, 0x6c));
    expect(File.read(path, { encoding: "ISO-8859-1" })).toBe("hél");
    expect(File.read(path, { encoding: "ASCII-8BIT" })).toEqual(Uint8Array.of(0x68, 0xe9, 0x6c));
  });
});

describe("File.foreach", () => {
  it("yields each line with its separator, streaming past a chunk boundary", () => {
    const root = fixture();
    const path = join(root, "lines.txt");
    const long = "é".repeat(5000);
    writeFileSync(path, `a\n${long}\nlast`);
    const lines: string[] = [];
    expect(File.foreach(path, (line) => lines.push(line))).toBeNull();
    expect(lines).toEqual(["a\n", `${long}\n`, "last"]);
  });
});

describe("File.openAsync", () => {
  it("reads to EOF by readAsync with no length, bytes in binary mode", async () => {
    const path = join(fixture(), "all.txt");
    writeFileSync(path, `é${"x".repeat(20000)}`);
    expect(await File.openAsync(path, "r", (f) => f.readAsync())).toBe(`é${"x".repeat(20000)}`);
    const bytes = await File.openAsync(path, "rb", (f) => f.readAsync());
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect((bytes as Uint8Array).length).toBe(20002);
    expect(await File.openAsync(path, "rb", (f) => f.readAsync(null))).toEqual(bytes);
    expect(await File.openAsync(path, "rb", (f) => f.readAsync(0))).toEqual(new Uint8Array(0));
  });

  it("yields each line by eachAsync, separator retained, and closes after the block", async () => {
    const path = join(fixture(), "lines.txt");
    writeFileSync(path, `é\n${"x".repeat(70000)}é\nlast`);
    let inner: File | null = null;
    const lines = await File.openAsync(path, "r", async (file: File) => {
      inner = file;
      const seen: unknown[] = [];
      for await (const line of file.eachAsync()) seen.push(line);
      return seen;
    });
    expect(lines).toEqual(["é\n", `${"x".repeat(70000)}é\n`, "last"]);
    expect(inner!.isClosed()).toBe(true);
    expect(inner!.path()).toBe(path);
  });

  it("passes the opt hash through, ahead of the block", async () => {
    const path = join(fixture(), "bin.txt");
    writeFileSync(path, "a\n");
    const lines = await File.openAsync(path, "r", { externalEncoding: "ASCII-8BIT" }, async (f) => {
      const seen: unknown[] = [];
      for await (const line of f.eachAsync()) seen.push(line);
      return seen;
    });
    expect(lines).toEqual([Uint8Array.of(0x61, 0x0a)]);
  });

  it("keeps a character straddling two read chunks", async () => {
    const path = join(fixture(), "straddle.txt");
    const head = "x".repeat(8191);
    writeFileSync(path, `${head}é\n`);
    const lines = await File.openAsync(path, "r", async (f) => {
      const seen: unknown[] = [];
      for await (const line of f.eachAsync()) seen.push(line);
      return seen;
    });
    expect(lines).toEqual([`${head}é\n`]);
  });

  it("resumes where gets stopped", async () => {
    const path = join(fixture(), "mixed.txt");
    writeFileSync(path, "a\nb\nc\n");
    const lines = await File.openAsync(path, "r", async (f) => {
      const seen: unknown[] = [f.gets()];
      for await (const line of f.eachAsync()) seen.push(line);
      return seen;
    });
    expect(lines).toEqual(["a\n", "b\n", "c\n"]);
  });

  it("closes the descriptor when the stream cannot be built", async () => {
    const path = join(fixture(), "bad.txt");
    writeFileSync(path, "a");
    const closeSync = vi.spyOn(getFs(), "closeSync");
    await expect(File.openAsync(path, "r:NOT-AN-ENCODING")).rejects.toThrow();
    expect(closeSync).toHaveBeenCalledTimes(1);
    closeSync.mockRestore();
  });

  it("rejects with the errno a missing file raises", async () => {
    await expect(File.openAsync(join(fixture(), "missing"), "r")).rejects.toThrow(/ENOENT/);
  });

  describe("File.statAsync", () => {
    const root = mkdtempSync(join(tmpdir(), "trails-file-stat-"));

    it("answers a File::Stat for a file and a directory", async () => {
      const path = join(root, "five.txt");
      writeFileSync(path, "12345");
      const stat = await File.statAsync(path);
      expect(stat.isDirectory()).toBe(false);
      expect(stat.size).toBe(5);
      expect(stat.mtime).toBeInstanceOf(Date);
      expect((await File.statAsync(root)).isDirectory()).toBe(true);
    });

    it("answers readable? from the owner's read bit", async () => {
      const path = join(root, "secret.txt");
      writeFileSync(path, "x");
      chmodSync(path, 0o644);
      expect((await File.statAsync(path)).isReadable()).toBe(true);
      chmodSync(path, 0o200);
      const root_ = (globalThis as { process?: { geteuid?(): number } }).process?.geteuid?.() === 0;
      expect((await File.statAsync(path)).isReadable()).toBe(root_);
    });
  });
});

describe("File.open with File::Constants flags", () => {
  it("creates exclusively, then raises Errno::EEXIST", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "trails-file-flags-")), "pid");
    const flags = File.CREAT | File.EXCL | File.WRONLY;
    await File.openAsync(path, flags, (file) => file.writeAsync("12"));
    expect(readFileSync(path, "utf8")).toBe("12");
    await expect(File.openAsync(path, flags, () => null)).rejects.toThrow(Errno.EEXIST);
    expect(() => File.open(path, flags, () => null)).toThrow(Errno.EEXIST);
    File.open(path, File.WRONLY | File.APPEND, (file) => file.write("3"));
    expect(File.open(path, File.RDONLY, (file) => file.read())).toBe("123");
  });
});
