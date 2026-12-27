import { describe, expect, it } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { createHash } from "crypto";
import { rubyApiInputs, sourceDigest } from "../../lib/api-compare/build-freshness.js";
import {
  NO_REGEN_FLAG,
  REGEN_SKIP_ENV,
  artifactIsStale,
  regenEnv,
  regenerateArtifact,
  shouldRegenerate,
  staleArtifactMessage,
  unreadableArtifactMessage,
} from "../../lib/api-compare/gate-regen.js";

describe("shouldRegenerate", () => {
  it("regenerates on a plain local gating run", () => {
    expect(shouldRegenerate([], {})).toBe(true);
  });

  it("opts out under CI, which runs compare.ts as its own step", () => {
    expect(shouldRegenerate([], { CI: "true" })).toBe(false);
  });

  it("opts out on the explicit flag or env escape hatch", () => {
    expect(shouldRegenerate([NO_REGEN_FLAG], {})).toBe(false);
    expect(shouldRegenerate([], { [REGEN_SKIP_ENV]: "1" })).toBe(false);
  });

  it("leaves the read-only views alone", () => {
    expect(shouldRegenerate(["--report"], {})).toBe(false);
    expect(shouldRegenerate(["--unreviewed"], {})).toBe(false);
  });

  it("regenerates for a bare --write, so a reseed never baselines a stale artifact", () => {
    expect(shouldRegenerate(["--write"], {})).toBe(true);
  });

  it("skips the --write regeneration only when the reseed script already forced one", () => {
    expect(shouldRegenerate(["--write"], { API_COMPARE_FORCE: "1" })).toBe(false);
  });
});

describe("regenerateArtifact", () => {
  it("rejects with the failing command when the regeneration exits non-zero", async () => {
    await expect(regenerateArtifact({ PATH: "" })).rejects.toThrow(/pnpm parity:api|spawn/);
  });

  it("names the calls scope in the failure when the caller passes it", async () => {
    await expect(regenerateArtifact({ PATH: "" }, ["--calls"])).rejects.toThrow(
      /pnpm parity:api --calls|spawn/,
    );
  });
});

describe("regenEnv", () => {
  it("forces the regeneration, so the artifact the gate reads is never a partial one", () => {
    expect(regenEnv({ PATH: "/usr/bin" })).toEqual({ PATH: "/usr/bin", API_COMPARE_FORCE: "1" });
  });

  it("keeps the caller's env otherwise, and does not mutate it", () => {
    const env = { CI: "true" };
    expect(regenEnv(env).CI).toBe("true");
    expect(env).toEqual({ CI: "true" });
  });
});

describe("artifactIsStale", () => {
  it("is false for an artifact written after the sources it describes", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    const artifact = path.join(dir, "call-mismatches.json");
    await fs.writeFile(artifact, "{}");
    expect(await artifactIsStale(artifact)).toBe(false);
  });

  it("is true once the artifact predates a compared source", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    const artifact = path.join(dir, "call-mismatches.json");
    await fs.writeFile(artifact, "{}");
    // Backdate the artifact rather than touching a real source file: the roots
    // are the live repo, and moving one file's mtime would race sibling tests.
    const longAgo = new Date(Date.now() - 86_400_000);
    await fs.utimes(artifact, longAgo, longAgo);
    expect(await artifactIsStale(artifact)).toBe(true);
  });

  it("is false when the artifact does not exist — the caller has a better error", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    expect(await artifactIsStale(path.join(dir, "absent.json"))).toBe(false);
  });
});

describe("artifactIsStale beside the ts-api.json it was derived from", () => {
  const derived = async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    const srcDir = path.join(dir, "letter-opener/lib");
    await fs.mkdir(path.join(srcDir, "templates"), { recursive: true });
    await fs.writeFile(path.join(srcDir, "message.ts"), "export class Message {}\n");
    const roots = [{ dir: "letter-opener", srcDir, distDir: dir, configPath: dir }];
    const manifest = path.join(dir, "ts-api.json");
    await fs.writeFile(`${manifest}.sources`, await sourceDigest(roots));
    await fs.writeFile(manifest, "{}");
    const artifact = path.join(dir, "call-mismatches.json");
    await fs.writeFile(artifact, "{}");
    const longAgo = new Date(Date.now() - 86_400_000);
    for (const file of [manifest, artifact]) await fs.utimes(file, longAgo, longAgo);
    return { srcDir, manifest, artifact, stale: () => artifactIsStale(artifact, roots) };
  };

  it("is false after a file that is no compared source is written into a source directory", async () => {
    const { srcDir, stale } = await derived();
    await fs.writeFile(path.join(srcDir, "templates/default.html.tse.js"), "export {};\n");
    await fs.writeFile(path.join(srcDir, "notes.md"), "notes\n");
    expect(await stale()).toBe(false);
  });

  for (const [change, apply] of Object.entries({
    edited: (dir: string) => fs.writeFile(path.join(dir, "message.ts"), "export class Mail {}\n"),
    added: (dir: string) => fs.writeFile(path.join(dir, "added.ts"), "export {};\n"),
    renamed: (dir: string) => fs.rename(path.join(dir, "message.ts"), path.join(dir, "mail.ts")),
    deleted: (dir: string) => fs.rm(path.join(dir, "message.ts")),
  }))
    it(`is true once a compared source is ${change}`, async () => {
      const { srcDir, stale } = await derived();
      expect(await stale()).toBe(false);
      await apply(srcDir);
      expect(await stale()).toBe(true);
    });

  it("is true for an artifact derived from an earlier ts-api.json than the one beside it", async () => {
    const { manifest, stale } = await derived();
    const now = new Date();
    await fs.utimes(manifest, now, now);
    expect(await stale()).toBe(true);
  });
});

describe("unreadableArtifactMessage", () => {
  const COMMAND = "pnpm parity:api --calls";
  const refusal = (artifact: string, env = {}) =>
    unreadableArtifactMessage("arm-throw gate", artifact, env, COMMAND);

  it("refuses a stale artifact and names the command that rewrites it", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    const artifact = path.join(dir, "call-skeletons.json");
    await fs.writeFile(artifact, "{}");
    expect(await refusal(artifact)).toBeNull();
    const longAgo = new Date(Date.now() - 86_400_000);
    await fs.utimes(artifact, longAgo, longAgo);
    const message = await refusal(artifact);
    expect(message).toContain("arm-throw gate: REFUSING to gate");
    expect(message).toContain("predates the sources it describes");
    expect(message).toContain(COMMAND);
    expect(await refusal(artifact, { API_COMPARE_ALLOW_STALE_BUILD: "1" })).toBeNull();
  });

  it("refuses an artifact whose Ruby manifest is of other inputs, or newer than it", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    const artifact = path.join(dir, "call-skeletons.json");
    const rails = path.join(dir, "rails-api.json");
    const hash = createHash("sha256");
    for (const input of rubyApiInputs()) hash.update(await fs.readFile(input));
    const header = (inputsHash: string) => fs.writeFile(rails, JSON.stringify({ inputsHash }));
    await header(hash.digest("hex").slice(0, 16));
    await fs.writeFile(artifact, "{}");
    expect(await refusal(artifact)).toBeNull();

    const later = new Date(Date.now() + 60_000);
    await fs.utimes(rails, later, later);
    expect(await refusal(artifact)).toContain("REFUSING to gate");

    const extracted = path.join(dir, "ts-api.json");
    await fs.writeFile(extracted, "{}");
    expect(await refusal(extracted)).toBeNull();

    await header("0000000000000000");
    expect(await refusal(rails)).toContain("REFUSING to gate");
    await fs.writeFile(artifact, "{}");
    expect(await refusal(artifact)).toContain("REFUSING to gate");
  });

  it("refuses a missing artifact, whatever the env", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "gate-regen-"));
    expect(
      await refusal(path.join(dir, "absent.json"), { API_COMPARE_ALLOW_STALE_BUILD: "1" }),
    ).toContain("absent.json is missing");
  });

  it("guards every mark gate that reads an artifact it does not regenerate", async () => {
    const lib = path.join(import.meta.dirname, "../../lib/api-compare");
    for (const gate of [
      "lint-arm-throws.ts",
      "lint-param-names.ts",
      "lint-block-params.ts",
      "lint-arity.ts",
      "lint-predicate-kinds.ts",
      "lint-ambiguous-parents.ts",
      "lint-unexported.ts",
      "lint-dead-ports.ts",
      "lint-visibility.ts",
      "lint-raise-messages.ts",
    ])
      expect(await fs.readFile(path.join(lib, gate), "utf8"), gate).toMatch(
        /await unreadableArtifactMessage\(/,
      );
  });
});

describe("staleArtifactMessage", () => {
  it("names the gate, refuses in the first line, and gives the forced regeneration", () => {
    const message = staleArtifactMessage("call-mismatches ratchet", "/x/output/call.json");
    expect(message).toContain("call-mismatches ratchet: REFUSING to gate");
    expect(message).toContain("API_COMPARE_FORCE=1 pnpm parity:api --calls");
    expect(message).toContain(NO_REGEN_FLAG);
  });
});
