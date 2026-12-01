import { describe, expect, it } from "vitest";
import ts from "typescript-5";
import { init } from "../../lib/ts-plugin.js";

const app = new URL("../../../../examples/twitter-clone/", import.meta.url).pathname.replace(
  /\/$/u,
  "",
);
const probe = `${app}/app/probe.ts`;
const probeText = 'import { Tweet } from "./models/tweet.ts";\ndeclare const t: Tweet;\nt.body;\n';

function languageService(): ts.LanguageService {
  const roots = [
    ...ts.sys.readDirectory(`${app}/app/models`, [".ts"]),
    `${app}/db/schema.ts`,
    probe,
  ];
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => roots,
    getScriptVersion: () => "1",
    getScriptSnapshot: (f) => {
      const text = f === probe ? probeText : ts.sys.readFile(f);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => app,
    getCompilationSettings: () => ({
      module: ts.ModuleKind.NodeNext,
      moduleResolution: ts.ModuleResolutionKind.NodeNext,
      target: ts.ScriptTarget.ESNext,
      allowImportingTsExtensions: true,
      noEmit: true,
      strict: true,
    }),
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: (f) => f === probe || ts.sys.fileExists(f),
    readFile: (f) => (f === probe ? probeText : ts.sys.readFile(f)),
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  };
  const service = ts.createLanguageService(host);
  return init({ typescript: ts }).create({
    languageService: service,
    languageServiceHost: host,
    project: { getCurrentDirectory: () => app },
    config: {},
  });
}

describe("activerecord-cli ts-plugin", () => {
  it("shows a schema attribute's type on a generated app's model in a TypeScript 5 tsserver", () => {
    const service = languageService();
    const info = service.getQuickInfoAtPosition(probe, probeText.lastIndexOf("body"));
    const text = ts.displayPartsToString(info?.displayParts);
    expect(text).toContain("Tweet.body");
    expect(text).toMatch(/: string \| null/u);
  });
});
