import { describe, expect, it } from "vitest";
import { importMetaPaths } from "@blazetrails/browser-runtime/vite";
import { FRAMEWORK_ROOT, SEAT_FRAMEWORK_DIR } from "@blazetrails/browser-runtime/package-names.ts";

const transform = (code: string) =>
  (importMetaPaths().transform as (code: string, id: string) => string | null)(
    code,
    "/repo/packages/activestorage/dist/engine.js",
  );

const DIRNAME = `${SEAT_FRAMEWORK_DIR}(${JSON.stringify(`${FRAMEWORK_ROOT}/activestorage/dist`)})`;

describe("importMetaPaths", () => {
  it("rewrites import.meta.dirname after an interpolated template literal", () => {
    const code = "const a = `routes${extname(x)}`;\nconst b = join(import.meta.dirname, 'x');\n";
    expect(transform(code)).toBe(
      `const a = \`routes\${extname(x)}\`;\nconst b = join(${DIRNAME}, 'x');\n`,
    );
  });

  it("rewrites the import.meta.url an engine registers with, and no other", () => {
    const code = "Engine.register(this, import.meta.url);\nnew URL('x', import.meta.url);\n";
    expect(transform(code)).toBe(
      `Engine.register(this, "file://" + ${DIRNAME} + "/engine.js");\nnew URL('x', import.meta.url);\n`,
    );
  });

  it("leaves import.meta text inside string and template literals alone", () => {
    const code =
      'const a = `it\'s import.meta.dirname ${y}`;\nconst b = "import.meta.filename";\nconst c = import.meta.filename;\n';
    expect(transform(code)).toBe(
      'const a = `it\'s import.meta.dirname ${y}`;\nconst b = "import.meta.filename";\n' +
        `const c = ${JSON.stringify(`${FRAMEWORK_ROOT}/activestorage/dist/engine.js`)};\n`,
    );
  });
});
