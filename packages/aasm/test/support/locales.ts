import * as I18n from "@blazetrails/i18n";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll } from "vitest";

export function useTranslations(...names: string[]): void {
  const paths = names.map((name) => fileURLToPath(new URL(`../${name}.yml`, import.meta.url)));

  beforeAll(async () => {
    I18n.registerFileReader((filename) => readFile(filename, "utf8"));
    I18n.config().enforceAvailableLocales = false;
    I18n.loadPath().push(...paths);
    await I18n.preloadTranslationFiles();
    await I18n.reloadBang();
  });

  afterAll(async () => {
    const loadPath = I18n.loadPath();
    for (const path of paths) loadPath.splice(loadPath.indexOf(path), 1);
    await I18n.reloadBang();
  });
}
