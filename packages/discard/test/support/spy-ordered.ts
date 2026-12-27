import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { vi, type Mock } from "vitest";

export function spyOrdered<K extends string>(
  record: Record<K, () => unknown>,
  ...names: K[]
): Mock<() => unknown>[] {
  const spies: Mock<() => unknown>[] = [];
  for (const [i, name] of names.entries()) {
    spies.push(
      vi.spyOn(record as Record<string, () => unknown>, name).mockImplementation(() => {
        if (i > 0 && spies[i - 1].mock.calls.length === 0) {
          throw new RuntimeError(`received :${name} out of order`);
        }
        return null;
      }),
    );
  }
  return spies;
}
