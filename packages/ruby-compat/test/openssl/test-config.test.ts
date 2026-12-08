import { beforeEach, describe, expect, it } from "vitest";
import { Dir } from "../../lib/dir.js";
import { File } from "../../lib/file.js";
import { OpenSSL } from "../../lib/openssl.js";
import { env } from "../../lib/process-adapter.js";
import { TypeError } from "../../lib/type-error.js";

async function inTmpdir<T>(block: (dir: string) => Promise<T>): Promise<T> {
  return Dir.mktmpdir(null, null, {}, async (dir) => {
    dir = await File.realpathAsync(dir);
    return Dir.chdir(dir, () => block(dir));
  });
}

describe("OpenSSL::TestConfig", () => {
  let it_: InstanceType<typeof OpenSSL.Config>;

  beforeEach(async () => {
    it_ = await OpenSSL.Config.parse(`HOME = .
[ ca ]
default_ca = CA_default
[ CA_default ]
dir = ./demoCA
certs                =                  ./certs
`);
  });

  it("s parse format", async () => {
    const c = await OpenSSL.Config.parse(` baz =qx\t                # "baz = qx"

foo::bar = baz            # shortcut section::key format
  default::bar = baz      # ditto
a=\t \t                   # "a = ": trailing spaces are ignored
 =b                       # " = b": empty key
 =c                       # " = c": empty key (override the above line)
    d=                    # "c = ": trailing comment is ignored

sq = 'foo''b\\'ar'
    dq ="foo""''\\""
    dq2 = foo""bar
esc=a\\r\\n\\b\\tb
foo\\bar = foo\\b\\\\ar
foo\\bar::foo\\bar = baz
[default1  default2]\t\t  # space is allowed in section name
          fo =b  ar       # space allowed in value
[emptysection]
 [dollar ]
foo=bar
bar = $(foo)
baz = 123$(default::bar)456\${foo}798
qux = \${baz}
quxx = $qux.$qux
`);
    expect(c.sections.sort()).toEqual([
      "default",
      "default1  default2",
      "dollar",
      "emptysection",
      "foo",
      "foo\\bar",
    ]);
    expect(Object.keys(c.get("default")).sort()).toEqual([
      "",
      "a",
      "bar",
      "baz",
      "d",
      "dq",
      "dq2",
      "esc",
      "foo\\bar",
      "sq",
    ]);
    expect(c.get("default")[""]).toBe("c");
    expect(c.get("default")["a"]).toBe("");
    expect(c.get("default")["baz"]).toBe("qx");
    expect(c.get("default")["d"]).toBe("");
    expect(c.get("default")["bar"]).toBe("baz");
    expect(c.get("default")["sq"]).toBe("foob'ar");
    expect(c.get("default")["dq"]).toBe("foo''\"");
    expect(c.get("default")["dq2"]).toBe("foobar");
    expect(c.get("default")["esc"]).toBe("a\r\n\b\tb");
    expect(c.get("default")["foo\\bar"]).toBe("foo\b\\ar");
    expect(c.get("foo")["bar"]).toBe("baz");
    expect(c.get("foo\\bar")["foo\\bar"]).toBe("baz");
    expect(c.get("default1  default2")["fo"]).toBe("b  ar");

    expect(c.get("dollar")["foo"]).toBe("bar");
    expect(c.get("dollar")["bar"]).toBe("bar");
    expect(c.get("dollar")["baz"]).toBe("123baz456bar798");
    expect(c.get("dollar")["qux"]).toBe("123baz456bar798");
    expect(c.get("dollar")["quxx"]).toBe("123baz456bar798.123baz456bar798");

    await expect(OpenSSL.Config.parse("foo = $bar")).rejects.toThrow(
      /error in line 1: variable has no value/,
    );
    await expect(OpenSSL.Config.parse("foo = $(bar")).rejects.toThrow(
      /error in line 1: no close brace/,
    );
    await expect(OpenSSL.Config.parse("f o =b  ar      # no space in key")).rejects.toThrow(
      /error in line 1: missing equal sign/,
    );
    await expect(
      OpenSSL.Config.parse(`# comment 1               # comments

#
 # comment 2
\t#comment 3
  [second    ]\t
[third                    # section not terminated
`),
    ).rejects.toThrow(/error in line 7: missing close square bracket/);
  });

  it("s parse include", async () => {
    await inTmpdir(async () => {
      Dir.mkdir("child");
      await File.writeAsync("child/a.conf", "[default]\nfile-a = a.conf\n[sec-a]\na = 123\n");
      await File.writeAsync("child/b.cnf", "[default]\nfile-b = b.cnf\n[sec-b]\nb = 123\n");
      await File.writeAsync(
        "include-child.conf",
        "key_outside_section = value_a\n.include child\n",
      );

      const includeFile =
        "[default]\nfile-main = unnamed\n[sec-main]\nmain = 123\n.include = include-child.conf\n";

      const c1 = await OpenSSL.Config.parse(includeFile);
      expect(c1.sections.sort()).toEqual(["default", "sec-a", "sec-b", "sec-main"]);
      expect(Object.keys(c1.get("default")).sort()).toEqual(["file-a", "file-b", "file-main"]);
      expect(c1.get("sec-a")).toEqual({ a: "123" });
      expect(c1.get("sec-b")).toEqual({ b: "123" });
      expect(c1.get("sec-main")).toEqual({ main: "123", key_outside_section: "value_a" });

      const c2 = await Dir.chdir("child", () => OpenSSL.Config.parse(includeFile));
      expect(c2.sections.sort()).toEqual(["default", "sec-main"]);
    });
  });

  it("get value", () => {
    expect(it_.getValue("ca", "default_ca")).toBe("CA_default");
    expect(it_.getValue("ca", "no such key")).toBeNull();
    expect(it_.getValue("no such section", "no such key")).toBeNull();
    expect(it_.getValue("", "HOME")).toBe(".");
    expect(() => it_.getValue(null as unknown as string, "HOME")).toThrow(TypeError);
    expect(it_.getValue("unknown", "HOME")).toBe(".");
  });

  it("aref", () => {
    expect(it_.get("default")).toEqual({ HOME: "." });
    expect(it_.get("CA_default")).toEqual({ dir: "./demoCA", certs: "./certs" });
    expect(it_.get("no_such_section")).toEqual({});
    expect(it_.get("")).toEqual({});
  });

  it("get value ENV", () => {
    const key = Object.keys(env)[0];
    expect(key).not.toBeNull();
    expect(it_.getValue("ENV", key)).toBe(env[key]);
  });
});
