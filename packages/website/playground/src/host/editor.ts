import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/typescript/register";
import "monaco-editor/languages/definitions/html/register";
import EditorWorker from "monaco-editor/editor/editor.worker?worker";

export type Marker = { line: number; column: number; message: string; warning: boolean };

Object.assign(globalThis, { MonacoEnvironment: { getWorker: () => new EditorWorker() } });

function language(path: string): string {
  if (path.endsWith(".ts")) return "typescript";
  if (path.endsWith(".tse") || path.endsWith(".html")) return "html";
  return "plaintext";
}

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
      ariaLabel: "File contents. Press Escape, then Tab, to leave the editor.",
    });
    applyTheme();
    dark.addEventListener("change", applyTheme);
    this.view.onDidChangeModelContent(() => {
      if (!this.syncing) onChange(this.view.getValue());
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
