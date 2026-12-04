export interface Gizmo {
  id: number;
  name: string;
}

interface Collector {
  html(block: () => void): void;
  json(block?: () => void): void;
}

export class GizmosController {
  declare gizmo: Gizmo;
  declare gizmos: Gizmo[];
  declare render: {
    <J>(options: { json?: J; html?: string; status?: string | number }): void;
    (template: string): void;
    (options: { action: string; status?: string | number }): void;
    (template: string, options: { status?: string | number }): void;
  };
  declare redirectTo: (url: string, options?: { status?: string | number }) => void;
  declare respondTo: (block: (format: Collector) => void) => void;

  create(): void {
    const gizmo: Gizmo = { id: 1, name: "gizmo" };
    this.respondTo((format) => {
      format.html(() => this.redirectTo("/gizmos/1"));
      format.json(() => this.render({ json: gizmo, status: ":created" }));
    });
  }

  update(): void {
    this.respondTo((format) => {
      format.html(() => this.render({ html: "<p>bad</p>", status: ":unprocessable_content" }));
      format.json(() => this.render({ action: ":show" }));
    });
  }

  show(): void {}

  edit(): void {
    this.respondTo((format) => {
      format.json(() => this.render({ action: ":show", status: ":unprocessable_entity" }));
    });
  }

  new(): void {
    this.render("show", { status: 201 });
  }

  destroy(): void {
    this.respondTo((format) => {
      format.html(() => this.redirectTo("/gizmos"));
      format.json();
    });
  }
}
