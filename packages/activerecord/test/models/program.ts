import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { AssociationProxy } from "../../lib/associations/collection-proxy.js";
import type { Enrollment } from "./enrollment.js";
import type { SimpleMember } from "./member.js";
import { Base } from "../../lib/base.js";

export class Program extends Base {
  declare enrollments: AssociationProxy<Enrollment>;
  declare members: AssociationProxy<SimpleMember>;
  declare name: string;

  static {
    this.hasMany("enrollments");
    this.hasMany("members", { through: "enrollments", className: "SimpleMember" });
  }
}
constSet(TopLevel, "Program", Program);
DescendantsTracker.registerSubclass(Base, Program);
