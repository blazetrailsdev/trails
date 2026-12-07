import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/typescript/register";
import "monaco-editor/languages/definitions/html/register";
import {
  conf as htmlConf,
  language as htmlLanguage,
} from "monaco-editor/languages/definitions/html/html";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";

export type Marker = { line: number; column: number; message: string; warning: boolean };

Object.assign(globalThis, { MonacoEnvironment: { getWorker: () => new EditorWorker() } });

function language(path: string): string {
  if (path.endsWith(".ts")) return "typescript";
  if (path.endsWith(".tse")) return "tse";
  if (path.endsWith(".html")) return "html";
  return "plaintext";
}

const VOID_ELEMENTS = "area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr";

/**
 * A `.tse` view: HTML with `<% %>` / `<%= %>` tags. Its brackets know the tag
 * delimiters, so `%>` is never read as half of an HTML `<…>` pair.
 */
monaco.editor.tokenize("", "typescript");

monaco.languages.register({ id: "tse", extensions: [".tse"] });
monaco.languages.setMonarchTokensProvider("tse", htmlLanguage);
monaco.languages.setLanguageConfiguration("tse", {
  ...htmlConf,
  brackets: [
    ["<%", "%>"],
    ["<!--", "-->"],
    ["{", "}"],
    ["(", ")"],
  ],
  surroundingPairs: htmlConf.surroundingPairs?.filter((pair) => pair.open !== "<"),
});

const dark = matchMedia("(prefers-color-scheme: dark)");

function token(name: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : value;
}

function applyTheme(): void {
  const color = (name: string) => token(name).slice(1);
  monaco.editor.defineTheme("trails", {
    base: dark.matches ? "vs-dark" : "vs",
    inherit: true,
    rules: [
      { token: "", foreground: color("code-text") },
      { token: "comment", foreground: color("code-muted"), fontStyle: "italic" },
      { token: "keyword", foreground: color("accent") },
      { token: "string", foreground: color("ansi-2") },
      { token: "number", foreground: color("ansi-3") },
      { token: "type", foreground: color("ansi-6") },
      { token: "tag", foreground: color("ansi-4") },
      { token: "attribute.name", foreground: color("ansi-5") },
      { token: "attribute.value", foreground: color("ansi-2") },
      { token: "delimiter", foreground: color("code-muted") },
    ],
    colors: {
      "editor.background": token("code-bg"),
      "editor.foreground": token("code-text"),
      "editorCursor.foreground": token("caret"),
      "editorLineNumber.foreground": token("code-muted"),
      "editorLineNumber.activeForeground": token("code-text"),
      "editor.lineHighlightBackground": `${token("code-bar")}80`,
      "editor.selectionBackground": `${token("mango")}55`,
      "editorWidget.background": token("code-bar"),
      "editorWidget.border": token("code-border"),
      "editorError.foreground": token("console-error"),
      "editorWarning.foreground": token("console-system"),
    },
  });
  monaco.editor.setTheme("trails");
}

/**
 * The line that opens the block `lineNumber` closes, matched over all the text
 * before it: for a closing tag, the unmatched open tag of the same name (which
 * may span lines); else the unmatched `{`, read through Monaco's TypeScript
 * tokens so a brace in a string, comment or regex is not counted, and in a view
 * only inside `<% %>` tags. HTML comments and `<%# %>` are blanked first. The
 * TypeScript tokenizer loads lazily, so it is asked for once at module load.
 */
function openerLine(
  model: monaco.editor.ITextModel,
  lineNumber: number,
  tag: string | null,
  tse: boolean,
): number | null {
  const before = model
    .getValueInRange(new monaco.Range(1, 1, lineNumber, 1))
    .replace(/<!--[\s\S]*?-->|<%#[\s\S]*?%>/g, (comment) => comment.replace(/[^\n]/g, " "));
  let depth = 0;
  if (tag) {
    const tags = [
      ...before.matchAll(
        new RegExp(`<(/?)${tag}(?=[\\s>/]|$)(?:<%[\\s\\S]*?%>|[^>])*?(/?)>`, "gim"),
      ),
    ];
    for (const m of tags.reverse()) {
      depth += m[2] ? 0 : m[1] ? -1 : 1;
      if (depth > 0) return model.getPositionAt(m.index).lineNumber;
    }
    return null;
  }
  const code = tse
    ? before.replace(/<%=?-?([\s\S]*?)-?%>|[^\n]/g, (whole, inner: string | undefined) =>
        inner === undefined ? " " : `${" ".repeat(whole.length - inner.length - 2)}${inner}  `,
      )
    : before;
  const lines = code.split("\n");
  const tokens = monaco.editor.tokenize(code, "typescript");
  for (let line = lines.length - 1; line >= 0; line -= 1) {
    const text = lines[line];
    const lineTokens = tokens[line] ?? [];
    for (let column = text.length - 1; column >= 0; column -= 1) {
      const c = text[column];
      if (c !== "{" && c !== "}") continue;
      const token = lineTokens.findLast((t) => t.offset <= column);
      if (token && /string|comment|regexp/.test(token.type)) continue;
      depth += c === "{" ? 1 : -1;
      if (depth > 0) return line + 1;
    }
  }
  return null;
}

/**
 * The playground's editor: Monaco, one model per file so each keeps its own
 * undo history. Escape releases Tab for one press, so the keyboard can leave
 * the editor for `leave`.
 */
export class Editor {
  readonly view: monaco.editor.IStandaloneCodeEditor;
  private readonly models = new Map<string, monaco.editor.ITextModel>();
  private syncing = false;

  constructor(
    host: HTMLElement,
    onChange: (value: string) => void,
    onSave: () => void,
    leave: () => void,
  ) {
    this.view = monaco.editor.create(host, {
      automaticLayout: true,
      fontFamily: token("mono"),
      fontSize: 13,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 2,
      autoClosingBrackets: "never",
      autoClosingQuotes: "never",
      acceptSuggestionOnEnter: "off",
      ariaLabel: "File contents. Press Escape, then Tab, to leave the editor.",
    });
    applyTheme();
    dark.addEventListener("change", applyTheme);
    this.view.onDidChangeModelContent(() => {
      if (!this.syncing) onChange(this.view.getValue());
    });
    this.view.onDidChangeModelContent((e) => {
      const model = this.view.getModel();
      if (this.syncing || e.isUndoing || e.isRedoing || !model) return;
      const closer = model.getLanguageId() === "tse" ? ">" : "}";
      for (const change of e.changes) {
        if (change.text === closer) this.outdentClose(model, change.range.startLineNumber);
        else if (closer === ">" && /^\r?\n[ \t]*$/.test(change.text))
          this.indentBlock(model, change.range.startLineNumber);
      }
    });
    this.view.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, onSave);
    let released = false;
    this.view.onKeyDown((e) => {
      if (e.keyCode === monaco.KeyCode.Escape) released = true;
      else if (e.keyCode === monaco.KeyCode.Tab && released && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        released = false;
        leave();
      } else if (e.keyCode !== monaco.KeyCode.Shift) released = false;
    });
  }

  /**
   * After Enter on a `.tse` line that ends `<% … { %>` or opens an element,
   * indents the new line one level past it, whatever Monaco's enter rules made
   * of the embedded tags.
   */
  private indentBlock(model: monaco.editor.ITextModel, lineNumber: number): void {
    const opener = model.getLineContent(lineNumber);
    const opens =
      /<%.*\{\s*-?%>\s*$/.test(opener) ||
      new RegExp(
        `^\\s*<(?!(?:${VOID_ELEMENTS})\\b)([a-z][\\w-]*)\\b(?:<%.*?%>|[^>])*(?<!/)>(?!.*</\\1)\\s*$`,
        "i",
      ).test(opener);
    if (!opens || lineNumber >= model.getLineCount()) return;
    const indent = (line: string) => /^\s*/.exec(line)![0].length;
    const next = model.getLineContent(lineNumber + 1);
    const target = indent(opener) + 2;
    const current = indent(next);
    if (current === target) return;
    this.view.executeEdits("indent-block", [
      {
        range: new monaco.Range(lineNumber + 1, 1, lineNumber + 1, current + 1),
        text: " ".repeat(target),
      },
    ]);
  }

  /**
   * Monaco's advanced auto-indent reads `onEnterRules` but not a
   * `decreaseIndentPattern`, so a closing line (`}` in TypeScript, a closing tag
   * or `<% } %>` in a view) could stay at the indent Enter gave it. Typing its
   * last character puts it back at its opener's level, alike in both.
   */
  private outdentClose(model: monaco.editor.ITextModel, lineNumber: number): void {
    const text = model.getLineContent(lineNumber);
    const tse = model.getLanguageId() === "tse";
    const close = tse
      ? /^\s*(<\/([a-z][\w-]*)\s*>|<%-?\s*\}.*%>)\s*$/i.exec(text)
      : /^\s*\}/.exec(text);
    if (!close) return;
    const opener = openerLine(model, lineNumber, tse ? (close[2] ?? null) : null, tse);
    if (opener === null) return;
    const indent = (line: string) => /^\s*/.exec(line)![0].length;
    const target = indent(model.getLineContent(opener));
    const current = indent(text);
    if (current === target) return;
    this.view.executeEdits("outdent-close", [
      { range: new monaco.Range(lineNumber, 1, lineNumber, current + 1), text: " ".repeat(target) },
    ]);
  }

  /** Shows `path`, its model created or brought up to date with `source`. */
  open(path: string, source: string): void {
    const uri = monaco.Uri.file(path);
    let model = this.models.get(path);
    if (!model || model.isDisposed()) {
      model = monaco.editor.createModel(source, language(path), uri);
      this.models.set(path, model);
    } else if (model.getValue() !== source) {
      this.syncing = true;
      model.setValue(source);
      this.syncing = false;
    }
    if (this.view.getModel() !== model) this.view.setModel(model);
  }

  /** Disposes the models of files that are gone. */
  prune(paths: Iterable<string>): void {
    const keep = new Set(paths);
    for (const [path, model] of this.models) {
      if (keep.has(path) || model === this.view.getModel()) continue;
      model.dispose();
      this.models.delete(path);
    }
  }

  value(): string {
    return this.view.getValue();
  }

  mark(markers: Marker[]): void {
    const model = this.view.getModel();
    if (!model) return;
    monaco.editor.setModelMarkers(
      model,
      "trails",
      markers.map((m) => ({
        startLineNumber: m.line,
        startColumn: m.column,
        endLineNumber: m.line,
        endColumn: model.getLineMaxColumn(Math.min(m.line, model.getLineCount())),
        message: m.message,
        severity: m.warning ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
      })),
    );
  }

  goToLine(line: number): void {
    this.view.revealLineInCenter(line);
    this.view.setPosition({ lineNumber: line, column: 1 });
    this.view.focus();
  }

  focus(): void {
    this.view.focus();
  }
}
