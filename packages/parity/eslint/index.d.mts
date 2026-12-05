import type { ESLint } from "eslint";
import type { ParityConfig } from "../lib/config.js";

export function configureParityPlugin(parityConfig: ParityConfig, rootDir: string): void;
export function railsFileStructureManifestAvailable(manifestPath?: string): boolean;
export function railsTestNamesManifestAvailable(): boolean;
export const noRubyCompatReimplementationFiles: string[];
export const noRubyCompatReimplementationIgnores: string[];
export const sweptFilesInsideUnsweptTrees: string[];

declare const plugin: ESLint.Plugin;
export default plugin;
