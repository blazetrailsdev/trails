import { rbModName } from "@blazetrails/ruby-compat/object";
import { ActiveRecord } from "./namespaces.js";

type DeclaringClass = { isAbstractClass(): boolean; readonly modelName: { element: string } };

type Listener = (klass: DeclaringClass, list: unknown[]) => void;

export interface FilterAttributeHandlerApp {
  config: { filterParameters: unknown[] };
}

let _sensitiveAttributeDeclarationListeners: Listener[] | null = null;

export class FilterAttributeHandler {
  static onSensitiveAttributeDeclared(block: Listener): void {
    _sensitiveAttributeDeclarationListeners ??= [];
    _sensitiveAttributeDeclarationListeners.push(block);
  }

  static sensitiveAttributeWasDeclared(klass: DeclaringClass, list: unknown[]): void {
    _sensitiveAttributeDeclarationListeners?.forEach((block) => block(klass, list));
  }

  /** @internal */
  private _app: FilterAttributeHandlerApp;
  /** @internal */
  private _attributesByClass: Map<DeclaringClass, unknown[]>;
  /** @internal */
  private _collecting: boolean;

  constructor(app: FilterAttributeHandlerApp) {
    this._app = app;
    this._attributesByClass = new Map();
    this._collecting = true;
  }

  enable(): void {
    this.installCollectingHook();

    this.applyCollectedAttributes();
    this._collecting = false;
  }

  /** @internal */
  private get app(): FilterAttributeHandlerApp {
    return this._app;
  }

  /** @internal */
  private installCollectingHook(): void {
    FilterAttributeHandler.onSensitiveAttributeDeclared((klass, list) => {
      this.attributeWasDeclared(klass, list);
    });
  }

  /** @internal */
  private attributeWasDeclared(klass: DeclaringClass, list: unknown[]): void {
    if (this.isCollecting()) {
      this.collectForLater(klass, list);
    } else {
      this.applyFilter(klass, list);
    }
  }

  /** @internal */
  private applyCollectedAttributes(): void {
    for (const [klass, list] of this._attributesByClass) {
      this.applyFilter(klass, list);
    }
  }

  /** @internal */
  private isCollecting(): boolean {
    return this._collecting;
  }

  /** @internal */
  private collectForLater(klass: DeclaringClass, list: unknown[]): void {
    if (!this._attributesByClass.has(klass)) this._attributesByClass.set(klass, []);
    this._attributesByClass.set(klass, [...this._attributesByClass.get(klass)!, ...list]);
  }

  /** @internal */
  private applyFilter(klass: DeclaringClass, list: unknown[]): void {
    for (const attribute of list) {
      if (klass.isAbstractClass() || klass === ActiveRecord.Base) continue;

      if (typeof attribute === "string") {
        const klassName = rbModName(klass) != null ? klass.modelName.element : null;
        const filter = [klassName, String(attribute)].filter((x) => x != null).join(".");
        if (!this.app.config.filterParameters.includes(filter)) {
          this.app.config.filterParameters.push(filter);
        }
      }
    }
  }
}

ActiveRecord.FilterAttributeHandler = FilterAttributeHandler;
