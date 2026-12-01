import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { createVirtualizedProgram, remapProgramDiagnostics } from "@blazetrails/tsc-core";

describe("createVirtualizedProgram", () => {
  it("reports a diagnostic below a plugin's inserted lines at its source line", () => {
    const fileName = "/virtual/app/models/post.ts";
    const source = "export const a = 1;\nexport const b: string = 2;\n";
    const options: ts.CompilerOptions = { noEmit: true, types: [], noLib: true };
    const host = ts.createCompilerHost(options, true);
    const readFile = host.readFile.bind(host);
    host.readFile = (name) => (name === fileName ? source : readFile(name));
    host.fileExists = (name) => name === fileName;
    const program = createVirtualizedProgram({
      rootNames: [fileName],
      options,
      host,
      plugins: [
        {
          name: "insert",
          extensions: [".ts"],
          virtualize: (_file, text) => {
            const [first, ...rest] = text.split("\n");
            return {
              ts: [first, "declare const x: 1;", "declare const y: 2;", ...rest].join("\n"),
              deltas: [{ insertedAtLine: 0, lineCount: 2 }],
            };
          },
        },
      ],
    });
    const diagnostics = program
      .getSemanticDiagnostics()
      .filter((d) => d.file?.fileName === fileName);
    expect(diagnostics).toHaveLength(1);
    const virtualLine = diagnostics[0].file!.getLineAndCharacterOfPosition(diagnostics[0].start!);
    expect(virtualLine.line).toBe(3);
    const [remapped] = remapProgramDiagnostics(program, diagnostics);
    const { line, character } = remapped.file!.getLineAndCharacterOfPosition(remapped.start!);
    expect(line).toBe(1);
    expect(character).toBe(virtualLine.character);
    expect(remapped.file!.text).toBe(source);
  });
});
