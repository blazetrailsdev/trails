import { readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { apiPackageDirs } from "../src/lib/api-frameworks.ts";

const CHAT_PACKAGES = "examples/chat/packages";

/**
 * The TypeScript projects the site build compiles, one per package the API
 * reference documents and one per package of the chat app the playground
 * bundles: `tsc --build $(node scripts/package-projects.mjs)`. The
 * root `tsconfig.json` also holds every package's tests and `scripts/`, which
 * the site does not read and `pages.yml`'s `paths` do not list. So does
 * the project of `packages/parity`, which is left out: TypeDoc reads its `lib`.
 * `package-projects.test.ts` holds the two together.
 */
export const packageProjects = () => [
  ...apiPackageDirs()
    .filter((dir) => dir !== "parity")
    .map((dir) => `packages/${dir}`),
  ...readdirSync(new URL(`../../../${CHAT_PACKAGES}`, import.meta.url)).map(
    (dir) => `${CHAT_PACKAGES}/${dir}`,
  ),
];

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(packageProjects().join(" "));
}
