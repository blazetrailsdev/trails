import { format } from "@blazetrails/ruby-compat/kernel-format";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";

export class Editor {
  private static editors: Map<string, Editor> = new Map();
  private static _current: Editor | null | false = false;

  static register(
    name: string,
    urlPattern: string,
    { aliases = [] }: { aliases?: string[] } = {},
  ): void {
    const editor = new this(urlPattern);
    this.editors.set(name, editor);
    aliases.forEach((a) => {
      this.editors.set(a, editor);
    });
  }

  static current(): Editor | null {
    if (this._current === false) {
      const editorName = ENV.TRAILS_EDITOR ?? ENV.EDITOR;
      this._current = editorName != null ? (this.editors.get(editorName) ?? null) : null;
    }
    return this._current;
  }

  static find(name: string): Editor | null {
    return this.editors.get(name) ?? null;
  }

  static reset(): void {
    this._current = false;
  }

  private urlPattern: string;

  constructor(urlPattern: string) {
    this.urlPattern = urlPattern;
  }

  urlFor(path: string, line: number): string {
    return format(this.urlPattern, path, line);
  }
}

Editor.register("atom", "atom://core/open/file?filename=%s&line=%d");
Editor.register("cursor", "cursor://file/%s:%f");
Editor.register("emacs", "emacs://open?url=file://%s&line=%d", { aliases: ["emacsclient"] });
Editor.register("idea", "idea://open?file=%s&line=%d");
Editor.register("macvim", "mvim://open?url=file://%s&line=%d", { aliases: ["mvim"] });
Editor.register("nova", "nova://open?path=%s&line=%d");
Editor.register("rubymine", "x-mine://open?file=%s&line=%d");
Editor.register("sublime", "subl://open?url=file://%s&line=%d", { aliases: ["subl"] });
Editor.register("textmate", "txmt://open?url=file://%s&line=%d", { aliases: ["mate"] });
Editor.register("vscode", "vscode://file/%s:%d", { aliases: ["code"] });
Editor.register("vscodium", "vscodium://file/%s:%d", { aliases: ["codium"] });
Editor.register("windsurf", "windsurf://file/%s:%d");
Editor.register("zed", "zed://file/%s:%d");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Editor, null, "ActiveSupport::Editor"]]);
