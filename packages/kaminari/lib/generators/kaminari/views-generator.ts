import "../../constants.kaminari-views-generator.generated.js";
import { ActiveSupportJSON, isBlank, presence } from "@blazetrails/activesupport";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { SystemCallError } from "@blazetrails/ruby-compat/errno";
import { File } from "@blazetrails/ruby-compat/file";
import { block, deleteIf } from "@blazetrails/ruby-compat/hash";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { OpenURI } from "@blazetrails/ruby-compat/open-uri";
import { SocketError } from "@blazetrails/ruby-compat/socket";
import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import type { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Struct } from "@blazetrails/ruby-compat/struct";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { URI } from "@blazetrails/ruby-compat/uri";
import type { HTTP } from "@blazetrails/ruby-compat/uri/http";
import { NamedBase } from "@blazetrails/trailties/generators";

type NetworkError = abstract new (...args: never[]) => Error;
type Blob = { path: string; sha: string; type: string };

export class ViewsGenerator extends NamedBase {
  static {
    Object.defineProperty(this, "name", { value: "Kaminari::Generators::ViewsGenerator" });
    this.sourceRoot(File.expandPath("../../../app/views/kaminari", import.meta.dirname));
    this.classOption("templateEngine", {
      type: "string",
      aliases: "-e",
      desc: 'Template engine for the views. Available options are "tse".',
    });
    this.classOption("viewsPrefix", { type: "string", desc: "Prefix for path to put views in." });
    this.methodAdded("copyOrFetch");
  }

  /** @internal */
  declare static _themes?: Theme[] | null;
  private _templateEngine?: string;

  static override async banner(): Promise<string> {
    const themes = await this.themes();
    const descriptions = await Promise.all(
      themes.map(async (t) => `        - ${t.name}\n${await t.description()}`),
    );
    return `trails g kaminari:views THEME [options]

    Copies all paginator partial templates to your application.
    You can choose a template THEME by specifying one from the list below:

        - default
            The default one.
            This one is used internally while you don't override the partials.
${descriptions.join("\n")}`;
  }

  static async themes(): Promise<Theme[]> {
    try {
      return (this._themes ??= Array.from(
        deleteIf(
          groupBy(await GitHubApiHelper.getFilesInMaster(), ([fn]) =>
            fn.slice(0, Math.max(fn.indexOf("/"), 0)),
          ) as never,
          (fn) => isBlank(fn),
        ) as unknown as Iterable<[string, [string, string][]]>,
        ([name, files]) => new Theme(name, files),
      ));
    } catch (e) {
      if (!GitHubApiHelper.NETWORK_ERRORS.some((klass) => e instanceof klass)) throw e;
      return [];
    }
  }

  async copyOrFetch(): Promise<void> {
    try {
      if (this.fileName === "default") return await this.copyDefaultViews();

      const themes = await (this.constructor as typeof ViewsGenerator).themes();
      let theme: Theme | undefined;
      if (themes.length === 0) {
        this.say("could not fetch the themes from GitHub. Please try again later.");
      } else if ((theme = themes.find((t) => t.name === this.fileName))) {
        if ((await this.downloadTemplates(theme)).length === 0) {
          this.say(
            `template_engine: ${this.templateEngine()} is not available for theme: ${this.fileName}`,
          );
        }
      } else {
        this.say(
          `no such theme: ${this.fileName}\n  available themes: ${themes.map((t) => t.name).join(", ")}`,
        );
      }
    } catch (e) {
      if (!GitHubApiHelper.NETWORK_ERRORS.some((klass) => e instanceof klass)) throw e;
      this.say(
        `could not download the templates from GitHub (${(e as Error).message}). Please try again later.`,
      );
    }
  }

  /** @internal */
  private async downloadTemplates(theme: Theme): Promise<Template[]> {
    const templates = theme.templatesFor(this.templateEngine());
    for (const template of templates) {
      this.say(`      downloading ${template.name} from kaminari_themes...`);
      await this.createFile(
        this.viewPathFor(template.name),
        await GitHubApiHelper.getContentFor(`${theme.name}/${template.name}`),
      );
    }
    return templates;
  }

  /** @internal */
  private async copyDefaultViews(): Promise<void> {
    const filenamePattern = File.join(
      (await (this.constructor as typeof ViewsGenerator).sourceRoot())!,
      `*.html.${this.templateEngine()}`,
    );
    for (const f of (await Dir.globAsync(filenamePattern)).map((f) => File.basename(f))) {
      await this.copyFile(f, this.viewPathFor(f));
    }
  }

  /** @internal */
  private viewPathFor(file: string): string {
    return ["app", "views", this.viewsPrefix(), "kaminari", File.basename(file)]
      .filter((part) => part != null)
      .join("/");
  }

  /** @internal */
  private viewsPrefix(): string | null {
    return (this.options as { viewsPrefix?: string }).viewsPrefix?.toString() ?? null;
  }

  /** @internal */
  private templateEngine(): string {
    return (this._templateEngine ??= (() => {
      const engine =
        presence(
          (this.options as { templateEngine?: string }).templateEngine?.toString().toLowerCase(),
        ) ?? "tse";

      if (["tse"].includes(engine)) {
        return engine;
      } else {
        this.say(`template_engine: ${engine} is not supported. Falling back to tse.`);
        return "tse";
      }
    })());
  }
}

await ViewsGenerator.desc("");

export class Template extends Struct.new("name", "sha") {
  declare name: string;
  declare sha: string;

  isDescription(): boolean {
    return this.name === "DESCRIPTION";
  }

  isView(): number | null {
    return /^app\/views\//.exec(this.name)?.index ?? null;
  }

  engine(): string {
    return File.extname(this.name).replace(/^\./, "");
  }
}

export class Theme {
  name: string;
  private _templates: Template[];

  constructor(name: string, templates: [string, string][]) {
    this.name = name;
    this._templates = templates.map(
      ([fn, sha]) => new Template(fn.startsWith(`${name}/`) ? fn.slice(name.length + 1) : fn, sha),
    );
  }

  async description(): Promise<string> {
    try {
      const file = this._templates.find((t) => t.isDescription());
      if (!file) return `${" ".repeat(12)}${this.name}`;
      return chomp(await GitHubApiHelper.getContentFor(`${this.name}/${file.name}`)).replace(
        /^/gm,
        " ".repeat(12),
      );
    } catch (e) {
      if (!GitHubApiHelper.NETWORK_ERRORS.some((klass) => e instanceof klass)) throw e;
      return `${" ".repeat(12)}${this.name}`;
    }
  }

  templatesFor(templateEngine: string): Template[] {
    return this._templates.filter((t) => t.engine() === templateEngine);
  }
}

const NETWORK_ERRORS: readonly NetworkError[] = Object.freeze([
  SocketError,
  SystemCallError,
  Timeout.Error,
  OpenSSL.SSL.SSLError,
  OpenURI.HTTPError,
]);

export const GitHubApiHelper = {
  NETWORK_ERRORS,

  async getFilesInMaster(): Promise<[path: string, sha: string][]> {
    const masterTreeSha = await URI.open(
      "https://api.github.com/repos/amatsuda/kaminari_themes/git/refs/heads/master",
      block(
        (json: StringIO) =>
          (ActiveSupportJSON.decode(String(json.read())) as { object: { sha: string } }).object.sha,
      ),
    );
    return (
      URI.parse(
        `https://api.github.com/repos/amatsuda/kaminari_themes/git/trees/${masterTreeSha}?recursive=1`,
      ) as HTTP
    ).open(
      block((json: StringIO) => {
        const blobs = (
          ActiveSupportJSON.decode(String(json.read())) as { tree: Blob[] }
        ).tree.filter((i) => i.type === "blob");
        return blobs.map((blob) => [blob.path, blob.sha]);
      }),
    ) as Promise<[string, string][]>;
  },

  getContentFor(path: string): Promise<string> {
    return (
      URI.parse(`https://api.github.com/repos/amatsuda/kaminari_themes/contents/${path}`) as HTTP
    ).open(
      block((json: StringIO) =>
        new TextDecoder().decode(
          Base64.decode64(
            (ActiveSupportJSON.decode(String(json.read())) as { content: string }).content,
          ),
        ),
      ),
    ) as Promise<string>;
  },
};
