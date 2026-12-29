import { NamedBase } from "@blazetrails/trailties/generators";

export class AASMGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "AASM::Generators::AASMGenerator" });
    this.namespace("aasm");
    this.argument("columnName", { type: "string", default: "aasm_state" });
    this.hookFor("orm");
  }
}

await AASMGenerator.desc(
  "Generates a model with the given NAME (if one does not exist) with aasm " +
    "block and migration to add aasm_state column.",
);
