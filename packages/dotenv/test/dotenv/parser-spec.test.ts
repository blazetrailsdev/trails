import { afterEach, describe, expect, it } from "vitest";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import "../spec-helper.js";

import { Dotenv } from "../../lib/dotenv.js";

describe("Dotenv::Parser", () => {
  function env(...args: Parameters<typeof Dotenv.Parser.call>) {
    return Dotenv.Parser.call(...args);
  }

  afterEach(() => {
    setEnv("FOO", null);
    setEnv("DOTENV_LINEBREAK_MODE", null);
  });

  it("parses unquoted values", () => {
    expect(env("FOO=bar")).toEqual({ FOO: "bar" });
  });

  it("parses unquoted values with spaces after seperator", () => {
    expect(env("FOO= bar")).toEqual({ FOO: "bar" });
  });

  it("parses unquoted escape characters correctly", () => {
    expect(env("FOO=bar\\ bar")).toEqual({ FOO: "bar bar" });
  });

  it("parses values with spaces around equal sign", () => {
    expect(env("FOO =bar")).toEqual({ FOO: "bar" });
    expect(env("FOO= bar")).toEqual({ FOO: "bar" });
  });

  it("parses values with leading spaces", () => {
    expect(env("  FOO=bar")).toEqual({ FOO: "bar" });
  });

  it("parses values with following spaces", () => {
    expect(env("FOO=bar  ")).toEqual({ FOO: "bar" });
  });

  it("parses double quoted values", () => {
    expect(env('FOO="bar"')).toEqual({ FOO: "bar" });
  });

  it("parses double quoted values with following spaces", () => {
    expect(env('FOO="bar"  ')).toEqual({ FOO: "bar" });
  });

  it("parses single quoted values", () => {
    expect(env("FOO='bar'")).toEqual({ FOO: "bar" });
  });

  it("parses single quoted values with following spaces", () => {
    expect(env("FOO='bar'  ")).toEqual({ FOO: "bar" });
  });

  it("parses escaped double quotes", () => {
    expect(env(String.raw`FOO="escaped\"bar"`)).toEqual({ FOO: 'escaped"bar' });
  });

  it("parses empty values", () => {
    expect(env("FOO=")).toEqual({ FOO: "" });
  });

  it("expands variables found in values", () => {
    expect(env("FOO=test\nBAR=$FOO")).toEqual({ FOO: "test", BAR: "test" });
  });

  it("parses variables wrapped in brackets", () => {
    expect(env("FOO=test\nBAR=${FOO}bar")).toEqual({ FOO: "test", BAR: "testbar" });
  });

  it("expands variables from ENV if not found in .env", () => {
    setEnv("FOO", "test");
    expect(env("BAR=$FOO")).toEqual({ BAR: "test" });
  });

  it("expands variables from ENV if found in .env during load", () => {
    setEnv("FOO", "test");
    expect(env("FOO=development\nBAR=${FOO}")["BAR"]).toBe("test");
  });

  it("doesn't expand variables from ENV if in local env in overwrite", () => {
    setEnv("FOO", "test");
    expect(env("FOO=development\nBAR=${FOO}")["BAR"]).toBe("test");
  });

  it("expands undefined variables to an empty string", () => {
    expect(env("BAR=$FOO")).toEqual({ BAR: "" });
  });

  it("expands variables in double quoted strings", () => {
    expect(env('FOO=test\nBAR="quote $FOO"')).toEqual({ FOO: "test", BAR: "quote test" });
  });

  it("does not expand variables in single quoted strings", () => {
    expect(env("BAR='quote $FOO'")).toEqual({ BAR: "quote $FOO" });
  });

  it("does not expand escaped variables", () => {
    expect(env(String.raw`FOO="foo\$BAR"`)).toEqual({ FOO: "foo$BAR" });
    expect(env(String.raw`FOO="foo\${BAR}"`)).toEqual({ FOO: "foo${BAR}" });
    expect(env('FOO=test\nBAR="foo\\${FOO} ${FOO}"')).toEqual({
      FOO: "test",
      BAR: "foo${FOO} test",
    });
  });

  it("parses yaml style options", () => {
    expect(env("OPTION_A: 1")).toEqual({ OPTION_A: "1" });
  });

  it("parses export keyword", () => {
    expect(env("export OPTION_A=2")).toEqual({ OPTION_A: "2" });
  });

  it("allows export line if you want to do it that way", () => {
    expect(env("OPTION_A=2\nexport OPTION_A")).toEqual({ OPTION_A: "2" });
  });

  it("allows export line if you want to do it that way and checks for unset variables", () => {
    expect(() => env("OPTION_A=2\nexport OH_NO_NOT_SET")).toThrow(
      expect.objectContaining({
        constructor: Dotenv.FormatError,
        message: 'Line "export OH_NO_NOT_SET" has an unset variable',
      }),
    );
  });

  it("escapes \\n in quoted strings", () => {
    expect(env(String.raw`FOO="bar\nbaz"`)).toEqual({ FOO: "bar\\nbaz" });
    expect(env(String.raw`FOO="bar\\nbaz"`)).toEqual({ FOO: "bar\\nbaz" });
  });

  it("expands \\n and \\r in quoted strings with DOTENV_LINEBREAK_MODE=legacy in current file", () => {
    setEnv("DOTENV_LINEBREAK_MODE", "strict");

    const contents = ["DOTENV_LINEBREAK_MODE=legacy", String.raw`FOO="bar\nbaz\rfizz"`].join("\n");
    expect(env(contents)).toEqual({ DOTENV_LINEBREAK_MODE: "legacy", FOO: "bar\nbaz\rfizz" });
  });

  it("expands \\n and \\r in quoted strings with DOTENV_LINEBREAK_MODE=legacy in ENV", () => {
    setEnv("DOTENV_LINEBREAK_MODE", "legacy");
    const contents = String.raw`FOO="bar\nbaz\rfizz"`;
    expect(env(contents)).toEqual({ FOO: "bar\nbaz\rfizz" });
  });

  it('parses variables with "." in the name', () => {
    expect(env("FOO.BAR=foobar")).toEqual({ "FOO.BAR": "foobar" });
  });

  it("strips unquoted values", () => {
    expect(env("foo=bar ")).toEqual({ foo: "bar" });
  });

  it("ignores lines that are not variable assignments", () => {
    expect(env("lol$wut")).toEqual({});
  });

  it("ignores empty lines", () => {
    expect(env("\n \t  \nfoo=bar\n \nfizz=buzz")).toEqual({ foo: "bar", fizz: "buzz" });
  });

  it("does not ignore empty lines in quoted string", () => {
    const value = "a\n\nb\n\nc";
    expect(env(`FOO="${value}"`)).toEqual({ FOO: value });
  });

  it("ignores inline comments", () => {
    expect(env("foo=bar # this is foo")).toEqual({ foo: "bar" });
  });

  it("allows # in quoted value", () => {
    expect(env('foo="bar#baz" # comment')).toEqual({ foo: "bar#baz" });
  });

  it("allows # in quoted value with spaces after seperator", () => {
    expect(env('foo= "bar#baz" # comment')).toEqual({ foo: "bar#baz" });
  });

  it("ignores comment lines", () => {
    expect(env("\n\n\n # HERE GOES FOO \nfoo=bar")).toEqual({ foo: "bar" });
  });

  it("ignores commented out variables", () => {
    expect(env("# HELLO=world\n")).toEqual({});
  });

  it("ignores comment", () => {
    expect(env("# Uncomment to activate:\n")).toEqual({});
  });

  it("includes variables without values", () => {
    const input = "DATABASE_PASSWORD=\nDATABASE_USERNAME=root\nDATABASE_HOST=/tmp/mysql.sock";

    const output = {
      DATABASE_PASSWORD: "",
      DATABASE_USERNAME: "root",
      DATABASE_HOST: "/tmp/mysql.sock",
    };

    expect(env(input)).toEqual(output);
  });

  it("parses # in quoted values", () => {
    expect(env('foo="ba#r"')).toEqual({ foo: "ba#r" });
    expect(env("foo='ba#r'")).toEqual({ foo: "ba#r" });
  });

  it("parses # in quoted values with following spaces", () => {
    expect(env('foo="ba#r"  ')).toEqual({ foo: "ba#r" });
    expect(env("foo='ba#r'  ")).toEqual({ foo: "ba#r" });
  });

  it("parses empty values", () => {
    expect(env("foo=")).toEqual({ foo: "" });
  });

  it("allows multi-line values in single quotes", () => {
    const envFile = `OPTION_A=first line
export OPTION_B='line 1
line 2
line 3'
OPTION_C="last line"
OPTION_ESCAPED='line one
this is \\'quoted\\'
one more line'`;

    const expectedResult = {
      OPTION_A: "first line",
      OPTION_B: "line 1\nline 2\nline 3",
      OPTION_C: "last line",
      OPTION_ESCAPED: "line one\nthis is \\'quoted\\'\none more line",
    };
    expect(env(envFile)).toEqual(expectedResult);
  });

  it("allows multi-line values in double quotes", () => {
    const envFile = `OPTION_A=first line
export OPTION_B="line 1
line 2
line 3"
OPTION_C="last line"
OPTION_ESCAPED="line one
this is \\"quoted\\"
one more line"`;

    const expectedResult = {
      OPTION_A: "first line",
      OPTION_B: "line 1\nline 2\nline 3",
      OPTION_C: "last line",
      OPTION_ESCAPED: 'line one\nthis is "quoted"\none more line',
    };
    expect(env(envFile)).toEqual(expectedResult);
  });

  it("parses shell commands interpolated in $()", () => {
    expect(env("echo=$(echo hello)")).toEqual({ echo: "hello" });
  });

  it("allows balanced parentheses within interpolated shell commands", () => {
    expect(env('echo=$(echo "$(echo "$(echo "$(echo hello)")")")')).toEqual({ echo: "hello" });
  });

  it("doesn't interpolate shell commands when escape says not to", () => {
    expect(env(String.raw`echo=escaped-\$(echo hello)`)).toEqual({
      echo: "escaped-$(echo hello)",
    });
  });

  it("is not thrown off by quotes in interpolated shell commands", () => {
    expect(env(`interp=$(echo "Quotes won't be a problem")`)["interp"]).toBe(
      "Quotes won't be a problem",
    );
  });

  it("handles parentheses in variables in commands", () => {
    expect(env("FOO='passwo(rd'\nBAR=$(echo '$FOO')")).toEqual({
      FOO: "passwo(rd",
      BAR: "passwo(rd",
    });
  });

  it("handles command to variable to command chain", () => {
    expect(env("FOO=$(echo bar)\nBAR=$(echo $FOO)")).toEqual({ FOO: "bar", BAR: "bar" });
  });

  it("supports carriage return", () => {
    expect(env("FOO=bar\rbaz=fbb")).toEqual({ FOO: "bar", baz: "fbb" });
  });

  it("supports carriage return combine with new line", () => {
    expect(env("FOO=bar\r\nbaz=fbb")).toEqual({ FOO: "bar", baz: "fbb" });
  });

  it("escapes carriage return in quoted strings", () => {
    expect(env(String.raw`FOO="bar\rbaz"`)).toEqual({ FOO: "bar\\rbaz" });
  });

  it("escape $ properly when no alphabets/numbers/_  are followed by it", () => {
    expect(env('FOO="bar\\$ \\$\\$"')).toEqual({ FOO: "bar$ $$" });
  });

  it("ignore $ when it is not escaped and no variable is followed by it", () => {
    expect(env('FOO="bar $ "')).toEqual({ FOO: "bar $ " });
  });

  it("substitutes shell variables within interpolated shell commands", () => {
    expect(env('VAR1=var1\ninterp=$(echo "VAR1 is $VAR1")')["interp"]).toBe("VAR1 is var1");
  });

  it("returns existing value for redefined variable", () => {
    setEnv("FOO", "existing");
    expect(env("FOO=bar")).toEqual({ FOO: "existing" });
  });
});
