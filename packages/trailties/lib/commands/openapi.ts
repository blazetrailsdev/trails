import type { ThorClass } from "@blazetrails/thor";
import type { ThorOptions } from "@blazetrails/thor/core-ext/hash-with-indifferent-access";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { exit, stderr } from "@blazetrails/ruby-compat/process-adapter";
import { Base } from "../command/base.js";

/** @noRailsEquivalent PERMANENT */
export class OpenapiCommand extends Base {
  declare options: ThorOptions<
    Record<string, unknown> & { output?: string; check?: boolean; client?: boolean }
  >;

  static {
    const klass = this as unknown as ThorClass;
    klass.classOption("output", {
      type: "string",
      aliases: "-o",
      desc: "The document to write or compare against (default: tmp/openapi.json).",
    });
    klass.classOption("check", {
      type: "boolean",
      default: false,
      desc: "Compare against the written document and exit non-zero on a difference.",
    });
    klass.classOption("client", {
      type: "boolean",
      default: false,
      desc: "Also write typed fetch helpers to app/javascript/api.generated.ts.",
    });
    klass.desc("openapi", "Write the OpenAPI document of the application's JSON routes");
    klass.methodAdded("perform");
  }

  /** @noRailsEquivalent PERMANENT */
  async perform(): Promise<void> {
    const { buildOpenapi } = await import("@blazetrails/trails-tsc");
    const { output, warnings, changes } = await buildOpenapi({
      cwd: Dir.pwd(),
      output: this.options?.output,
      check: this.options?.check === true,
      client: this.options?.client === true,
    });
    for (const warning of warnings) stderr.write(`${warning}\n`);
    if (changes === undefined) {
      this.say(`wrote ${output}`);
    } else if (changes.length === 0) {
      this.say(`${output} is up to date`);
    } else {
      stderr.write(`${output} differs from the generated output:\n`);
      for (const change of changes) stderr.write(`  ${change}\n`);
      exit(1);
    }
  }
}
