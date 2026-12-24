import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { YAML } from "../packages/ruby-compat/lib/yaml.js";
import { localeModule, REPO_ROOT, toTree, type Tree, writeModules } from "./locale-modules.js";

export const SRC = join(REPO_ROOT, "vendor/devise-i18n/v1.16.1/rails/locales");
export const OUT = join(REPO_ROOT, "packages/devise-i18n/lib/rails/locales");

const VIRTUAL_ATTRIBUTES: Record<string, string> = {
  current_password: "currentPassword",
  password_confirmation: "passwordConfirmation",
  remember_me: "rememberMe",
};

function renameKeys(tree: Tree, rename: (key: string) => string): Tree {
  return Object.fromEntries(Object.entries(tree).map(([key, value]) => [rename(key), value]));
}

/**
 * Translates one locale file into its TS module. A key keeps its YAML spelling
 * unless trails looks it up under another: a `devise.mailer` key is its
 * template's kebab-cased file name, and a virtual attribute is camelCased.
 */
export async function translate(locale: string, source: string): Promise<string> {
  const translations = (toTree(YAML.load(source)) as Tree)[locale] as Tree;
  const attributes = (translations.activerecord as Tree).attributes as Tree;
  attributes.user = renameKeys(attributes.user as Tree, (key) => VIRTUAL_ATTRIBUTES[key] ?? key);
  const devise = translations.devise as Tree;
  devise.mailer = renameKeys(devise.mailer as Tree, (key) => key.replaceAll("_", "-"));

  return localeModule(join(OUT, `${locale}.ts`), JSON.stringify(translations));
}

/** The TS module of every locale file in `src`, by file name. */
export async function generate(src: string): Promise<Map<string, string>> {
  const modules = new Map<string, string>();
  for (const file of (await readdir(src)).sort()) {
    const locale = basename(file, ".yml");
    modules.set(`${locale}.ts`, await translate(locale, await readFile(join(src, file), "utf8")));
  }
  return modules;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeModules(OUT, await generate(SRC));
}
