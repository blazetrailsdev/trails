import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Time as RubyTime } from "@blazetrails/date";
import type { Club } from "./club.js";
import type { Program } from "./program.js";
import { Base } from "../../lib/base.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ProgramOffering extends Base {
  declare club_id: number;
  declare program_id: number;
  declare start_date: RubyTime | Temporal.PlainDateTime;

  static {
    this.belongsTo("club");
    this.belongsTo("program");
  }
}
constSet(TopLevel, "ProgramOffering", ProgramOffering);
DescendantsTracker.registerSubclass(Base, ProgramOffering);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ProgramOffering {
  get club(): Club | null | Promise<Club | null>;
  set club(value: Club | null);
  get program(): Program | null | Promise<Program | null>;
  set program(value: Program | null);
}
