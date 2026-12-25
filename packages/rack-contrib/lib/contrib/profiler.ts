import { Rack, Request, type RackApp, type RackEnv, type RackResponse } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { GC } from "@blazetrails/ruby-compat/gc";
import { Hash, hashDelete } from "@blazetrails/ruby-compat/hash";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbModName, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { RubyProf } from "../ruby-prof.js";

type Printer = new (result: InstanceType<typeof RubyProf.Profile>) => {
  print(output: StringIO, options: { minPercent: number }): unknown;
};

type GCStats = { enableStats(): unknown; disableStats(): unknown };

export interface ProfilerOptions {
  printer?: string | Printer | null;
  times?: number | string | null;
  maximumRuns?: number;
}

export class Profiler {
  static readonly MODES = [
    "process_time",
    "wall_time",
    "cpu_time",
    "allocations",
    "memory",
    "gc_runs",
    "gc_time",
  ];

  static readonly DEFAULT_PRINTER = "callStack";

  static readonly CONTENT_TYPES = new Hash<string, string>("application/octet-stream").merge({
    "RubyProf::FlatPrinter": "text/plain",
    "RubyProf::GraphPrinter": "text/plain",
    "RubyProf::GraphHtmlPrinter": "text/html",
    "RubyProf::CallStackPrinter": "text/html",
  });

  readonly maximumRuns: number;
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _profile: InstanceType<typeof RubyProf.Profile> | null;
  /** @internal */
  private _printer: Printer;
  /** @internal */
  private _times: number;

  constructor(app: RackApp, options: ProfilerOptions = {}) {
    this._app = app;
    this._profile = null;
    this._printer = this.parsePrinter(options.printer ?? Profiler.DEFAULT_PRINTER);
    this._times = Number(toI(options.times ?? 1));
    this.maximumRuns = Object.hasOwn(options, "maximumRuns") ? options.maximumRuns! : 10;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const mode = this.isProfiling(env);
    if (mode) {
      return this.profile(env, mode);
    } else {
      return (await rbProcCall(this._app, env)) as RackResponse;
    }
  }

  /** @internal */
  protected isProfiling(env: RackEnv): string | false | null {
    if (this._profile?.isRunning()) return null;

    const request = new Request({ ...env });
    const mode = hashDelete(request.params, "profile") as string | null;
    if (mode != null) {
      if (constDefined(RubyProf, mode.toUpperCase())) {
        return mode;
      } else {
        (env["rack.errors"] as { write(message: string): unknown }).write(
          "Invalid RubyProf measure_mode: " + `${mode}. Use one of ${Profiler.MODES.join(", ")}`,
        );
        return false;
      }
    }
    return null;
  }

  /** @internal */
  protected runs(request: Request): number {
    let profilerRuns = request.params["profiler_runs"] as string | number | null | undefined;
    if (profilerRuns != null) {
      profilerRuns = Number(toI(profilerRuns));
      if (profilerRuns > this.maximumRuns) {
        return this.maximumRuns;
      } else {
        return profilerRuns;
      }
    } else {
      return this._times;
    }
  }

  /** @internal */
  protected async profile(env: RackEnv, mode: string): Promise<RackResponse> {
    this._profile = new RubyProf.Profile({
      measureMode: constGet(RubyProf, mode.toUpperCase()) as number,
    });
    if (rbObjRespondTo(GC, "enableStats")) (GC as unknown as GCStats).enableStats();

    const request = new Request({ ...env });
    const result = await this._profile.profile(async () => {
      for (let i = this.runs(request); i > 0; i--) await rbProcCall(this._app, env);
    });

    if (rbObjRespondTo(GC, "disableStats")) (GC as unknown as GCStats).disableStats();
    return [200, this.headers(this._printer, env, mode), this.print(this._printer, result)];
  }

  /** @internal */
  protected print(printer: Printer, result: InstanceType<typeof RubyProf.Profile>): StringIO {
    const body = new StringIO();
    new printer(result).print(body, { minPercent: 0.01 });
    body.rewind();
    return body;
  }

  /** @internal */
  protected headers(printer: Printer, env: RackEnv, mode: string): Record<string, string> {
    const headers: Record<string, string> = {
      "content-type": Profiler.CONTENT_TYPES.get(rbModName(printer)!)!,
    };
    if ((printer as unknown) === RubyProf.CallTreePrinter) {
      const filename = File.basename(env["PATH_INFO"] as string);
      headers["content-disposition"] = `attachment; filename="${filename}.${mode}.tree"`;
    }
    return headers;
  }

  /** @internal */
  protected parsePrinter(printer: string | Printer): Printer {
    if (typeof printer === "function") {
      return printer;
    } else {
      const name = `${this.camelCase(printer)}Printer`;
      if (constDefined(RubyProf, name)) {
        return constGet(RubyProf, name) as Printer;
      } else {
        return RubyProf.FlatPrinter;
      }
    }
  }

  /** @internal */
  protected camelCase(word: string): string {
    return word.replace(/(?:^|_)(.)/gm, (_m, c: string) => c.toUpperCase());
  }
}

Rack.Profiler = Profiler;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Profiler?: typeof Profiler;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Profiler, null, "Rack::Profiler"]]);
