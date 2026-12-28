import { describe, expect, it, vi } from "vitest";
import { BuildMonitor } from "@blazetrails/ember-cli-trails/build-monitor";
import { BuildError } from "@blazetrails/ember-cli-trails/errors";
import type { PathSet } from "@blazetrails/ember-cli-trails/path-set";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";

const BLANK_LINE = "";

interface ErrorFile {
  isExist(): boolean;
  isSize?(): number | null;
  readlines?(): Promise<string[]>;
  delete: ReturnType<typeof vi.fn>;
}

describe("EmberCli::BuildMonitor", () => {
  describe("#reset", () => {
    describe("when there is a build error", () => {
      it("deletes the build file", async () => {
        const errorFile = errorFileWithContents();
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor(null, paths);

        await monitor.reset();

        expect(errorFile.delete).toHaveBeenCalled();
      });
    });

    describe("when there are only deprecation warnings", () => {
      it("deletes the build file", async () => {
        const errorFile = errorFileWithContents(["DEPRECATION: A warning"]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor(null, paths);

        await monitor.reset();

        expect(errorFile.delete).toHaveBeenCalled();
      });
    });

    describe("when there is not a build error", () => {
      it("does nothing", async () => {
        const errorFile = missingErrorFile();
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor(null, paths);

        await monitor.reset();

        expect(errorFile.delete).not.toHaveBeenCalled();
      });
    });
  });

  describe("#check!", () => {
    describe("when the error file has content", () => {
      it("raises a BuildError", async () => {
        const paths = buildPaths(errorFileWithContents(["first-line"]));
        const monitor = new BuildMonitor("app-name", paths);

        await expect(monitor.checkBang()).rejects.toThrow(
          new BuildError(`"app-name" has failed to build: first-line`),
        );
      });
    });

    describe("when the error file describes the file that failed to build", () => {
      it("raises a BuildError reporting every line of the failure", async () => {
        const errorFile = errorFileWithContents([
          "Build failed.",
          "File: app/templates/application.hbs",
          "Parse error on line 4:",
          "    at AStackTrace",
        ]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor("app-name", paths);

        await expect(monitor.checkBang()).rejects.toThrow(
          new BuildError(
            `"app-name" has failed to build: Build failed.\nFile: app/templates/application.hbs\nParse error on line 4:`,
          ),
        );
      });

      it("sets the backtrace to the lines of the failure", async () => {
        const errorFile = errorFileWithContents([
          "File: app/templates/application.hbs",
          "Parse error on line 4:",
        ]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor("app-name", paths);

        const check = monitor.checkBang();
        await expect(check).rejects.toThrow(BuildError);
        expect(excBacktrace((await check.catch((error: unknown) => error)) as Error)).toEqual([
          "File: app/templates/application.hbs",
          "Parse error on line 4:",
        ]);
      });
    });

    describe("when the error file's lines end in newlines", () => {
      it("raises a BuildError without the trailing newlines", async () => {
        const errorFile = errorFileWithContents([
          "File: app/templates/application.hbs\n",
          "Parse error on line 4:\n",
        ]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor("app-name", paths);

        await expect(monitor.checkBang()).rejects.toThrow(
          new BuildError(
            `"app-name" has failed to build: File: app/templates/application.hbs\nParse error on line 4:`,
          ),
        );
      });
    });

    describe("when the error file only contains deprecation warnings", () => {
      it("does not raise a BuildError", async () => {
        const errorFile = errorFileWithContents([
          BLANK_LINE,
          "DEPRECATION: A warning",
          "    at AStackTrace",
        ]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor(null, paths);

        expect(await monitor.checkBang()).toBe(true);
      });
    });

    describe("when the error file contains a ASCII colored deprecation", () => {
      it("does not raise a BuildError", async () => {
        const errorFile = errorFileWithContents([
          BLANK_LINE,
          "\x1b[33mDEPRECATION: A warning",
          "    at AStackTrace\x1b[39m",
        ]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor(null, paths);

        expect(await monitor.checkBang()).toBe(true);
      });
    });

    describe("when the error file contains an ASCII colored Building notice", () => {
      it("does not raise a BuildError", async () => {
        const errorFile = errorFileWithContents(["- \x1b[32mBuilding\x1b[39m"]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor(null, paths);

        expect(await monitor.checkBang()).toBe(true);
      });
    });

    describe("when the error file contains both errors & deprecation warnings", () => {
      it("raises a BuildError", async () => {
        const errorFile = errorFileWithContents([
          BLANK_LINE,
          "DEPRECATION: A warning",
          "    at AStackTrace",
          BLANK_LINE,
          "SyntaxError: things went wrong",
        ]);
        const paths = buildPaths(errorFile);
        const monitor = new BuildMonitor("app-name", paths);

        await expect(monitor.checkBang()).rejects.toThrow(
          new BuildError(`"app-name" has failed to build: SyntaxError: things went wrong`),
        );
      });
    });

    describe("when the error file exists but is empty", () => {
      it("does not raise a BuildError", async () => {
        const paths = buildPaths(blankErrorFile());
        const monitor = new BuildMonitor(null, paths);

        expect(await monitor.checkBang()).toBe(true);
      });
    });

    describe("when the error file is missing", () => {
      it("does not raise a BuildError", async () => {
        const paths = buildPaths(missingErrorFile());
        const monitor = new BuildMonitor(null, paths);

        expect(await monitor.checkBang()).toBe(true);
      });
    });
  });

  function buildPaths(errorFile: ErrorFile): PathSet {
    return { buildErrorFile: () => errorFile } as unknown as PathSet;
  }

  function errorFileWithContents(contents = ["foo"]): ErrorFile {
    return buildErrorFile({
      isExist: () => true,
      isSize: () => 1,
      readlines: async () => contents,
    });
  }

  function blankErrorFile(): ErrorFile {
    return buildErrorFile({ isExist: () => true, isSize: () => null });
  }

  function missingErrorFile(): ErrorFile {
    return buildErrorFile({ isExist: () => false });
  }

  function buildErrorFile(options: Omit<ErrorFile, "delete">): ErrorFile {
    return { ...options, delete: vi.fn() };
  }
});
