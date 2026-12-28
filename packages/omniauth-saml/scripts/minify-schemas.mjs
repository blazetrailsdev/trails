#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PACKAGE = path.resolve(import.meta.dirname, "..");
const SOURCE = path.resolve(PACKAGE, "../../vendor/ruby-saml/v1.18.1/lib/schemas");
const SHARED = ["saml-schema-assertion-2.0.xsd", "xmldsig-core-schema.xsd", "xenc-schema.xsd"];
const SETS = {
  "lib/ruby-saml/schemas": ["saml-schema-protocol-2.0.xsd", ...SHARED],
  "test/fixtures/schemas": ["saml-schema-metadata-2.0.xsd", "xml.xsd", ...SHARED],
};

const minify = (xsd) =>
  `${xsd
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .replace(/> </g, "><")
    .trim()}\n`;

for (const [directory, names] of Object.entries(SETS)) {
  await mkdir(path.join(PACKAGE, directory), { recursive: true });
  for (const name of names) {
    const xsd = await readFile(path.join(SOURCE, name), "utf8");
    await writeFile(path.join(PACKAGE, directory, name), minify(xsd));
  }
}
