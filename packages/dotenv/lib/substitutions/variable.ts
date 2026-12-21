import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

const VARIABLE = /(\\)?(\$)(?!\()\{?([A-Z0-9_]+)?\}?/gi;

export const Variable = {
  call(value: string, env: Readonly<Record<string, string | null | undefined>>): string {
    return value.replace(VARIABLE, (variable, ...match: (string | undefined)[]) => {
      if (match[0] === "\\") {
        return variable.slice(1);
      } else if (match[2] !== undefined) {
        return env[match[2]] ?? ENV[match[2]] ?? "";
      } else {
        return variable;
      }
    });
  },
};
