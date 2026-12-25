import { describe, expect, it } from "vitest";
import { extractTestsFromSource } from "@blazetrails/app-parity/test-compare/extract-ts-core";

function paths(source: string): string[] {
  const info = extractTestsFromSource(source, "packages/rack/test/x.test.ts");
  return info.testCases.map((tc) => tc.path);
}

describe("an example function called from a suite and a suite nested in it", () => {
  it("replays the examples under the nested suite, as a same-file test subclass inherits them", () => {
    expect(
      paths(`
        function rackRequestTests(makeRequest: () => unknown): void {
          it("one", () => {});
        }
        describe("RackRequestTest", () => {
          rackRequestTests(() => 1);
          describe("TestProxyRequest", () => {
            rackRequestTests(() => 2);
          });
        });
      `),
    ).toEqual(["RackRequestTest > one", "RackRequestTest > TestProxyRequest > one"]);
  });

  it("replays a dynamically titled example under each suite", () => {
    expect(
      paths(`
        function rackRequestTests(): void {
          it(\`handles ASCII NUL input of \${length} bytes\`, () => {});
        }
        describe("RackRequestTest", () => {
          rackRequestTests();
          describe("TestProxyRequest", () => {
            rackRequestTests();
          });
        });
      `),
    ).toHaveLength(2);
  });

  it("visits the examples once when no call site is nested in another", () => {
    expect(
      paths(`
        function shared(): void {
          it("one", () => {});
        }
        describe("A", () => {
          shared();
        });
        describe("B", () => {
          shared();
        });
      `),
    ).toEqual(["one"]);
  });

  it("marks the examples it visits once as shared, so each it_behaves_like copy credits", () => {
    const info = extractTestsFromSource(
      `
        function sharedHasVersionNumber(version: string | null): void {
          it(\`should return '\${version}' as its version\`, () => {});
        }
        describe("A", () => {
          sharedHasVersionNumber("1");
          it("own", () => {});
        });
        describe("B", () => {
          sharedHasVersionNumber(null);
        });
      `,
      "packages/useragent/test/x.test.ts",
    );
    expect(info.testCases.map((tc) => [tc.path, !!tc.shared])).toEqual([
      ["A > own", false],
      ["should return '<expr>' as its version", true],
    ]);
  });

  it("marks the examples of a suite the shared body itself opens", () => {
    const info = extractTestsFromSource(
      `
        function sharedLoad(): void {
          describe("with no args", () => {
            it("defaults to .env", () => {});
          });
        }
        function sharedOverwrite(): void {
          sharedLoad();
          describe("with multiple files", () => {
            it("respects the file importance order", () => {});
          });
        }
        describe("load", () => {
          sharedLoad();
        });
        describe("overwrite", () => {
          sharedOverwrite();
        });
      `,
      "packages/dotenv/test/x.test.ts",
    );
    expect(info.testCases.map((tc) => [tc.path, !!tc.shared])).toEqual([
      ["with no args > defaults to .env", true],
      ["with multiple files > respects the file importance order", true],
    ]);
  });
});
