import { HashWithIndifferentAccess } from "@blazetrails/activesupport";

export const TestProcess = {
  assigns(this: { controller: object }, key: string | null = null): unknown {
    const controller = this.controller as { viewAssigns(): Record<string, unknown> };
    const assigns = new HashWithIndifferentAccess<unknown>();
    for (const [k, v] of Object.entries(controller.viewAssigns())) assigns.regularWriter(k, v);
    return key == null ? assigns : assigns.get(key);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => TestProcess, null, "Trails::Controller::Testing::TestProcess"]]);
