import { rbFBackquoteSync } from "@blazetrails/ruby-compat/kernel-system";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { Variable } from "./variable.js";

/** @noRailsEquivalent PERMANENT */
function interpolatedShellCommand(
  value: string,
  from: number,
): { index: number; end: number; backslash: boolean; cmd: string } | null {
  for (let i = value.indexOf("$(", from); i !== -1; i = value.indexOf("$(", i + 1)) {
    let depth = 0;
    let end = -1;
    for (let j = i + 1; j < value.length; j++) {
      if (value[j] === "(") depth++;
      else if (value[j] === ")" && value[j - 1] === "(") break;
      else if (value[j] === ")" && --depth === 0) {
        end = j + 1;
        break;
      }
    }
    if (end === -1) continue;
    const backslash = i > from && value[i - 1] === "\\";
    return { index: backslash ? i - 1 : i, end, backslash, cmd: value.slice(i + 1, end) };
  }
  return null;
}

export const Command = {
  call(value: string, env: Readonly<Record<string, string | null | undefined>>): string {
    let result = "";
    let from = 0;
    for (
      let m = interpolatedShellCommand(value, 0);
      m !== null;
      m = interpolatedShellCommand(value, from)
    ) {
      result += value.slice(from, m.index);
      const command = m.cmd.slice(1, -1);

      if (m.backslash) {
        result += value.slice(m.index, m.end).slice(1);
      } else {
        result += chomp(rbFBackquoteSync(Variable.call(command, env)));
      }
      from = m.end;
    }
    return result + value.slice(from);
  },
};
