import { demodulize, dasherize, underscore } from "@blazetrails/activesupport";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { setArg0 } from "@blazetrails/ruby-compat/process-adapter";
import { VERSION } from "../version.js";

export const Procline = {
  procline(this: object, string: string): void {
    setArg0(
      `solid-queue-${dasherize(underscore(demodulize(rbModName(this.constructor)!)))}(${VERSION}): ${string}`,
    );
  },
};
