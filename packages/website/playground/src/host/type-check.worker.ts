import type { BootedTypes, TypeProblem } from "./type-check.ts";

export type CheckResult = { problems: TypeProblem[] } | { error: string; loaded: boolean };

self.onmessage = async (
  event: MessageEvent<{
    checker: string;
    starter: string;
    files: Record<string, string>;
    booted: BootedTypes;
  }>,
) => {
  let result: CheckResult;
  let loaded = false;
  try {
    const [{ default: shared, starters }, { typeProblems, loadVirtualizer }] = await Promise.all([
      import("virtual:trails-declarations"),
      import(/* @vite-ignore */ event.data.checker) as Promise<typeof import("./type-check.ts")>,
    ]);
    const [{ default: own }] = await Promise.all([
      starters[event.data.starter](),
      loadVirtualizer(event.data.files),
    ]);
    loaded = true;
    result = {
      problems: await typeProblems({ ...shared, ...own }, event.data.files, event.data.booted),
    };
  } catch (e) {
    result = { error: e instanceof Error ? e.message : String(e), loaded };
  }
  self.postMessage(result);
};
