import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Time as RubyTime } from "@blazetrails/date";
import { Base } from "../../lib/base.js";

export interface Task {
  get starting(): RubyTime | null;
  set starting(value: unknown);
}

export class Task extends Base {
  declare ending: RubyTime | Temporal.PlainDateTime;

  get updatedAt() {
    return this.readAttribute("ending");
  }
}
constSet(TopLevel, "Task", Task);
DescendantsTracker.registerSubclass(Base, Task);
