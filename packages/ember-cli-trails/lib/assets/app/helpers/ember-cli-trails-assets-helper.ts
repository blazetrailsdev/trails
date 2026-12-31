import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { HTML5 } from "@blazetrails/nokogiri";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import type { App } from "../../../app.js";
import { EmberCli } from "../../../ember-cli.js";
import { NotSupportedError } from "../../errors.js";
import { Lookup } from "../../lookup.js";
import { Paths } from "../../paths.js";
import { Url } from "../../url.js";

interface HelperHost {
  safeJoin(array: unknown[], sep?: string): SafeBuffer;
  isDevServer: typeof isDevServer;
  devServerEmberScriptTags: typeof devServerEmberScriptTags;
  classicEmberScriptTags: typeof classicEmberScriptTags;
  mountAsset: typeof mountAsset;
  viteEmberScriptTags: typeof viteEmberScriptTags;
  viteStartupTags: typeof viteStartupTags;
}

export async function includeEmberScriptTags(
  this: HelperHost,
  name: string,
  { prepend = "" }: { prepend?: string } = {},
): Promise<SafeBuffer | null> {
  const app = EmberCli.get(name);
  await app.build();

  if (this.isDevServer(app)) {
    return this.devServerEmberScriptTags(app);
  } else {
    const paths = new Paths(app);

    if (await paths.isVite()) {
      return this.viteEmberScriptTags(paths, prepend);
    } else {
      return this.classicEmberScriptTags(app, prepend);
    }
  }
}

export async function includeEmberStylesheetTags(
  this: HelperHost,
  name: string,
  { prepend = "" }: { prepend?: string } = {},
): Promise<SafeBuffer | null> {
  const app = EmberCli.get(name);
  await app.build();

  const paths = new Paths(app);

  if (this.isDevServer(app) || (await paths.isVite())) {
    throw new NotSupportedError(`\`includeEmberStylesheetTags\` does not support Vite-based
applications (\`ember-cli >= 6.8\`).

\`includeEmberScriptTags\` already emits their stylesheet tags,
so remove this call.
`);
  }

  const assets = new Lookup(app);

  return (await assets.stylesheetAssets())
    .map((src) => this.mountAsset(src, prepend))
    .map((src) => htmlSafe(`<link rel="stylesheet" href="${src}">`))
    .reduce<SafeBuffer | null>((tags, tag) => (tags == null ? tag : tags.concat(tag)), null);
}

/** @internal */
export function isDevServer(this: unknown, app: App): boolean {
  return rbObjRespondTo(app, "isDevServer") && app.isDevServer();
}

/** @internal */
export async function devServerEmberScriptTags(this: HelperHost, app: App): Promise<SafeBuffer> {
  return this.viteStartupTags(await app.devServer().indexHtml(), {
    prefix: await app.devServer().origin(),
  });
}

/** @internal */
export async function classicEmberScriptTags(
  this: HelperHost,
  app: App,
  prepend: string,
): Promise<SafeBuffer | null> {
  const assets = new Lookup(app);

  return (await assets.javascriptAssets())
    .map((src) => this.mountAsset(src, prepend))
    .map((src) => htmlSafe(`<script src="${src}"></script>`))
    .reduce<SafeBuffer | null>((tags, tag) => (tags == null ? tag : tags.concat(tag)), null);
}

/** @internal */
export function mountAsset(this: unknown, src: string, prepend: string): string {
  if (Url.isRemote(src)) {
    return src;
  } else {
    return [prepend, src].join("");
  }
}

/** @internal */
export async function viteEmberScriptTags(
  this: HelperHost,
  paths: Paths,
  prepend: string,
): Promise<SafeBuffer> {
  return this.viteStartupTags(await paths.indexHtml().read(), { prefix: chomp(prepend, "/") });
}

/** @internal */
export function viteStartupTags(
  this: HelperHost,
  html: string,
  { prefix }: { prefix: string },
): SafeBuffer {
  const document = HTML5.parse(html);

  const tags = [
    ...document.css(
      'meta[name$="/config/environment"], link[rel="stylesheet"], link[rel="modulepreload"], script',
    ),
  ].map((tag) => {
    for (const attribute of ["href", "src"]) {
      const value = tag.get(attribute);

      if (value?.startsWith("/") && !value.startsWith("//")) {
        tag.set(attribute, `${prefix}${value}`);
      }
    }
    return htmlSafe(tag.toHtml());
  });

  return this.safeJoin(tags, "\n");
}

/** @noRailsEquivalent PERMANENT */
export const EmberCliTrailsAssetsHelper = {
  includeEmberScriptTags,
  includeEmberStylesheetTags,
  isDevServer,
  devServerEmberScriptTags,
  classicEmberScriptTags,
  mountAsset,
  viteEmberScriptTags,
  viteStartupTags,
};

declare module "@blazetrails/actionpack" {
  interface BaseHelpers {
    includeEmberScriptTags: OmitThisParameter<typeof includeEmberScriptTags>;
    includeEmberStylesheetTags: OmitThisParameter<typeof includeEmberStylesheetTags>;
  }
}
