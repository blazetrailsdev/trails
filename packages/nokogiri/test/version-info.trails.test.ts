import { expect, it } from "vitest";
import { RUBY_PLATFORM, RUBY_VERSION } from "@blazetrails/ruby-compat/ruby-platform";
import { HTML5, Nokogiri } from "../lib/index.js";
import { VersionInfo, libxml2Patches, usesLibxml } from "../lib/version/info.js";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";

it("the LIBXML_* seats were verified against the installed libxml2-wasm", async () => {
  const pkg = JSON.parse(
    await getFs().readFile(
      getPath().resolve(
        import.meta.dirname,
        "../node_modules/libxml2-wasm/node_modules/libxml2-wasm/package.json",
      ),
      "utf8",
    ),
  ) as { version: string };
  expect(pkg.version).toBe("0.7.2");
});

it("VersionInfo answers for the libxml2-wasm build", () => {
  const info = VersionInfo.instance();
  expect(info.compiledLibxmlVersion().toString()).toBe("2.15.1");
  expect(info.loadedLibxmlVersion().toString()).toBe("2.15.1");
  expect(usesLibxml(">= 2.15.0")).toBe(true);
  expect(usesLibxml("< 2.15.0")).toBe(false);
});

it("LIBXML2_PATCHES lists the patches wasm/build.sh applies", async () => {
  const patches = await getFs().readdir!(
    getPath().resolve(import.meta.dirname, "../../libxml2-wasm/wasm/patches"),
  );
  expect(patches.filter((name) => name.endsWith(".patch")).sort()).toEqual(
    Nokogiri.LIBXML2_PATCHES,
  );
});

it("VERSION_INFO is VersionInfo#to_hash, without a libxslt the build does not have", () => {
  const versionInfo = Nokogiri.VERSION_INFO!;
  expect(versionInfo["nokogiri"]["version"]).toBe(Nokogiri.VERSION);
  expect(versionInfo["ruby"]["version"]).toBe(RUBY_VERSION);
  expect(versionInfo["ruby"]["platform"]).toBe(RUBY_PLATFORM());
  expect(versionInfo["libxml"]!["source"]).toBe("packaged");
  expect(versionInfo["libxml"]!["patches"]).toBe(libxml2Patches());
  expect(versionInfo["libxml"]!["compiled"]).toBe(Nokogiri.LIBXML_COMPILED_VERSION);
  expect(versionInfo["libxml"]!["loaded"]).toBe("2.15.1");
  expect(versionInfo).not.toHaveProperty("libxslt");
  expect(versionInfo["warnings"]).toEqual([]);
  expect(VersionInfo.instance().toMarkdown()).toMatch(
    /^# Nokogiri \(1\.19\.7\)\n {4}---\n {4}warnings: \[\]\n {4}nokogiri:\n {6}version: 1\.19\.7\n/,
  );
});

it("HTML5::Node#namespace answers the namespaces gumbo sets on foreign elements", () => {
  const fragment = HTML5.fragment("<svg><style></style></svg><math><mi></mi></math><p></p>");
  expect(fragment.at("style")!.namespace!.prefix).toBe("svg");
  expect(fragment.at("mi")!.namespace!.href).toBe("http://www.w3.org/1998/Math/MathML");
  expect(fragment.at("p")!.namespace).toBeNull();
  expect(fragment.at("svg")!.namespace).toBe(fragment.at("style")!.namespace);
});
