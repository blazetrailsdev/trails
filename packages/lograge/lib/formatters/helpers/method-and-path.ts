import { isPresent } from "@blazetrails/activesupport";

export const MethodAndPath = {
  methodAndPathString(data: Record<string, unknown>): string {
    const methodAndPath = [data.method, data.path].filter((x) => x != null);
    return methodAndPath.some((x) => isPresent(x)) ? ` ${methodAndPath.join(" ")} ` : " ";
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => MethodAndPath, null, "Lograge::Formatters::Helpers::MethodAndPath"]]);
