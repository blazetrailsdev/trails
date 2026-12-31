declare module "virtual:trails-declarations" {
  const files: Record<string, string>;
  export default files;
  export const starters: Record<string, () => Promise<{ default: Record<string, string> }>>;
}

declare module "virtual:trails-type-check-url" {
  /** The type checker's module, in the main graph's chunks, so it shares their TypeScript. */
  const url: string;
  export default url;
}

declare module "virtual:trails-virtualizer-url" {
  /** The model virtualizer's module, in the main graph's chunks. */
  const url: string;
  export default url;
}

declare module "monaco-editor/languages/definitions/html/html" {
  import type { languages } from "monaco-editor/editor/editor.api";
  export const conf: languages.LanguageConfiguration;
  export const language: languages.IMonarchLanguage;
}

declare module "virtual:trails-model-macros" {
  /** Each registering package's module, in the main graph's chunks. */
  const urls: Record<string, string>;
  export default urls;
}
