import type { SourceFile } from "typescript/ast";
import { API } from "typescript/sync";

let api: API | undefined;

/** The one compiler process a run shares: starting it is the slow part, and it exits with the run. */
export function tsApi(): API {
  return (api ??= new API());
}

/** The AST of `text`. The compiler lets go of its copy at once: the nodes are read from ours. */
export function parseSource(fileName: string, text: string): SourceFile {
  const retained = tsApi().createSourceFile(fileName, text);
  retained.dispose();
  return retained.sourceFile;
}
