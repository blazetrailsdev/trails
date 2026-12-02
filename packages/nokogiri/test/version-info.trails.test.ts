import { expect, it } from "vitest";
import { HTML5 } from "../lib/index.js";
import { VersionInfo, libxml2Patches, usesLibxml } from "../lib/version/info.js";

it("VersionInfo answers for the libxml2-wasm build", () => {
  const info = VersionInfo.instance();
  expect(info.compiledLibxmlVersion().toString()).toBe("2.15.1");
  expect(info.loadedLibxmlVersion().toString()).toBe("2.15.1");
  expect(info.isLibxml2Precompiled()).toBe(true);
  expect(info.isJruby()).toBeNull();
  expect(libxml2Patches()).toEqual([]);
  expect(usesLibxml(">= 2.15.0")).toBe(true);
  expect(usesLibxml("< 2.15.0")).toBe(false);
});

it("HTML5::Node#namespace answers the namespaces gumbo sets on foreign elements", () => {
  const fragment = HTML5.fragment("<svg><style></style></svg><math><mi></mi></math><p></p>");
  expect(fragment.at("style")!.namespace!.prefix).toBe("svg");
  expect(fragment.at("mi")!.namespace!.href).toBe("http://www.w3.org/1998/Math/MathML");
  expect(fragment.at("p")!.namespace).toBeNull();
});
