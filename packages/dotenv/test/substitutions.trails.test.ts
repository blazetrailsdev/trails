import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { env as ENV, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Command } from "../lib/substitutions/command.js";
import { Variable } from "../lib/substitutions/variable.js";

const env = { A: "a", EMPTY: "" };

beforeEach(() => {
  setEnv("FOO_ENV", "fromenv");
  setEnv("EMPTY", "x");
});

afterEach(() => {
  setEnv("FOO_ENV", null);
  setEnv("EMPTY", null);
});

describe("Dotenv::Substitutions::Variable", () => {
  it("leaves an escaped variable unexpanded", () => {
    expect(Variable.call("\\$A", env)).toBe("$A");
  });

  it("expands ${VAR} and $VAR", () => {
    expect(Variable.call("${A}", env)).toBe("a");
    expect(Variable.call("$A", env)).toBe("a");
  });

  it("reads env before ENV", () => {
    expect(ENV.EMPTY).toBe("x");
    expect(Variable.call("$EMPTY", env)).toBe("");
    expect(Variable.call("$FOO_ENV", env)).toBe("fromenv");
  });

  it("expands an undefined name to an empty string", () => {
    expect(Variable.call("$NOPE", env)).toBe("");
    expect(Variable.call("$a", env)).toBe("");
    expect(Variable.call("$constructor", env)).toBe("");
  });

  it("leaves a bare $ alone", () => {
    expect(Variable.call("$", env)).toBe("$");
    expect(Variable.call("a $ b", env)).toBe("a $ b");
  });
});

describe("Dotenv::Substitutions::Command", () => {
  it("runs a command", () => {
    expect(Command.call("$(echo hi)", env)).toBe("hi");
  });

  it("runs nested commands", () => {
    expect(Command.call('$(echo "$(echo hi)")', env)).toBe("hi");
  });

  it("leaves an escaped command unrun", () => {
    expect(Command.call("\\$(echo hi)", env)).toBe("$(echo hi)");
  });

  it("expands a variable inside a command", () => {
    expect(Command.call("$(echo $A)", env)).toBe("a");
  });

  it("does not match empty or unbalanced parentheses", () => {
    expect(Command.call("$()", env)).toBe("$()");
    expect(Command.call("$(echo (hi)", env)).toBe("$(echo (hi)");
    expect(Command.call("$(())", env)).toBe("$(())");
    expect(Command.call("$(echo ())", env)).toBe("$(echo ())");
  });

  it("chomps one line ending", () => {
    expect(Command.call('x$(printf "a\\r\\n\\n")y', env)).toBe("xa\r\ny");
  });
});
