import { virtualizeTseWithDeltas, type TseScope } from "@blazetrails/trails-tsc/plugins/tse";
import ts from "typescript-5";
import type { Problem } from "./modules.ts";

export type Mapping = { genLine: number; genCol?: number; srcLine: number; srcCol?: number };

export function viewPosition(
  mappings: readonly Mapping[],
  line: number,
  character: number,
): { line: number; character: number } | null {
  let best: Mapping | undefined;
  for (const m of mappings) {
    const col = m.genCol ?? 0;
    if (m.genLine > line || (m.genLine === line && col > character)) continue;
    if (
      !best ||
      m.genLine > best.genLine ||
      (m.genLine === best.genLine && col >= (best.genCol ?? 0))
    )
      best = m;
  }
  if (!best) return null;
  return best.genLine === line
    ? { line: best.srcLine, character: (best.srcCol ?? 0) + character - (best.genCol ?? 0) }
    : { line: best.srcLine + line - best.genLine, character };
}

export function templateProblems(
  source: string,
  path: string,
  scope: TseScope = { view: "any" },
): Problem[] {
  let code: string;
  let mappings: readonly Mapping[];
  try {
    ({ ts: code, mappings } = virtualizeTseWithDeltas(source, scope));
  } catch (e) {
    const { srcLine = 0, srcCol = 0 } = e as { srcLine?: number; srcCol?: number };
    const message = e instanceof Error ? e.message : String(e);
    return [{ path, line: srcLine + 1, column: srcCol + 1, message }];
  }
  const { diagnostics = [] } = ts.transpileModule(code, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const lines = source.split("\n");
  if (lines.length > 1 && lines.at(-1) === "") lines.pop();
  return diagnostics.slice(0, 1).map((d) => {
    const generated = d.file!.getLineAndCharacterOfPosition(d.start ?? 0);
    const at = viewPosition(mappings, generated.line, generated.character);
    const inView = at !== null && at.line < lines.length;
    const line = inView ? at.line : lines.length - 1;
    const column = inView ? Math.min(at.character, lines[line].length) : lines[line].length;
    return {
      path,
      line: line + 1,
      column: column + 1,
      message: ts.flattenDiagnosticMessageText(d.messageText, " "),
    };
  });
}
