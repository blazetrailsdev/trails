import { pack, unpack1 } from "@blazetrails/ruby-compat/array";
import {
  excBacktrace,
  excSetBacktrace,
  rbFCaller,
} from "@blazetrails/ruby-compat/backtrace-location";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { File } from "@blazetrails/ruby-compat/file";
import { rbPipe } from "@blazetrails/ruby-compat/fork-pipe";
import { include, rbCallSuper, rbObjDup } from "@blazetrails/ruby-compat/include";
import { IO } from "@blazetrails/ruby-compat/io";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { rbObjMethod } from "@blazetrails/ruby-compat/method";
import { rbInspect, rbObjRespondTo, rbModName } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { env, exitBang } from "@blazetrails/ruby-compat/process-adapter";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import { Assertion, Skip, UnexpectedError, type Test } from "./assertions.js";

type Status = InstanceType<typeof Process.Status>;
type SerializedFailure = [kind: string, message: string, backtrace: string[]];

export class SubprocessCrashed extends StandardError {}

export function isForkingEnv(): boolean {
  return env["NO_FORK"] == null && rbObjRespondTo(Process, "fork");
}

/** @missingRailsCall parallelize_me! — PERMANENT */
async function run(this: Test & typeof Forking): Promise<Test> {
  const [status, serialized] = await this.runInIsolation(() => rbCallSuper(this, run));

  if (status?.isSuccess() !== true) {
    const error = new SubprocessCrashed(
      `Subprocess exited with an error: ${rbInspect(status)}\noutput: ${rbInspect(serialized)}`,
    );
    excSetBacktrace(error, rbFCaller());
    this.failures.push(new UnexpectedError(error));
    return rbObjDup(this);
  }

  return load(this, serialized);
}

function dump(test: Test): string | Uint8Array {
  const failures: SerializedFailure[] = test.failures.map((e) => {
    const error = e instanceof UnexpectedError ? e.error : e;
    return [
      e instanceof UnexpectedError ? "error" : e instanceof Skip ? "skip" : "assertion",
      error.message,
      excBacktrace(error) ?? [],
    ];
  });
  return Marshal.dump([test.assertions, failures]);
}

function load(test: Test, serialized: unknown): Test {
  const [assertions, failures] = Marshal.load(serialized) as [number, SerializedFailure[]];
  const result = rbObjDup(test);
  result.assertions = assertions;
  result.failures = failures.map(([kind, message, backtrace]) => {
    if (kind === "error") {
      const ex = new Exception(message);
      excSetBacktrace(ex, backtrace);
      return new UnexpectedError(ex);
    }
    const failure = kind === "skip" ? new Skip(message) : new Assertion(message);
    excSetBacktrace(failure, backtrace);
    return failure;
  });
  return result;
}

export const Forking = {
  /**
   * @missingRailsCall error? — PERMANENT
   * @missingRailsCall from — PERMANENT
   * @missingRailsCall dup — PERMANENT
   */
  async runInIsolation(this: Test, blk: () => unknown): Promise<[Status | null, unknown]> {
    const [read, write] = rbPipe();
    try {
      read.binmode();
      write.binmode();

      const pid = await Process.fork(async () => {
        read.close();
        await blk();
        const result = dump(this);

        write.puts(pack([result], "m"));
        exitBang(0);
      });

      write.close();
      const result = await read.readAsync();
      await Process.wait(pid);
      return [Process.lastStatus, unpack1(result, "m")];
    } finally {
      read.close();
      write.close();
    }
  },
};

export const Subprocess = {
  /**
   * @missingRailsCall from — PERMANENT
   * @missingRailsCall dup — PERMANENT
   */
  async runInIsolation(this: Test, blk: () => unknown): Promise<[Status | null, unknown]> {
    if (env["ISOLATION_TEST"] != null) {
      await blk();
      const testResult = dump(this);
      await File.writeAsync(env["ISOLATION_OUTPUT"]!, pack([testResult], "m"));
      return [new Process.Status({ pid: 0, status: 0, signal: null }), testResult];
    } else {
      const tmpfile = Tempfile.new("isolation");
      try {
        const klass = this.constructor as { name: string; desc?: string };
        const className = Object.hasOwn(klass, "desc") ? klass.name : rbModName(klass)!;
        const childEnv = {
          ISOLATION_TEST: className,
          ISOLATION_OUTPUT: tmpfile.path(),
        };

        const description = this.name.slice("test_".length).split("_");
        const testName = [className, ...description]
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join("[\\s_]+");
        const testOpts = `-t=^${testName}$`;

        const [file] = rbObjMethod(this, this.name).sourceLocation()!;

        await IO.popen([childEnv, "vitest", "run", file, testOpts], (child) => child.readAsync());
        const status = Process.lastStatus;

        return [status, unpack1(await File.readAsync(tmpfile.path()!), "m")];
      } finally {
        tmpfile.close();
      }
    }
  },
};

export const Isolation = { SubprocessCrashed, Forking, Subprocess, run };
Object.defineProperty(Isolation, "isForkingEnv", { value: isForkingEnv });

include(Isolation, isForkingEnv() ? Forking : Subprocess);
