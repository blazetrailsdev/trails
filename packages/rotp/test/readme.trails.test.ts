import { Time } from "@blazetrails/date";
import { File } from "@blazetrails/ruby-compat/file";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CLI } from "../lib/cli.js";
import { ROTP } from "../lib/rotp.js";
import { freeze } from "./spec-helper.js";

const README = File.read(File.expandPath("../README.md", import.meta.dirname));

const blocks = (lang: string): string[] =>
  [...README.matchAll(new RegExp(`^\`\`\`${lang}\\n([\\s\\S]*?)^\`\`\`$`, "gm"))].map(([, b]) => b);

const AsyncFunction = (async () => {}).constructor as new (
  ...args: string[]
) => (...args: unknown[]) => Promise<unknown>;

let results = 0;

function check(actual: unknown, expected: unknown): void {
  results++;
  expect(actual).toEqual(expected);
}

async function run(block: string, locals: Record<string, unknown>): Promise<unknown> {
  const body = block
    .replace(/^import \{ ROTP \} from "@blazetrails\/rotp";$/m, "")
    .replace(/^(\w.*);\s*\/\/ (null|\d+\b|"[^"]*")/gm, "check($1, $2); //");
  return await new AsyncFunction("ROTP", "check", ...Object.keys(locals), body)(
    ROTP,
    check,
    ...Object.values(locals),
  );
}

describe("the README", () => {
  const now = 1_474_590_600;
  const code = "250939";

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows code that runs and returns what its comments say", async () => {
    freeze(Time.at(now));
    const hotp = new ROTP.HOTP("base32secretkey3232");
    const totp = new ROTP.TOTP("base32secret3232", { issuer: "My Service" });
    const [compareWithNull, timeBased, once, drift, counterBased, secrets, ...rest] = blocks("ts");
    expect(rest).toEqual([]);

    const signIn = vi.fn();
    await run(compareWithNull, { hotp, code: hotp.at(0), signIn });
    expect(signIn).toHaveBeenCalledOnce();

    await run(timeBased, {});

    const user = {
      last_otp_at: null,
      updateBang: async (attributes: object) => Object.assign(user, attributes),
    };
    const reject = vi.fn();
    await run(once, { totp, code, user, reject });
    expect(user.last_otp_at).toBe(now);
    expect(reject).not.toHaveBeenCalled();
    await run(once, { totp, code, user, reject });
    expect(reject).toHaveBeenCalledOnce();

    await run(drift, { totp, code });
    await run(counterBased, {});
    await run(secrets, { totp });
    expect(results).toBe(8);
  });

  it("shows commands that run", async () => {
    const [commands] = blocks("bash");
    const output = (args: string) => new CLI("rotp", args.trim().split(/ +/)).output();
    const shown = [...commands.matchAll(/^rotp ([^#\n]*)(?:#.*?(\d+)?)?$/gm)];
    expect(shown).toHaveLength(3);
    for (const [, args, expected] of shown) {
      expect(await output(args)).toMatch(
        args.trim() === "--help" ? /Usage:/ : (expected ?? /^\d{6}$/),
      );
    }
  });
});
