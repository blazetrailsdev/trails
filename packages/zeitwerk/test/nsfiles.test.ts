import { ArgumentError, constSet, File, TopLevel, TypeError } from "@blazetrails/ruby-compat";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ConflictingNamespaceDefinitionError } from "../lib/error.js";
import type { Loader } from "../lib/loader.js";
import { get, newLoader, teardown, withFiles, withSetup } from "./support/loader-test.js";

type Files = [string, string?][];

const WIDGET = "export const Widget = class {}";
const X = "export const X = true";

let loader: Loader;

async function setup(): Promise<void> {
  loader = await newLoader({ setup: false });
  loader.nsfile = "ns.ts";
}

describe("TestNsFilesValidations", () => {
  beforeEach(setup);
  afterEach(teardown);

  function assertRaises(klass: typeof TypeError | typeof ArgumentError, nsfile: unknown): Error {
    try {
      (loader as { nsfile: unknown }).nsfile = nsfile;
    } catch (e) {
      expect(e).toBeInstanceOf(klass);
      return e as Error;
    }
    return expect.unreachable();
  }

  it("nsfiles must be strings", () => {
    const e = assertRaises(TypeError, 1);
    expect(e.message).toEqual("nsfiles must be strings");
  });

  it("nsfiles must have .rb extension", () => {
    const e = assertRaises(ArgumentError, "ns");
    expect(e.message).toEqual("nsfiles must have .rb extension");
  });

  it("nsfiles must be basenames, not paths", () => {
    const e = assertRaises(ArgumentError, "path/to/ns.ts");
    expect(e.message).toEqual("nsfiles must be basenames, not paths");
  });

  it("nsfiles cannot be hidden", () => {
    const e = assertRaises(ArgumentError, ".ns.ts");
    expect(e.message).toEqual("nsfiles cannot be hidden");
  });
});

describe("TestNsfilesFeatures", () => {
  beforeEach(setup);
  afterEach(teardown);

  it("nsfiles define namespaces (direct)", async () => {
    await withSetup(loader, [["widget/ns.ts", WIDGET]], {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
    });
  });

  it("other files are loaded as usual", async () => {
    const files: Files = [
      ["widget/ns.ts", WIDGET],
      ["widget/x.ts", X],
    ];
    await withSetup(loader, files, {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
      expect(await get(await get(Object, "Widget"), "X")).toBeTruthy();
    });
  });

  it("nsfiles do not define namespaces if ignored", async () => {
    loader.nsfile = "ignored.ts";

    const files: Files = [["widget/ignored.ts"], ["widget/x.ts", X]];
    await withSetup(loader, files, {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Object);
      expect(await get(await get(Object, "Widget"), "X")).toBeTruthy();
    });
  });

  it("nsfiles define namespaces (collapsed)", async () => {
    await withSetup(loader, [["widget/collapsed/ns.ts", WIDGET]], {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
    });
  });

  it("other files are loaded as usual (collapsed)", async () => {
    const files: Files = [
      ["widget/collapsed/ns.ts", WIDGET],
      ["widget/collapsed/x.ts", X],
    ];
    await withSetup(loader, files, {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
      expect(await get(await get(Object, "Widget"), "X")).toBeTruthy();
    });
  });

  it("nsfiles define namespaces (collapsed, nested)", async () => {
    await withSetup(loader, [["widget/collapsed/collapsed/ns.ts", WIDGET]], {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
    });
  });

  it("other files are loaded as usual (collapsed, nested)", async () => {
    const files: Files = [
      ["widget/collapsed/collapsed/ns.ts", WIDGET],
      ["widget/collapsed/collapsed/x.ts", X],
    ];
    await withSetup(loader, files, {}, async () => {
      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
      expect(await get(await get(Object, "Widget"), "X")).toBeTruthy();
    });
  });

  it("nsfiles are not inflected", async () => {
    await withFiles([["widget/ns.ts", WIDGET]], async () => {
      loader.inflector.inflect({ ns: "not-a-cname" });
      await loader.pushDir(".");
      await loader.setup();

      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
    });
  });

  it("nsfiles are supported by load_file", async () => {
    await withSetup(loader, [["widget/ns.ts", WIDGET]], {}, async () => {
      await loader.loadFile("widget/ns.ts");

      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
    });
  });

  it("multiple nsfiles are supported by load_file", async () => {
    const files: Files = [
      ["widget/ns.ts", WIDGET],
      ["widget/uploader/ns.ts", "export const Uploader = class {}"],
    ];
    await withSetup(loader, files, {}, async () => {
      await loader.loadFile("widget/uploader/ns.ts");

      expect(await get(Object, "Widget")).toBeInstanceOf(Function);
      expect(await get(await get(Object, "Widget"), "Uploader")).toBeInstanceOf(Function);
    });
  });

  it("cpath_expected_at supports nsfiles", async () => {
    await withSetup(loader, [["widget/ns.ts", WIDGET]], {}, async () => {
      expect(await loader.cpathExpectedAt("widget/ns.ts")).toEqual("Widget");
    });
  });

  it("all_expected_cpaths supports nsfiles", async () => {
    const files: Files = [
      ["widget/ns.ts", WIDGET],
      ["widget/x.ts", X],
    ];
    await withSetup(loader, files, {}, async () => {
      const expected = {
        [File.expandPath(".")]: "Object",
        [File.expandPath("widget")]: "Widget",
        [File.expandPath("widget/ns.ts")]: "Widget",
        [File.expandPath("widget/x.ts")]: "Widget::X",
      };
      expect(await loader.allExpectedCpaths()).toEqual(expected);
    });
  });
});

describe("TestNsfilesErrorConditions", () => {
  beforeEach(setup);
  afterEach(teardown);

  it("nsfiles on external namespaces raise (root directory)", async () => {
    await withFiles([["ns.ts"]], async () => {
      await loader.pushDir(".");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("nsfiles on external namespaces raise (nested directory)", async () => {
    constSet(TopLevel, "TestNsfilesErrorConditions", class {});
    await withFiles([["test-nsfiles-error-conditions/ns.ts"]], async () => {
      await loader.pushDir(".");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace can have at most one nsfile (different root directories)", async () => {
    await withFiles([["rd1/foo/ns.ts"], ["rd2/foo/ns.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace can have at most one nsfile (collapsed directories in the same root directory)", async () => {
    await withFiles([["foo/collapsed/ns.ts"], ["foo/collapsed/collapsed/ns.ts"]], async () => {
      loader.collapse("foo/collapsed", "foo/collapsed/collapsed");
      await loader.pushDir(".");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace can have at most one nsfile (collapsed directories in different root directories)", async () => {
    await withFiles(
      [["rd1/foo/collapsed/ns.ts"], ["rd2/foo/collapsed/collapsed/ns.ts"]],
      async () => {
        await loader.pushDir("rd1");
        loader.collapse("rd1/foo/collapsed");

        await loader.pushDir("rd2");
        loader.collapse("rd2/foo/collapsed");
        loader.collapse("rd2/foo/collapsed/collapsed");

        await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
      },
    );
  });

  it("a namespace cannot be defined using both conventions (nsfile first)", async () => {
    await withFiles([["rd1/foo/ns.ts"], ["rd2/foo.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (regular first)", async () => {
    await withFiles([["rd1/foo.ts"], ["rd2/foo/ns.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (directory -> nsfile -> regular)", async () => {
    await withFiles([["rd1/foo/x.ts"], ["rd2/foo/ns.ts"], ["rd3/foo.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");
      await loader.pushDir("rd3");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (directory -> regular -> nsfile)", async () => {
    await withFiles([["rd1/foo/x.ts"], ["rd2/foo.ts"], ["rd3/foo/ns.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");
      await loader.pushDir("rd3");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (nsfile -> directory -> regular)", async () => {
    await withFiles([["rd1/foo/ns.ts"], ["rd2/foo/x.ts"], ["rd3/foo.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");
      await loader.pushDir("rd3");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (nsfile -> regular -> directory)", async () => {
    await withFiles([["rd1/foo/ns.ts"], ["rd2/foo.ts"], ["rd3/foo/x.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");
      await loader.pushDir("rd3");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (regular -> directory -> nsfile)", async () => {
    await withFiles([["rd1/foo.ts"], ["rd2/foo/x.ts"], ["rd3/foo/ns.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");
      await loader.pushDir("rd3");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });

  it("a namespace cannot be defined using both conventions (regular -> nsfile -> directory)", async () => {
    await withFiles([["rd1/foo.ts"], ["rd2/foo/ns.ts"], ["rd3/foo/x.ts"]], async () => {
      await loader.pushDir("rd1");
      await loader.pushDir("rd2");
      await loader.pushDir("rd3");

      await expect(loader.setup()).rejects.toThrow(ConflictingNamespaceDefinitionError);
    });
  });
});
