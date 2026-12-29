#!/usr/bin/env node
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PACKAGE = path.resolve(import.meta.dirname, "..");
const SOURCE = path.resolve(PACKAGE, "../../vendor/ruby-saml/v1.18.1/lib/schemas");
const SETS = {
  "lib/ruby-saml/schemas": {
    oasis: ["saml-schema-protocol-2.0.xsd", "saml-schema-assertion-2.0.xsd"],
    w3c: ["xmldsig-core-schema.xsd", "xenc-schema.xsd"],
  },
  "test/fixtures/schemas": {
    oasis: ["saml-schema-metadata-2.0.xsd", "saml-schema-assertion-2.0.xsd"],
    w3c: ["xml.xsd", "xmldsig-core-schema.xsd", "xenc-schema.xsd"],
  },
};

const minify = (xsd) =>
  `${xsd
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\s+/g, " ")
    .replace(/> </g, "><")
    .trim()}\n`;

for (const [directory, { oasis, w3c }] of Object.entries(SETS)) {
  const target = path.join(PACKAGE, directory);
  await mkdir(target, { recursive: true });
  for (const name of oasis) {
    await writeFile(path.join(target, name), await readFile(path.join(SOURCE, name)));
  }
  for (const name of w3c) {
    const xsd = await readFile(path.join(SOURCE, name), "utf8");
    await writeFile(path.join(target, name), minify(xsd));
  }
}
