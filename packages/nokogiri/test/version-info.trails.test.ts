import { describe, expect, it } from "vitest";
import { HTML5 } from "../lib/index.js";
import { VersionInfo, libxml2Patches, usesGumbo, usesLibxml } from "../lib/version/info.js";

describe("Nokogiri::VersionInfo (trails)", () => {
  const info = VersionInfo.instance();

  it("answers for the libxml2-wasm build", () => {
    expect(info.isLibxml2()).toBe(true);
    expect(info.compiledLibxmlVersion().toString()).toBe("2.15.1");
    expect(info.loadedLibxmlVersion().toString()).toBe("2.15.1");
    expect(info.isLibxml2UsingPackaged()).toBe(true);
    expect(info.isLibxml2UsingSystem()).toBe(false);
    expect(info.isLibxml2Precompiled()).toBe(true);
    expect(info.isLibxml2HasIconv()).toBe(false);
    expect(info.isLibxsltHasDatetime()).toBe(false);
    expect(info.isJruby()).toBeNull();
    expect(info.rubyMinor()).toBe("3.3");
    expect(libxml2Patches()).toEqual([]);
  });

  it("uses_libxml? checks a requirement against the loaded version", () => {
    expect(usesLibxml()).toBe(true);
    expect(usesLibxml(">= 2.15.0")).toBe(true);
    expect(usesLibxml("< 2.15.0")).toBe(false);
    expect(usesGumbo()).toBe(true);
  });
});

describe("Nokogiri::HTML5::Node#namespace (trails)", () => {
  it("answers the svg and math namespaces gumbo sets on foreign elements", () => {
    const fragment = HTML5.fragment("<svg><style></style></svg><math><mi></mi></math><p></p>");
    expect(fragment.at("style")!.namespace!.prefix).toBe("svg");
    expect(fragment.at("mi")!.namespace!.href).toBe("http://www.w3.org/1998/Math/MathML");
    expect(fragment.at("p")!.namespace).toBeNull();
  });
});
