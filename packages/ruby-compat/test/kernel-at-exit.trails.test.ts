import { spawn } from "node:child_process";
import { once } from "node:events";
import { describe, expect, it } from "vitest";

const lib = (file: string) => JSON.stringify(new URL(`../lib/${file}`, import.meta.url).pathname);

async function killed(signal: NodeJS.Signals, body: string): Promise<[string, unknown]> {
  const script = `
    import { atExit, exit, exitBang, trap } from ${lib("process-adapter.ts")};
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
  it.each(["SIGHUP", "SIGINT", "SIGQUIT", "SIGTERM", "SIGALRM", "SIGUSR2"] as const)(
    "runs before the process dies of an untrapped %s",
    async (signal) => {
      expect(await killed(signal, `atExit(() => console.log("end"));`)).toEqual(["end\n", signal]);
    },
  );

  it.each([
    ["before", (hook: string, trap: string) => `${trap} ${hook}`],
    ["after", (hook: string, trap: string) => `${hook} ${trap}`],
  ])("does not run when SYSTEM_DEFAULT is trapped %s it is registered", async (_, body) => {
    const script = body(
      `ObjectSpace.defineFinalizer(obj, () => console.log("finalizer"));
       atExit(() => console.log("end"));`,
      `trap("TERM", "SYSTEM_DEFAULT");`,
    );

    expect(await killed("SIGTERM", script)).toEqual(["", "SIGTERM"]);
  });

  it("runs when DEFAULT is trapped after SYSTEM_DEFAULT", async () => {
    const body = `
      atExit(() => console.log("end"));
      trap("TERM", "SYSTEM_DEFAULT");
      trap("TERM", "DEFAULT");
    `;

    expect((await killed("SIGTERM", body))[0]).toBe("end\n");
  });

  it("runs once when a trap exits", async () => {
    const body = `atExit(() => console.log("end")); trap("TERM", () => exit());`;

    expect(await killed("SIGTERM", body)).toEqual(["end\n", 0]);
  });

  it("does not run when a trap exits with exit!", async () => {
    const body = `atExit(() => console.log("end")); trap("TERM", () => exitBang(4));`;

    expect(await killed("SIGTERM", body)).toEqual(["", 4]);
  });

  it("leaves the signal to a once listener registered earlier", async () => {
    const body = `
      process.once("SIGTERM", () => setTimeout(() => (console.log("graceful"), process.exit(3)), 50));
      atExit(() => console.log("end"));
    `;

    expect(await killed("SIGTERM", body)).toEqual(["graceful\nend\n", 3]);
  });

  it("runs for an untrapped signal after one that was trapped", async () => {
    const body = `
      atExit(() => console.log("end"));
      process.once("SIGTERM", () => {
        console.log("trapped");
        setTimeout(() => process.kill(process.pid, "SIGTERM"), 50);
      });
    `;

    expect(await killed("SIGTERM", body)).toEqual(["trapped\nend\n", "SIGTERM"]);
  });

  it.each([
    ["earlier", (hook: string, once: string) => `${once} ${hook}`],
    ["later", (hook: string, once: string) => `${hook} ${once}`],
  ])("runs when a once listener registered %s sends the signal again", async (_, body) => {
    const script = body(
      `atExit(() => console.log("end"));`,
      `process.once("SIGTERM", () => process.kill(process.pid, "SIGTERM"));`,
    );

    expect(await killed("SIGTERM", script)).toEqual(["end\n", "SIGTERM"]);
  });

  it("does not keep the process alive beside a listener that counts the others", async () => {
    const body = `
      const counting = () => {
        if (process.listeners("SIGTERM").length > 1) return;
        process.off("SIGTERM", counting);
        process.kill(process.pid, "SIGTERM");
      };
      process.on("SIGTERM", counting);
      atExit(() => console.log("end"));
    `;

    expect((await killed("SIGTERM", body))[1]).toBe("SIGTERM");
  });

  it("runs before the finalizers", async () => {
    const body = `
      ObjectSpace.defineFinalizer(obj, () => console.log("finalizer"));
      atExit(() => console.log("end"));
    `;

    expect(await killed("SIGTERM", body)).toEqual(["end\nfinalizer\n", "SIGTERM"]);
  });
});
