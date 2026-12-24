import { camelize } from "@blazetrails/activesupport";

type Replacement = [pattern: RegExp, replacement: string | ((...match: string[]) => string)];

const REPLACEMENTS: Replacement[] = [
  [
    /^class (\S+) < ActiveRecord::Migration%\{migration_suffix\}$/gm,
    "export class $1 extends Migration%{migration_suffix} {",
  ],
  [/^class (\S+) < (%\{base_model\})$/gm, "export class $1 extends $2 {"],
  [/^ {2}disable_ddl_transaction!$/gm, "  static {\n    this.disableDdlTransactionBang();\n  }"],
  [
    /^ {4}safety_assured do\n([\s\S]*?)\n {4}end$/gm,
    "    await this.safetyAssured(async () => {\n$1\n    });",
  ],
  [/safety_assured \{ (%\{command\}) \}/g, "await this.safetyAssured(async () => { $1 });"],
  [/safety_assured \{ \.\.\. \} block/g, "safetyAssured(async () => { ... }) block"],
  [/^( +)begin$/gm, "$1try {"],
  [/^( +)ensure$/gm, "$1} finally {"],
  [/^( +)execute ("[^"]*")$/gm, "$1await this.execute($2);"],
  [/^ {2}def (up|down|change)$/gm, "  async $1(): Promise<void> {"],
  [/^( *)end$/gm, "$1}"],
  [/^config\.active_record\.(%\{config\}) = false$/gm, "this.config.activeRecord.$1 = false;"],
  [/disable_ddl_transaction!/g, "disableDdlTransactionBang"],
  [/\b(?:change_table|change_column_null)\b/g, (name) => camelize(name, false)],
  [/Rails console/g, "Trails console"],
  [/config\/application\.rb/g, "config/application.ts"],
  [/%\{(\w+)\}/g, (_, name) => `%{${camelize(name, false)}}`],
];

export function rubyMessageToTrails(key: string, message: string): string {
  if (key === "add_column_default_callable") {
    message = message.replace("%{change_command}, -> { ... }", "%{change_command}");
  }
  for (const [pattern, replacement] of REPLACEMENTS) {
    message = message.replace(pattern, replacement as string);
  }
  return message;
}
