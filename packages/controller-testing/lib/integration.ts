import { ActionPack } from "@blazetrails/actionpack";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";

const httpVerbs = ["get", "post", "patch", "put", "head", "delete"];

if (new Gem.Version(ActionPack.version()).compare(new Gem.Version("5.1"))! < 0) {
  httpVerbs.push("xhr", "xmlHttpRequest", "getViaRedirect", "postViaRedirect");
}

export const Integration: Record<string, (...args: unknown[]) => unknown> = {};
for (const method of httpVerbs) {
  Integration[method] = function verb(
    this: { resetTemplateAssertion(): void },
    ...args: unknown[]
  ): unknown {
    this.resetTemplateAssertion();
    return rbCallSuper(this, verb, ...args);
  };
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Integration, null, "Trails::Controller::Testing::Integration"]]);
