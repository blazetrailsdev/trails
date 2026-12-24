import * as path from "path";
import { RuleTester } from "eslint";
import { describe, it, expect } from "vitest";
import * as rubyCompat from "@blazetrails/ruby-compat";
import { setManifestDir } from "./manifest-dir.mjs";
import rule, { RUBY_COMPAT_REPLACEMENTS, importSourceFor } from "./no-node-builtins.mjs";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const SUBPATH_MAP = path.join(ROOT, "scripts/boot-graph/scc-map.json");
setManifestDir(import.meta.dirname, ROOT, SUBPATH_MAP);
setManifestDir("/no-map/eslint", "/no-map");

const tester = new RuleTester({ languageOptions: { ecmaVersion: 2022, sourceType: "module" } });

tester.run("no-node-builtins", rule, {
  valid: [
    'import { File } from "@blazetrails/ruby-compat/file";',
    'import { Dir } from "@blazetrails/ruby-compat/dir";',
    'import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";',
    'import { File } from "@blazetrails/ruby-compat";',
    'import { foo } from "./local.js";',
    'import lodash from "lodash";',
  ],
  invalid: [
    {
      name: "a config that names no subpath map gets the barrel",
      filename: "/no-map/lib/a.js",
      code: 'import * as fs from "fs";\nfs.readdirSync("x");\nfs.existsSync("y");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { Dir, File } from "@blazetrails/ruby-compat";\nDir.children("x");\nFile.isExist("y");',
    },
    // Namespace import — rewrites import + all usage sites
    {
      code: 'import * as fs from "fs";\nfs.existsSync("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.isExist("x");',
    },
    // node: prefix
    {
      code: 'import * as fs from "node:fs";\nfs.statSync("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.stat("x");',
    },
    // Default import
    {
      code: 'import fs from "fs";\nfs.renameSync("x", "y");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.rename("x", "y");',
    },
    // A directory member takes its seat on Dir, not File
    {
      code: 'import * as fs from "fs";\nfs.readdirSync("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { Dir } from "@blazetrails/ruby-compat/dir";\nDir.children("x");',
    },
    // Both seats at once
    {
      code: 'import * as fs from "fs";\nfs.readdirSync("x");\nfs.existsSync("y");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { Dir } from "@blazetrails/ruby-compat/dir";\nimport { File } from "@blazetrails/ruby-compat/file";\nDir.children("x");\nFile.isExist("y");',
    },
    // Named imports
    {
      code: 'import { existsSync } from "fs";\nexistsSync("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.isExist("x");',
    },
    // Named imports — multiple
    {
      code: 'import { unlinkSync, existsSync } from "fs";\nunlinkSync("x");\nexistsSync("y");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { File } from "@blazetrails/ruby-compat/file";\nFile.delete("x");\nFile.isExist("y");',
    },
    // Aliased named import — uses original (imported) name, not alias
    {
      code: 'import { existsSync as ex } from "fs";\nex("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.isExist("x");',
    },
    // A member with no Ruby seat is reported without a fix
    {
      code: 'import * as fs from "fs";\nfs.openSync("x", "r");',
      errors: [{ messageId: "useAdapter" }],
      output: null,
    },
    {
      name: "merges into an existing named import of the owning subpath",
      code: 'import { Stat } from "@blazetrails/ruby-compat/file";\nimport * as path from "path";\npath.join("a", "b");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { Stat, File } from "@blazetrails/ruby-compat/file";\n\nFile.join("a", "b");',
    },
    {
      name: "never widens a barrel import",
      code: 'import { StringIO } from "@blazetrails/ruby-compat";\nimport * as path from "path";\npath.join("a", "b");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { StringIO } from "@blazetrails/ruby-compat";\nimport { File } from "@blazetrails/ruby-compat/file";\nFile.join("a", "b");',
    },
    {
      name: "reuses a seat the barrel import already names, under its local name",
      code: 'import { File as F } from "@blazetrails/ruby-compat";\nimport * as path from "path";\npath.join("a", "b");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File as F } from "@blazetrails/ruby-compat";\n\nF.join("a", "b");',
    },
    {
      name: "declines to merge into a namespace import of the owning subpath",
      code: 'import * as file from "@blazetrails/ruby-compat/file";\nimport * as path from "path";\npath.join("a", "b");',
      errors: [{ messageId: "useAdapter" }],
      output: null,
    },
    // path
    {
      code: 'import * as path from "path";\npath.join("a", "b");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.join("a", "b");',
    },
    {
      code: 'import { basename, extname } from "node:path";\nbasename("a");\nextname("a");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { File } from "@blazetrails/ruby-compat/file";\nFile.basename("a");\nFile.extname("a");',
    },
    // crypto keeps the adapter accessor
    {
      code: 'import { createHash } from "crypto";\ncreateHash("sha256");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";\ngetCrypto().createHash("sha256");',
    },
    // crypto with node: prefix
    {
      code: 'import * as crypto from "node:crypto";\ncrypto.randomBytes(16);',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";\ngetCrypto().randomBytes(16);',
    },
    // Namespace passed as value — autofix bails (reports error only)
    {
      code: 'import * as fs from "fs";\nuse(fs);',
      errors: [{ messageId: "useAdapter" }],
      output: null,
    },
    // Other builtins — no autofix
    {
      code: 'import * as zlib from "zlib";',
      errors: [{ messageId: "noNodeBuiltin" }],
    },
    {
      code: 'import { createServer } from "http";',
      errors: [{ messageId: "noNodeBuiltin" }],
    },
    {
      code: 'import * as os from "node:os";',
      errors: [{ messageId: "noNodeBuiltin" }],
    },
    // Dynamic import — no autofix, but detected
    {
      code: 'const fs = await import("fs");',
      errors: [{ messageId: "useAdapter" }],
    },
    // require — no autofix, but detected
    {
      code: 'const fs = require("fs");',
      errors: [{ messageId: "useAdapter" }],
    },
    // readFileSync drops the encoding argument — File.read answers a String
    {
      code: 'import { readFileSync } from "fs";\nreadFileSync("x", "utf-8");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.read("x");',
    },
    // writeFileSync's two-argument arm keeps its arguments
    {
      code: 'import * as fs from "fs";\nfs.writeFileSync("x", "y");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.write("x", "y");',
    },
    // writeFileSync's options arm has no seat — autofix declines
    {
      code: 'import * as fs from "fs";\nfs.writeFileSync("x", "y", "utf-8");',
      errors: [{ messageId: "useAdapter" }],
      output: null,
    },
    // chmodSync reorders: File.chmod takes the mode first
    {
      code: 'import * as fs from "fs";\nfs.chmodSync("x", 0o600);',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.chmod(0o600, "x");',
    },
    // path.resolve reorders: File.expandPath takes the name first
    {
      code: 'import { resolve } from "path";\nresolve(dir, name);',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.expandPath(name, dir);',
    },
    // mkdirSync drops the recursive option — FileUtils.mkdirP is already recursive
    {
      code: 'import * as fs from "fs";\nfs.mkdirSync(d, { recursive: true });',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { FileUtils } from "@blazetrails/ruby-compat/file-utils";\nFileUtils.mkdirP(d);',
    },
    // Pure renames need no transform
    {
      code: 'import * as path from "path";\npath.isAbsolute("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.isAbsolutePath("x");',
    },
    {
      code: 'import * as fs from "fs";\nfs.realpathSync("x");',
      errors: [{ messageId: "useAdapter" }],
      output: 'import { File } from "@blazetrails/ruby-compat/file";\nFile.realpath("x");',
    },
    // A transforming member passed as a value rather than called — autofix declines
    {
      code: 'import { readFileSync } from "fs";\nuse(readFileSync);',
      errors: [{ messageId: "useAdapter" }],
      output: null,
    },
    // ruby-compat is no longer a special case: the seat it is pointed at is its own
    {
      filename: path.join(ROOT, "packages/ruby-compat/lib/hash.ts"),
      code: 'import { createHash } from "node:crypto";\ncreateHash("sha256");',
      errors: [{ messageId: "useAdapter" }],
      output:
        'import { getCrypto } from "@blazetrails/ruby-compat/crypto-adapter";\ngetCrypto().createHash("sha256");',
    },
  ],
});

describe("no-node-builtins seats", () => {
  it("names a subpath map that is not there", () => {
    setManifestDir("/gone/eslint", "/gone", "/gone/map.json");
    expect(() => importSourceFor("File", "/gone/a.js")).toThrow("/gone/map.json is not a map");
  });

  it("every seat the autofix writes exists on @blazetrails/ruby-compat", () => {
    for (const [builtin, replacement] of Object.entries(RUBY_COMPAT_REPLACEMENTS)) {
      expect(rubyCompat[replacement.importName], builtin).toBeDefined();
      for (const member of Object.values(replacement.members ?? {})) {
        const seat = typeof member === "string" ? member : member.seat;
        const [receiver, name] = seat.split(".");
        expect(rubyCompat[receiver][name], seat).toBeDefined();
      }
    }
  });

  it("every seat is exported by the subpath the autofix imports it from", async () => {
    const receivers = new Set();
    for (const replacement of Object.values(RUBY_COMPAT_REPLACEMENTS)) {
      if (replacement.accessor) receivers.add(replacement.importName);
      for (const member of Object.values(replacement.members ?? {})) {
        const seat = typeof member === "string" ? member : member.seat;
        receivers.add(seat.split(".")[0]);
      }
    }
    for (const receiver of receivers) {
      const source = importSourceFor(receiver, import.meta.filename);
      expect(source).not.toBe("@blazetrails/ruby-compat");
      expect((await import(source))[receiver], source).toBe(rubyCompat[receiver]);
    }
  });
});
