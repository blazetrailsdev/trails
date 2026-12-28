import { describe, expect, it } from "vitest";
import { BuildError } from "@blazetrails/ember-cli-trails/errors";
import { Runner } from "@blazetrails/ember-cli-trails/runner";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { raised } from "./support/raised.js";
import type {} from "@blazetrails/vitest-matchers";

describe("EmberCli::Runner", () => {
  describe("#run!", () => {
    describe("when the command fails", () => {
      it("writes output to `out` streams", async () => {
        const stdout = new StringIO();
        const logfile = new StringIO();
        const runner = new Runner({
          err: [],
          out: [stdout, logfile],
        });

        await expect(runner.runBang(commandWithError({ out: "out" }))).rejects.toThrow(
          raised(BuildError, /failed with status 1/),
        );

        expect(splitOutputFromStream(stdout)).toEqual(["out", "out"]);
        expect(splitOutputFromStream(logfile)).toEqual(["out", "out"]);
      });

      it("writes errors to `err` streams", async () => {
        const stderr = new StringIO();
        const logfile = new StringIO();
        const runner = new Runner({
          err: [stderr, logfile],
          out: [],
        });

        await expect(runner.runBang(commandWithError({ err: "err" }))).rejects.toThrow(
          raised(BuildError, /failed with status 1/),
        );

        expect(splitOutputFromStream(stderr)).toEqual(["err", "err"]);
        expect(splitOutputFromStream(logfile)).toEqual(["err", "err"]);
      });
    });

    it("executes the command", async () => {
      const out = new StringIO();
      const err = new StringIO();
      const runner = new Runner({ err: [err], out: [out] });

      const status = await runner.runBang(command("out"));

      for (const stream of [err, out]) stream.rewind();

      expect(status.isSuccess()).toBeTruthy();
      expect(splitOutputFromStream(err)).toBeEmpty();
      expect(splitOutputFromStream(out)).toEqual(["out"]);
    });

    function splitOutputFromStream(stream: StringIO): string[] {
      stream.rewind();

      return String(stream.read())
        .split(/\s+/)
        .filter((word) => word !== "");
    }

    function command(output: string): string {
      return `echo '${output}'`;
    }

    function commandWithError({ out = "", err = "" }: { out?: string; err?: string }): string {
      return [
        `echo '${out}'`,
        `echo '${err}' >&2`,
        `echo '${out}'`,
        `echo '${err}' >&2`,
        "exit 1",
      ].join("; ");
    }
  });
});
