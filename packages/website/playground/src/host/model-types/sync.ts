import ts from "typescript-5";

/** `typescript/unstable/sync`'s `API`, cut to the one call the model virtualizer makes. */
export class API {
  createSourceFile(fileName: string, text: string): ts.SourceFile {
    return ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  }
}
