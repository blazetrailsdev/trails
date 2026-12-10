import table from "virtual:trails/autoload";
import { TopLevel } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import { Registry } from "@blazetrails/zeitwerk";
import { stringify } from "yaml";

const spike = (globalThis as Record<string, any>).__spike;
spike.entryRuns += 1;
spike.inner = { Trails, TopLevel, Registry, stringify };

await import("./application.ts");

Trails.autoloaders.each((loader) => {
  loader.importer = (url) => {
    const thunk = table[new URL(url).pathname];
    return thunk !== undefined ? thunk() : spike.hostImport(url);
  };
});

await Trails.application!.initializeBang();
