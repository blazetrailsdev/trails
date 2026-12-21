import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { Errno } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import {
  env as ENV,
  envReplace,
  setEnv,
  stderr,
  stdout,
} from "@blazetrails/ruby-compat/process-adapter";

import { Dotenv } from "../lib/dotenv.js";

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

describe("Dotenv", () => {
  type Filename = Parameters<typeof Dotenv.loadBang>[0];

  let envFiles: Filename[];
  let subject: () => Record<string, unknown>;
  let savedEnv: Record<string, string | undefined>;
  let savedPwd: string;

  beforeEach(() => {
    savedEnv = { ...ENV };
    savedPwd = Dir.pwd();
    Dir.chdir(File.expandPath("../fixtures", import.meta.filename));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Dir.chdir(savedPwd);
    envReplace(savedEnv);
  });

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
        expect(subject()).not.toHaveProperty("OPTION_A");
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

      it("does not change ENV", () => {
        const before = rbInspect(ENV);
        subject();
        expect(rbInspect(ENV)).toBe(before);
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

      it("does not change ENV", () => {
        const before = rbInspect(ENV);
        subject();
        expect(rbInspect(ENV)).toBe(before);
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

  function receiveNewAndCallOriginal() {
    const { Environment } = Dotenv;
    return vi.spyOn(Dotenv, "Environment").mockImplementation(function (...args) {
      return new Environment(...args);
    });
  }

  function expand(path: string): string {
    return File.expandPath(path);
  }
});
