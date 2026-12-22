import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ThreadError } from "@blazetrails/ruby-compat/thread-error";
import { env as ENV, setEnv, stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";

import { Dotenv } from "../lib/dotenv.js";

const stubbed = vi.hoisted(() => ({ ENV: null as Record<string, string> | null }));

vi.mock("@blazetrails/ruby-compat/process-adapter", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@blazetrails/ruby-compat/process-adapter")>();
  return {
    ...original,
    get env() {
      return stubbed.ENV ?? original.env;
    },
    envReplace(hash: Record<string, string>) {
      if (!stubbed.ENV) return original.envReplace(hash);
      for (const key of Object.keys(stubbed.ENV)) delete stubbed.ENV[key];
      return Object.assign(stubbed.ENV, hash);
    },
  };
});

const __dir__ = File.dirname(import.meta.filename);

function fixturePath(...parts: string[]) {
  return new Pathname(__dir__).join("./fixtures", ...parts);
}

function captureOutput(block: () => unknown): string {
  let output = "";
  const write = (chunk: unknown) => {
    output += String(chunk);
    return true;
  };
  const spies = [
    vi.spyOn(stderr, "write").mockImplementation(write),
    vi.spyOn(stdout, "write").mockImplementation(write),
  ];
  try {
    block();
    return output;
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}

function receiveNewAndCallOriginal() {
  const { Environment } = Dotenv;
  return vi.spyOn(Dotenv, "Environment").mockImplementation(function (...args) {
    return new Environment(...args);
  });
}

function expand(path: string): string {
  return File.expandPath(path);
}

type Instrument = NonNullable<typeof Dotenv.instrumenter>["instrument"];

type Filename = Parameters<typeof Dotenv.loadBang>[0];

let envFiles: Filename[];
let subject: () => Record<string, unknown>;

function sharedLoad(): void {
  describe("with no args", () => {
    beforeEach(() => {
      envFiles = [];
    });

    it("defaults to .env", () => {
      const environmentNew = receiveNewAndCallOriginal();
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expand(".env"), expect.anything());
    });
  });

  describe("with a tilde path", () => {
    beforeEach(() => {
      envFiles = ["~/.env"];
    });

    it("expands the path", () => {
      const expected = expand("~/.env");
      vi.spyOn(File, "isExist").mockImplementation((arg) => arg === expected);
      const environment = new Dotenv.Environment(".env");
      const environmentNew = vi.spyOn(Dotenv, "Environment").mockImplementation(function () {
        return environment;
      });
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expected, expect.anything());
    });
  });

  describe("with multiple files", () => {
    beforeEach(() => {
      envFiles = [".env", fixturePath("plain.env")];
    });

    const expected = {
      OPTION_A: "1",
      OPTION_B: "2",
      OPTION_C: "3",
      OPTION_D: "4",
      OPTION_E: "5",
      PLAIN: "true",
      DOTENV: "true",
    };

    it("loads all files", () => {
      subject();
      for (const [key, value] of Object.entries(expected)) {
        expect(ENV[key]).toBe(value);
      }
    });

    it("returns hash of loaded variables", () => {
      expect(subject()).toEqual(expected);
    });

    it("does not return unchanged variables", () => {
      setEnv("OPTION_A", "1");
      expect(subject()).not.toHaveKey("OPTION_A");
    });
  });
}

function sharedOverwrite(): void {
  sharedLoad();

  describe("with multiple files", () => {
    beforeEach(() => {
      envFiles = [fixturePath("important.env"), fixturePath("plain.env")];
    });

    const expected = {
      OPTION_A: "abc",
      OPTION_B: "2",
      OPTION_C: "3",
      OPTION_D: "4",
      OPTION_E: "5",
      PLAIN: "false",
    };

    it("respects the file importance order", () => {
      subject();
      for (const [key, value] of Object.entries(expected)) {
        expect(ENV[key]).toBe(value);
      }
    });
  });
}

describe("Dotenv", () => {
  let savedPwd: string;

  beforeEach(() => {
    Dotenv.save();
    savedPwd = Dir.pwd();
    Dir.chdir(File.expandPath("../fixtures", import.meta.filename));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Dir.chdir(savedPwd);
    Dotenv.restore();
    stubbed.ENV = null;
  });

  describe("load", () => {
    let options: { overwrite?: boolean | "warn"; ignore?: boolean };

    beforeEach(() => {
      envFiles = [];
      options = {};
      subject = () => Dotenv.load(...envFiles, options);
    });

    sharedLoad();

    it("initializes the Environment with overwrite: false", () => {
      const environmentNew = receiveNewAndCallOriginal();
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        overwrite: false,
      });
    });

    it("warns about not overwriting when requested", () => {
      options.overwrite = "warn";
      setEnv("DOTENV", "false");

      expect(captureOutput(subject)).toBe('Warning: dotenv not overwriting ENV["DOTENV"]\n');

      expect(ENV["DOTENV"]).toBe("false");
    });

    describe("when the file does not exist", () => {
      beforeEach(() => {
        envFiles = [".env_does_not_exist"];
      });

      it("fails silently", () => {
        expect(subject).not.toThrow();
      });

      it("does not change ENV", async () => {
        await expect(subject).not.toChange(() => rbInspect(ENV));
      });
    });

    describe("when the file is a directory", () => {
      let dir: string;

      beforeEach(() => {
        dir = Dir.mktmpdir();
        envFiles = [dir];
      });

      afterEach(() => {
        Dir.delete(dir);
      });

      it("fails silently with ignore: true (default)", () => {
        expect(subject).not.toThrow();
      });

      it("raises error with ignore: false", () => {
        options.ignore = false;
        expect(subject).toThrow(/Is a directory/);
      });
    });
  });

  describe("load!", () => {
    beforeEach(() => {
      envFiles = [];
      subject = () => Dotenv.loadBang(...envFiles);
    });

    sharedLoad();

    it("initializes Environment with overwrite: false", () => {
      const environmentNew = receiveNewAndCallOriginal();
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        overwrite: false,
      });
    });

    describe("when one file exists and one does not", () => {
      beforeEach(() => {
        envFiles = [".env", ".env_does_not_exist"];
      });

      it("raises an Errno::ENOENT error", () => {
        expect(subject).toThrow(Errno.ENOENT);
      });
    });
  });

  describe("overwrite", () => {
    beforeEach(() => {
      envFiles = [fixturePath("plain.env")];
      subject = () => Dotenv.overwrite(...envFiles);
    });

    sharedLoad();
    sharedOverwrite();

    it("initializes the Environment overwrite: true", () => {
      const environmentNew = receiveNewAndCallOriginal();
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        overwrite: true,
      });
    });

    describe("when loading a file containing already set variables", () => {
      beforeEach(() => {
        envFiles = [fixturePath("plain.env")];
      });

      it("overwrites any existing ENV variables", () => {
        setEnv("OPTION_A", "predefined");

        subject();

        expect(ENV["OPTION_A"]).toBe("1");
      });
    });

    describe("when the file does not exist", () => {
      beforeEach(() => {
        envFiles = [".env_does_not_exist"];
      });

      it("fails silently", () => {
        expect(subject).not.toThrow();
      });

      it("does not change ENV", async () => {
        await expect(subject).not.toChange(() => rbInspect(ENV));
      });
    });
  });

  describe("overwrite!", () => {
    beforeEach(() => {
      envFiles = [fixturePath("plain.env")];
      subject = () => Dotenv.overwriteBang(...envFiles);
    });

    sharedLoad();
    sharedOverwrite();

    it("initializes the Environment with overwrite: true", () => {
      const environmentNew = receiveNewAndCallOriginal();
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        overwrite: true,
      });
    });

    describe("when loading a file containing already set variables", () => {
      beforeEach(() => {
        envFiles = [fixturePath("plain.env")];
      });

      it("overwrites any existing ENV variables", () => {
        setEnv("OPTION_A", "predefined");
        subject();
        expect(ENV["OPTION_A"]).toBe("1");
      });
    });

    describe("when one file exists and one does not", () => {
      beforeEach(() => {
        envFiles = [".env", ".env_does_not_exist"];
      });

      it("raises an Errno::ENOENT error", () => {
        expect(subject).toThrow(Errno.ENOENT);
      });
    });
  });

  describe("with an instrumenter", () => {
    let instrumenter: { instrument: Mock<Instrument> };

    beforeEach(() => {
      instrumenter = { instrument: vi.fn<Instrument>(() => ({})) };
      Dotenv.instrumenter = instrumenter;
    });

    afterEach(() => {
      Dotenv.instrumenter = null;
    });

    describe("load", () => {
      it("instruments if the file exists", () => {
        instrumenter.instrument.mockImplementation((name, payload) => {
          expect(name).toBe("load.dotenv");
          expect(payload.env).toBeInstanceOf(Dotenv.Environment);
          return {};
        });
        Dotenv.load();
        expect(instrumenter.instrument).toHaveBeenCalledOnce();
      });

      it("does not instrument if file does not exist", () => {
        Dotenv.load(".doesnotexist");
        expect(instrumenter.instrument).not.toHaveBeenCalled();
      });
    });
  });

  describe("require keys", () => {
    beforeEach(() => {
      setEnv("TEST", null);
      envFiles = [".env", fixturePath("bom.env")];
      Dotenv.load(...envFiles);
    });

    it("raises exception with not defined mandatory ENV keys", () => {
      expect(() => Dotenv.requireKeys("BOM", "TEST")).toThrow(
        expect.objectContaining({
          constructor: Dotenv.MissingKeys,
          message: 'Missing required configuration key: ["TEST"]',
        }),
      );
    });

    it("raises exception when missing multiple mandator keys", () => {
      expect(() => Dotenv.requireKeys("TEST1", "TEST2")).toThrow(
        expect.objectContaining({
          constructor: Dotenv.MissingKeys,
          message: 'Missing required configuration keys: ["TEST1", "TEST2"]',
        }),
      );
    });
  });

  describe("parse", () => {
    beforeEach(() => {
      envFiles = [];
      subject = () => Dotenv.parse(...envFiles);
    });

    describe("with no args", () => {
      beforeEach(() => {
        envFiles = [];
      });

      it("defaults to .env", () => {
        const environmentNew = receiveNewAndCallOriginal();
        subject();
        expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expand(".env"), expect.anything());
      });
    });

    describe("with a tilde path", () => {
      beforeEach(() => {
        envFiles = ["~/.env"];
      });

      it("expands the path", () => {
        const expected = expand("~/.env");
        vi.spyOn(File, "isExist").mockImplementation((arg) => arg === expected);
        const environment = new Dotenv.Environment(".env");
        const environmentNew = vi.spyOn(Dotenv, "Environment").mockImplementation(function () {
          return environment;
        });
        subject();
        expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expected, expect.anything());
      });
    });

    describe("with multiple files", () => {
      beforeEach(() => {
        envFiles = [".env", fixturePath("plain.env")];
      });

      const expected = {
        OPTION_A: "1",
        OPTION_B: "2",
        OPTION_C: "3",
        OPTION_D: "4",
        OPTION_E: "5",
        PLAIN: "true",
        DOTENV: "true",
      };

      it("does not modify ENV", () => {
        subject();
        for (const [key, _value] of Object.entries(expected)) {
          expect(ENV[key]).toBeUndefined();
        }
      });

      it("returns hash of parsed key/value pairs", () => {
        expect(subject()).toEqual(expected);
      });
    });

    it("initializes the Environment with overwrite: false", () => {
      const environmentNew = receiveNewAndCallOriginal();
      subject();
      expect(environmentNew).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
        overwrite: false,
      });
    });

    describe("when the file does not exist", () => {
      beforeEach(() => {
        envFiles = [".env_does_not_exist"];
      });

      it("fails silently", () => {
        expect(subject).not.toThrow();
        expect(subject()).toEqual({});
      });
    });
  });

  describe("Unicode", () => {
    const subject = fixturePath("bom.env");

    it("loads a file with a Unicode BOM", () => {
      expect(Dotenv.load(subject)).toEqual({ BOM: "UTF-8" });
    });

    it("fixture file has UTF-8 BOM", () => {
      const contents = String.fromCharCode(...File.binread(subject));
      expect(contents).toSatisfy((actual: string) => actual.startsWith("\xEF\xBB\xBF"));
    });
  });

  describe("restore", () => {
    it("restores previously saved snapshot", () => {
      setEnv("MODIFIED", "true");
      Dotenv.restore();
      expect(ENV["MODIFIED"]).toBeUndefined();
    });

    it("raises an error in threads", async () => {
      setEnv("MODIFIED", "true");
      await new Thread(() => {
        expect(() => Dotenv.restore()).toThrow(
          expect.objectContaining({
            constructor: ThreadError,
            message: expect.stringMatching(/not thread safe/),
          }),
        );
      }).join();
      expect(ENV["MODIFIED"]).toBe("true");
    });

    it("is a noop if nil state provided", () => {
      expect(() => Dotenv.restore(null)).not.toThrow();
    });

    it("is a noop if no previously saved state", () => {
      expect(Dotenv._diff).toBeInstanceOf(Dotenv.Diff);
      Dotenv._diff = null;
      expect(() => Dotenv.restore()).not.toThrow();
    });

    it("can save and restore stubbed ENV", () => {
      stubbed.ENV = { ...(ENV as Record<string, string>), STUBBED: "1" };
      Dotenv.save();
      stubbed.ENV["MODIFIED"] = "1";
      Dotenv.restore();
      expect(ENV["STUBBED"]).toBe("1");
      expect(ENV["MODIFED"]).toBeUndefined();
    });
  });

  describe("modify", () => {
    it("sets values for the block", async () => {
      setEnv("FOO", "initial");

      await Dotenv.modify({ FOO: "during", BAR: "baz" }, () => {
        expect(ENV["FOO"]).toBe("during");
        expect(ENV["BAR"]).toBe("baz");
      });

      expect(ENV["FOO"]).toBe("initial");
      expect(ENV).not.toHaveKey("BAR");
    });
  });

  describe("update", () => {
    it("sets new variables", () => {
      Dotenv.update({ OPTION_A: "1" });
      expect(ENV["OPTION_A"]).toBe("1");
    });

    it("does not overwrite defined variables", () => {
      setEnv("OPTION_A", "original");
      Dotenv.update({ OPTION_A: "updated" });
      expect(ENV["OPTION_A"]).toBe("original");
    });

    describe("with overwrite: true", () => {
      it("sets new variables", () => {
        Dotenv.update({ OPTION_A: "1" }, { overwrite: true });
        expect(ENV["OPTION_A"]).toBe("1");
      });

      it("overwrites defined variables", () => {
        setEnv("OPTION_A", "original");
        Dotenv.update({ OPTION_A: "updated" }, { overwrite: true });
        expect(ENV["OPTION_A"]).toBe("updated");
      });
    });
  });
});
