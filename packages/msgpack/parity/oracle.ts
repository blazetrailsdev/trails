import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import type { Result } from "./surfaces.js";
import type { Case } from "./value-spec.js";

interface Pending {
  resolve(result: Result): void;
  reject(error: Error): void;
}

export class Oracle {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #pending: Pending[] = [];
  #stderr = "";
  #failure: Error | null = null;
  #closing = false;

  constructor(command: string = process.env.RUBY ?? "ruby", args: string[] = []) {
    const script = fileURLToPath(new URL("./oracle.rb", import.meta.url));
    this.#child = spawn(command, args.length > 0 ? args : [script], {
      env: { ...process.env, TZ: "UTC" },
    });
    this.#child.stderr.setEncoding("utf8").on("data", (chunk: string) => (this.#stderr += chunk));
    this.#child.stdin.on("error", () => {});
    this.#child.on("error", (error) => this.#fail(error.message));
    this.#child.on("close", (code, signal) => {
      if (!this.#closing || this.#pending.length > 0) {
        this.#fail(`the oracle exited with ${signal ?? code}`);
      }
    });
    createInterface({ input: this.#child.stdout, crlfDelay: Infinity }).on("line", (line) =>
      this.#pending.shift()?.resolve(JSON.parse(line) as Result),
    );
  }

  run(kase: Case): Promise<Result> {
    if (this.#failure) return Promise.reject(this.#failure);
    return new Promise((resolve, reject) => {
      this.#pending.push({ resolve, reject });
      this.#child.stdin.write(`${JSON.stringify({ surface: kase.surface, spec: kase.spec })}\n`);
    });
  }

  close(): void {
    this.#closing = true;
    this.#child.stdin.end();
  }

  #fail(reason: string): void {
    this.#failure ??= new Error(`${reason}\n${this.#stderr}`.trim());
    for (const { reject } of this.#pending.splice(0)) reject(this.#failure);
  }
}
