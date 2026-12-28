import { rbFArray } from "@blazetrails/ruby-compat/array";
import { Open3 } from "@blazetrails/ruby-compat/open3";
import type { Process } from "@blazetrails/ruby-compat/process";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { BuildError } from "./errors.js";

type Status = InstanceType<typeof Process.Status>;

export interface OutputStream {
  puts(line: string): unknown;
}

export class Runner {
  /** @internal */
  protected readonly env: Record<string, string | undefined>;
  /** @internal */
  protected readonly errorStreams: OutputStream[];
  /** @internal */
  protected readonly options: Record<string, unknown>;
  /** @internal */
  protected readonly outputStreams: OutputStream[];
  /** @internal */
  protected readonly threads: Thread<Promise<void>>[];

  constructor({
    out,
    err,
    env = {},
    options = {},
  }: {
    out: OutputStream | OutputStream[];
    err: OutputStream | OutputStream[];
    env?: Record<string, string | undefined>;
    options?: Record<string, unknown>;
  }) {
    this.env = env;
    this.outputStreams = rbFArray(out) as OutputStream[];
    this.errorStreams = rbFArray(err) as OutputStream[];
    this.options = options;
    this.threads = [];
  }

  async run(command: string): Promise<Status> {
    return Open3.popen3(this.env, command, this.options, async (stdin, stdout, stderr, process) => {
      stdin.close();

      this.threads.push(this.redirectStreamInThread(stdout, { writeTo: this.outputStreams }));
      this.threads.push(this.redirectStreamInThread(stderr, { writeTo: this.errorStreams }));

      for (const thread of this.threads) await thread.join();
      return process.value();
    });
  }

  async runBang(command: string): Promise<Status> {
    const status = await this.run(command);
    if (!status.isSuccess()) {
      throw new BuildError(`\`${command}\` failed with status ${status.exitstatus()}`);
    }
    return status;
  }

  /** @internal */
  private redirectStreamInThread(
    stream: { getsAsync(): Promise<string | null> },
    { writeTo }: { writeTo: OutputStream[] },
  ): Thread<Promise<void>> {
    return new Thread(async () => {
      Thread.current().abortOnException = true;

      let line: string | null;
      while ((line = await stream.getsAsync()) != null) {
        for (const redirectionStream of writeTo) redirectionStream.puts(line);
      }
    });
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Runner, null, "EmberCli::Runner"]]);
