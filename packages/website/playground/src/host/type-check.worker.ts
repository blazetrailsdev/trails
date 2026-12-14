import type { TypeProblem } from "./type-check.ts";

export type CheckResult = { problems: TypeProblem[] } | { error: string };

const check = async (data: {
  checker: string;
  files: Record<string, string>;
  helperNames: string[];
}): Promise<CheckResult> => {
  try {
    const [{ default: declarations }, { typeProblems }] = await Promise.all([
      import("virtual:trails-declarations"),
      import(/* @vite-ignore */ data.checker) as Promise<typeof import("./type-check.ts")>,
    ]);
    return { problems: await typeProblems(declarations, data.files, data.helperNames) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
};

self.onmessage = async (event: MessageEvent<Parameters<typeof check>[0]>) => {
  self.postMessage(await check(event.data));
};
