import { Time } from "@blazetrails/date";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { abort, setEnv, trap } from "@blazetrails/ruby-compat/process-adapter";

type Block = (this: ContinuousIntegration) => unknown;

export class ContinuousIntegration {
  static readonly COLORS: Record<string, string> = {
    banner: "\x1b[1;32m",
    title: "\x1b[1;35m",
    subtitle: "\x1b[1;90m",
    error: "\x1b[1;31m",
    success: "\x1b[1;32m",
  };

  readonly results: (boolean | null)[];

  static async run(
    title = "Continuous Integration",
    subtitle = "Running tests, style checks, and security audits",
    block: Block,
  ): Promise<ContinuousIntegration> {
    const ci = new this();
    setEnv("CI", "true");
    ci.heading(title, subtitle, { padding: false });
    await ci.report(title, block);
    if (!ci.isSuccess()) abort();
    return ci;
  }

  constructor() {
    this.results = [];
  }

  async step(title: string, ...command: string[]): Promise<void> {
    this.heading(title, command.join(" "), { type: "title" });
    await this.report(title, async function () {
      this.results.push(await rbFSystem(...command));
    });
  }

  isSuccess(): boolean {
    return this.results.every((result) => result);
  }

  failure(title: string, subtitle: string | null = null): void {
    this.heading(title, subtitle, { type: "error" });
  }

  heading(
    heading: string,
    subtitle: string | null = null,
    { type = "banner", padding = true }: { type?: string; padding?: boolean } = {},
  ): void {
    this.echo(`${padding ? "\n\n" : ""}${heading}`, { type });
    if (subtitle != null) this.echo(`${subtitle}${padding ? "\n" : ""}`, { type: "subtitle" });
  }

  echo(text: string, { type }: { type: string }): void {
    STDOUT.puts(this.colorize(text, type));
  }

  async report(title: string, block: Block): Promise<void> {
    try {
      trap("INT", () => abort(this.colorize("error", `\n❌ ${title} interrupted`)));

      const ci = new (this.constructor as typeof ContinuousIntegration)();
      const elapsed = await this.timing(() => block.call(ci));

      if (ci.isSuccess()) {
        this.echo(`\n✅ ${title} passed in ${elapsed}`, { type: "success" });
      } else {
        this.echo(`\n❌ ${title} failed in ${elapsed}`, { type: "error" });
      }

      this.results.push(...ci.results);
    } finally {
      trap("INT", "DEFAULT");
    }
  }

  private async timing(block: () => unknown): Promise<string> {
    const startedAt = Time.now().toF();
    await block();
    const elapsed = Time.now().toF() - startedAt;
    const min = Math.floor(elapsed / 60);
    const sec = elapsed - min * 60;
    return format(`${min > 0 ? `${min}m` : ""}%.2fs`, sec);
  }

  private colorize(text: string, type: string): string {
    return `${fetch(ContinuousIntegration.COLORS, type)}${text}\x1b[0m`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => ContinuousIntegration, null, "ActiveSupport::ContinuousIntegration"]]);
