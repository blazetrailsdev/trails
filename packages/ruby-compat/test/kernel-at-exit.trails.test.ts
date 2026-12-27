import { spawn } from "node:child_process";
import { once } from "node:events";
import { describe, expect, it } from "vitest";

const lib = (file: string) => JSON.stringify(new URL(`../lib/${file}`, import.meta.url).pathname);

async function killed(signal: NodeJS.Signals, body: string): Promise<[string, unknown]> {
  const script = `
    import { atExit, exit, trap } from ${lib("process-adapter.ts")};
    import { ObjectSpace } from ${lib("object-space.ts")};
    const obj = (globalThis.obj = {});
    ${body}
    setInterval(() => {}, 1000);
    console.log("up");
  `;
  const child = spawn(process.execPath, [
    "--import",
    "tsx",
    "--no-warnings",
    "--input-type=module",
    "-e",
    script,
  ]);
  let out = "";
  child.stdout.on("data", (chunk: Buffer) => {
    out += chunk.toString();
    if (out === "up\n") child.kill(signal);
  });
  const [code, signalCode] = (await once(child, "close")) as [number | null, string | null];
  return [out.replace("up\n", ""), signalCode ?? code];
}

describe("Kernel#at_exit", () => {
  it.each(["SIGHUP", "SIGINT", "SIGTERM"] as const)(
    "runs before the process dies of an untrapped %s",
    async (signal) => {
      expect(await killed(signal, `atExit(() => console.log("end"));`)).toEqual(["end\n", signal]);
    },
  );

  it("runs once when a trap exits", async () => {
    const body = `atExit(() => console.log("end")); trap("TERM", () => exit());`;

    expect(await killed("SIGTERM", body)).toEqual(["end\n", 0]);
  });

  it("runs before the finalizers", async () => {
    const body = `
      ObjectSpace.defineFinalizer(obj, () => console.log("finalizer"));
      atExit(() => console.log("end"));
    `;

    expect(await killed("SIGTERM", body)).toEqual(["end\nfinalizer\n", "SIGTERM"]);
  });
});
