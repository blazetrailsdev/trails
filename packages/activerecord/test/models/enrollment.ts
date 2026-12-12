import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { SimpleMember } from "./member.js";
import type { Program } from "./program.js";
import { Base } from "../../lib/base.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Enrollment extends Base {
  declare program_id: number;
  declare member_id: number;

  static {
    this.belongsTo("program");
    this.belongsTo("member", { className: "SimpleMember" });
  }
}
constSet(TopLevel, "Enrollment", Enrollment);
DescendantsTracker.registerSubclass(Base, Enrollment);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Enrollment {
  get program(): Program | null | Promise<Program | null>;
  set program(value: Program | null);
  get member(): SimpleMember | null | Promise<SimpleMember | null>;
  set member(value: SimpleMember | null);
}
