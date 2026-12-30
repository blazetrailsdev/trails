import ts from "typescript-5";

export const { SymbolFlags } = ts;

/** `typescript/sync`'s `API`, cut to the one call the model virtualizer makes. */
export class API {
  createSourceFile(fileName: string, text: string): { sourceFile: ts.SourceFile } & Disposable {
    return {
      sourceFile: ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true),
      [Symbol.dispose]() {},
    };
  }
}
