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
      fontSize: 13,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 2,
      theme: dark.matches ? "vs-dark" : "vs",
      ariaLabel: "File contents. Press Escape, then Tab, to leave the editor.",
    });
    dark.addEventListener("change", () => monaco.editor.setTheme(dark.matches ? "vs-dark" : "vs"));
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
