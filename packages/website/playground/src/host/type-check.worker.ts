import type { TypeProblem } from "./type-check.ts";

export type CheckResult = { problems: TypeProblem[] } | { error: string; loaded: boolean };

self.onmessage = async (
  event: MessageEvent<{
    checker: string;
    files: Record<string, string>;
    helperNames: string[];
  }>,
) => {
  let result: CheckResult;
  let loaded = false;
  try {
    const [{ default: declarations }, { typeProblems, loadVirtualizer }] = await Promise.all([
      import("virtual:trails-declarations"),
      import(/* @vite-ignore */ event.data.checker) as Promise<typeof import("./type-check.ts")>,
    ]);
    await loadVirtualizer();
    loaded = true;
    result = {
      problems: await typeProblems(declarations, event.data.files, event.data.helperNames),
    };
  } catch (e) {
    result = { error: e instanceof Error ? e.message : String(e), loaded };
  }
  self.postMessage(result);
};
