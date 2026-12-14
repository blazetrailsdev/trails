import { File } from "@blazetrails/ruby-compat/file";
import { RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { SignalException } from "@blazetrails/ruby-compat/signal-exception";
import { block } from "@blazetrails/ruby-compat/hash";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { isPlainHash, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { flatten, rbFArray } from "@blazetrails/ruby-compat/array";
import type { main } from "./dsl-definition.js";
import { FileList } from "./file-list.js";
import { FileUtilsExt } from "./file-utils-ext.js";
import type { FileUtils } from "./file-utils.js";
import { Rake } from "./rake-module.js";
import { TaskLib } from "./tasklib.js";

type RunStatus = {
  exitstatus(): number | null;
  isSignaled?(): boolean;
  termsig?(): number | null;
};

export class TestTask extends TaskLib {
  name: string | Record<string, unknown>;
  libs: string[] = ["lib"];
  verbose = false;
  options: string | null = null;
  warning = true;
  pattern: string | null = null;
  loader = "rake";
  rubyOpts: string[] = [];
  description: string;
  deps: unknown = [];
  /** @internal */ _testFiles: string[] | FileList | null = null;

  set testFiles(list: string[] | FileList) {
    this._testFiles = list;
  }

  constructor(
    name: string | Record<string, unknown> | ((t: TestTask) => unknown) = "test",
    blk: ((t: TestTask) => unknown) | null = null,
  ) {
    super();
    if (typeof name === "function") {
      blk = name;
      name = "test";
    }
    this.name = name;
    this.description = "Run tests" + (this.name === "test" ? "" : ` for ${String(this.name)}`);
    if (isPlainHash(this.name)) {
      this.deps = Object.values(this.name)[0];
      this.name = Object.keys(this.name)[0];
    }
    if (blk != null) blk(this);
    if (this.pattern == null && this._testFiles == null) this.pattern = "test/test*.rb";
    this.define();
  }

  define(): this {
    const self = this as unknown as typeof main & typeof FileUtils;
    self.desc(this.description);
    self.task(
      { [this.name as string]: rbFArray(this.deps) },
      block(() => {
        const effectiveVerbose = this.verbose || FileUtilsExt.verboseFlag === true;
        return FileUtilsExt.verbose(effectiveVerbose, async () => {
          const args =
            `${this.rubyOptsString()} ${this.runCode()} ` +
            `${await this.fileListString()} ${this.optionList({ verbose: effectiveVerbose })}`;
          await self.ruby(
            args,
            block((ok: unknown, status: RunStatus) => {
              if (!ok && rbObjRespondTo(status, "isSignaled") && status.isSignaled!()) {
                throw new SignalException(status.termsig!()!);
              } else if (!ok) {
                const statusMessage = `Command failed with status (${status.exitstatus()})`;
                const details = `: [ruby ${args}]`;
                const message =
                  Rake.application!.options.trace || this.verbose
                    ? statusMessage + details
                    : statusMessage;

                throw new RuntimeError(message);
              }
            }),
          );
        });
      }),
    );
    return this;
  }

  optionList({ verbose = this.verbose }: { verbose?: boolean } = {}): string {
    let opts =
      ENV["TESTOPTS"] ??
      ENV["TESTOPT"] ??
      ENV["TEST_OPTS"] ??
      ENV["TEST_OPT"] ??
      this.options ??
      "";
    if (verbose && !stringSplit(opts).includes("-v")) {
      opts = opts === "" ? "-v" : `${opts} -v`;
    }
    return opts;
  }

  rubyOptsString(): string {
    const opts = [...this.rubyOpts];
    if (this.warning) opts.unshift("--pending-deprecation");
    return opts.join(" ");
  }

  libPath(): string {
    return flatten(this.libs).join(File.PATH_SEPARATOR);
  }

  async fileListString(): Promise<string> {
    return (await this.fileList()).map((fn: string) => `"${fn}"`).join(" ");
  }

  async fileList(): Promise<string[]> {
    if (ENV["TEST"] != null) {
      return (await FileList.get(stringSplit(ENV["TEST"], ",")).toA()) as string[];
    } else {
      let result: string[] = [];
      if (this._testFiles != null) {
        const testFiles = this._testFiles;
        result = result.concat(
          Array.isArray(testFiles) ? testFiles : ((await testFiles.toA()) as string[]),
        );
      }
      if (this.pattern != null) {
        result = result.concat((await FileList.get(this.pattern).toA()) as string[]);
      }
      return result;
    }
  }

  rubyVersion(): string {
    return RUBY_VERSION;
  }

  runCode(): string | undefined {
    switch (this.loader) {
      case "direct": {
        const literal = (value: string): string =>
          JSON.stringify(value).replace(/[\\"$`]/g, "\\$&");
        const paths = flatten(this.libs).map((lib) => literal(File.expandPath(String(lib))));
        const compat = `require.resolve('@blazetrails/ruby-compat', { paths: [${literal(import.meta.dirname)}] })`;
        return (
          `-e "import(require('url').pathToFileURL(${compat}).href).then(({ LOAD_PATH }) => { ` +
          `LOAD_PATH.unshift(${paths.join(", ")}); ` +
          `process.argv.slice(1).forEach((f) => require(require('path').resolve(f))); })"`
        );
      }
      case "testrb":
        return "-S testrb";
      case "rake":
        return (
          `${import.meta.dirname}/rake-test-loader.js` +
          (this.libs.length === 0 ? "" : ` -I"${this.libPath()}"`)
        );
    }
  }
}
