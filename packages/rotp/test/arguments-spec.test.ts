import { describe, expect, it } from "vitest";
import { Arguments } from "../lib/arguments.js";

describe("ROTP::Arguments", () => {
  const filename = "rotp";
  const build = (argv: string | string[]) => new Arguments(filename, argv);

  describe("without options", () => {
    const argv = "";

    describe("#help", () => {
      it("shows the help text", () => {
        expect(build(argv).toString()).toContain("Usage: ");
      });
    });

    describe("#options", () => {
      it("has the default options", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("time");
        expect(options.secret).toBeNull();
        expect(options.counter).toBe(0);
      });
    });
  });

  describe("unknown arguments", () => {
    const argv = ["--does-not-exist", "-xyz"];

    describe("#options", () => {
      it("is in help mode", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("help");
      });

      it("knows about the problem", async () => {
        const options = await build(argv).options();
        expect(options.warnings).toContain("invalid option: --does-not-exist");
      });
    });
  });

  describe("no arguments", () => {
    const argv: string[] = [];

    describe("#options", () => {
      it("is in help mode", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("help");
      });
    });
  });

  describe("asking for help", () => {
    const argv = ["--help"];

    describe("#options", () => {
      it("is in help mode", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("help");
      });
    });
  });

  describe("generating a counter based secret", () => {
    const argv = ["--hmac", "--secret", "s3same"];

    describe("#options", () => {
      it("is in hmac mode", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("hmac");
      });

      it("knows the secret", async () => {
        const options = await build(argv).options();
        expect(options.secret).toBe("s3same");
      });
    });
  });

  describe("generating a counter based secret", () => {
    const argv = ["--time", "--secret", "s3same"];

    describe("#options", () => {
      it("is in hmac mode", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("time");
      });

      it("knows the secret", async () => {
        const options = await build(argv).options();
        expect(options.secret).toBe("s3same");
      });
    });
  });

  describe("generating a time based secret", () => {
    const argv = ["--secret", "s3same"];

    describe("#options", () => {
      it("is in time mode", async () => {
        const options = await build(argv).options();
        expect(options.mode).toBe("time");
      });

      it("knows the secret", async () => {
        const options = await build(argv).options();
        expect(options.secret).toBe("s3same");
      });
    });
  });
});
