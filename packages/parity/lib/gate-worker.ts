/**
 * The process that runs the `inProcess` gates of one `parity comparison` stack, in turn.
 * Loading the modules is most of what such a gate costs, so they share one load. The
 * parent sends each gate's module and arguments, and gets back its exit code and output.
 */
import { fork } from "child_process";
import { fileURLToPath, pathToFileURL } from "url";
import { format } from "util";

interface Request {
  id: number;
  module: string;
  argv: string[];
}

export interface Answer {
  code: number;
  output: string;
}

type Reply = Answer & Pick<Request, "id">;

/** The parent's end. The process starts with the first gate, in `cwd` and the environment of that moment. */
export function gateWorker(cwd: string): {
  run(module: string, argv: string[]): Promise<Answer>;
  close(): void;
} {
  const waiting = new Map<number, (answer: Answer) => void>();
  let ended: string | undefined;
  let next = 0;
  const start = () => {
    const child = fork(fileURLToPath(import.meta.url), [], {
      cwd,
      execArgv: ["--import", import.meta.resolve("tsx")],
    });
    const fail = (why: string): void => {
      ended = why;
      for (const answer of waiting.values()) answer({ code: 1, output: `${why}\n` });
      waiting.clear();
    };
    child.on("message", ({ id, ...answer }: Reply) => {
      waiting.get(id)?.(answer);
      waiting.delete(id);
    });
    child.on("error", (error) => fail(`the gate process failed: ${error.message}`));
    child.on("exit", (code, signal) => fail(`the gate process ended with ${signal ?? code}`));
    return child;
  };
  let child: ReturnType<typeof start> | undefined;
  return {
    run: (module, argv) =>
      new Promise((resolve) => {
        child ??= start();
        if (ended !== undefined) return resolve({ code: 1, output: `${ended}\n` });
        waiting.set(next, resolve);
        child.send({ id: next++, module, argv } satisfies Request);
      }),
    close: () => void (child?.connected && child.disconnect()),
  };
}

async function answer({ id, module, argv }: Request): Promise<Reply> {
  const lines: string[] = [];
  for (const method of ["log", "info", "warn", "error"] as const)
    console[method] = (...args: unknown[]) => void lines.push(`${format(...args)}\n`);
  let code = 1;
  try {
    const gate = (await import(pathToFileURL(module).href)) as {
      main(argv: string[]): Promise<number>;
    };
    code = await gate.main(argv);
  } catch (error) {
    console.error(error);
  }
  return { id, code, output: lines.join("") };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let last = Promise.resolve();
  process.on("message", (request: Request) => {
    last = last.then(async () => void process.send!(await answer(request)));
  });
}
