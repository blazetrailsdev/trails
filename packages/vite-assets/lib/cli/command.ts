export interface CommandOption {
  type?: "boolean" | "string";
  default?: unknown;
  values?: string[];
  aliases?: string[];
  desc?: string;
}

/** @noRailsEquivalent PERMANENT */
export class Command {
  static description: string | null = null;
  static options: Record<string, CommandOption> = {};

  static desc(description: string): void {
    this.description = description;
  }

  static option(name: string, options: CommandOption = {}): void {
    if (!Object.hasOwn(this, "options")) this.options = { ...this.options };
    this.options[name] = options;
  }

  call(_options: Record<string, unknown>): unknown {
    return undefined;
  }
}
