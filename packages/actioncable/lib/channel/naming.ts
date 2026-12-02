import { Concern, extend, underscore } from "@blazetrails/activesupport";
import { defineModule } from "@blazetrails/ruby-compat/include";
import { rbModName, rbObjClass } from "@blazetrails/ruby-compat/object";

interface NamingClass {
  /** @internal */
  _channelName?: string;
}

export class ClassMethods {
  static get channelName(): string {
    const self = this as NamingClass;
    if (!Object.hasOwn(self, "_channelName")) {
      self._channelName = underscore(
        rbModName(this)!
          .replace(/Channel$/, "")
          .replaceAll("::", ":"),
      );
    }
    return self._channelName!;
  }
}

export const Naming = defineModule({
  get channelName(): string {
    return (rbObjClass(this) as unknown as { channelName: string }).channelName;
  },
});
extend(Naming, Concern);
Object.defineProperty(Naming, "ClassMethods", { value: ClassMethods });
