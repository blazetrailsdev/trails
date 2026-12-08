import { describe, expect, it } from "vitest";
import ts from "typescript-5";
import { virtualizeTse } from "../../lib/plugins/tse.js";

function loadedTypes(): string {
  const shim = virtualizeTse("<p></p>", { view: "{}" });
  const lines = shim.split("\n").filter((l) => /^type (Pending|Loaded)</u.test(l));
  expect(lines).toHaveLength(2);
  return lines.join("\n");
}

function diagnostics(body: string): string[] {
  const fileName = "/virtual/test.ts";
  const source = `${loadedTypes()}
class Author { name = ""; books: Book[] = []; }
class Book {
  title = "";
  declare author: Author | Promise<Author>;
  declare genre: Author | null | Promise<Author | null>;
  rating(): Promise<number> { return Promise.resolve(1); }
}
declare function linkTo(name: string, record: Author): string;
${body}
`;
  const defaultHost = ts.createCompilerHost({});
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true);
  const host: ts.CompilerHost = {
    ...defaultHost,
    fileExists: (f) => f === fileName || defaultHost.fileExists(f),
    readFile: (f) => (f === fileName ? source : defaultHost.readFile(f)),
    getSourceFile: (f, lv, onError) =>
      f === fileName ? sourceFile : defaultHost.getSourceFile(f, lv, onError),
  };
  const program = ts.createProgram({
    rootNames: [fileName],
    options: { noEmit: true, types: [], strict: true, target: ts.ScriptTarget.ES2022 },
    host,
  });
  return program
    .getSemanticDiagnostics(sourceFile)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
}

describe("view scope Loaded", () => {
  it("reads a singular association reader as its loaded record", () => {
    expect(
      diagnostics(`
declare const book: Loaded<Book>;
declare const books: Loaded<Book[]>;
const a: string = linkTo(book.author.name, book.author);
const g: string | undefined = book.genre?.name;
const b: string = books[0]!.author.name;
const plain: Book = book;
const p: Promise<number> = book.rating();
`),
    ).toEqual([]);
  });

  it("leaves the reader a union outside a view", () => {
    expect(diagnostics("declare const book: Book; book.author.name;")).toHaveLength(1);
  });
});
