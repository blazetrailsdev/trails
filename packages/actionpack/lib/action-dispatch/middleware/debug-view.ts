import { File } from "@blazetrails/ruby-compat/file";
import { rbInspect, rbObjIvarGet, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { PP } from "@blazetrails/ruby-compat/pp";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Editor, isPresent } from "@blazetrails/activesupport";
import { Base, LookupContext, type TemplateError } from "@blazetrails/actionview";
import {
  BadRequest,
  type MissingExactTemplate,
  type RoutingError,
} from "../../action-controller/metal/exceptions.js";
import type { Request } from "../http/request.js";
import type { RoutesInspector } from "../routing/inspector.js";
import type { ExceptionWrapper } from "./exception-wrapper.js";
import { ActionDispatch } from "../../namespaces.js";

export class DebugView extends Base {
  static readonly RESCUES_TEMPLATE_PATHS: readonly string[] = [
    File.expandPath("templates", import.meta.dirname),
  ];

  constructor(assigns: Record<string, unknown>) {
    const paths = DebugView.RESCUES_TEMPLATE_PATHS.slice();
    const lookupContext = new LookupContext(paths);
    super(lookupContext, assigns, null);
  }

  override compiledMethodContainer(): typeof DebugView {
    return this.constructor as typeof DebugView;
  }

  /** @inventedArm if — PERMANENT */
  debugParams(params: Record<string, unknown>): string {
    const cleanParams = { ...params };
    delete cleanParams["action"];
    delete cleanParams["controller"];

    if (Object.keys(cleanParams).length === 0) {
      return "None";
    }
    const out = new StringIO();
    if (PP.pp(cleanParams, out, 200) instanceof Promise) {
      throw new TypeError("debug_params needs a synchronous pretty_print");
    }
    return out.string();
  }

  debugHeaders(headers: Record<string, unknown> | null | undefined): string {
    if (isPresent(headers)) {
      return rbInspect(headers).replace(/,/g, ",\n");
    }
    return "None";
  }

  debugHash(object: { toHash?: () => unknown } | Record<string, unknown>): string {
    const hash =
      typeof (object as { toHash?: () => unknown }).toHash === "function"
        ? (object as { toHash: () => unknown }).toHash()
        : object;
    const entries =
      hash instanceof Map
        ? [...(hash as Map<unknown, unknown>)]
        : Object.entries(hash as Record<string, unknown>);
    return entries
      .sort(([a], [b]) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0))
      .map(([k, v]) => {
        let valueInspected: string;
        try {
          valueInspected = rbInspect(v);
        } catch (e) {
          valueInspected = (e as Error).message;
        }
        return `${String(k)}: ${valueInspected}`;
      })
      .join("\n");
  }

  override render(...args: Parameters<Base["render"]>): ReturnType<Base["render"]> {
    const logger = Base.logger;

    if (rtest(logger) && rbObjRespondTo(logger, "silence")) {
      return logger.silence(undefined, () => super.render(...args))!;
    } else {
      return super.render(...args);
    }
  }

  editorUrl(
    location: { lineno: number; absolutePath(): string | null | void } | null | undefined,
    { line = null }: { line?: number | null } = {},
  ): string | null | undefined {
    const editor = Editor.current();
    if (editor != null) {
      line ??= location?.lineno ?? null;
      const absolutePath = location?.absolutePath();

      if (absolutePath && line && File.isExist(absolutePath)) {
        return editor.urlFor(absolutePath, line);
      }
    }
  }

  isProtectAgainstForgery(): boolean {
    return false;
  }

  isParamsValid(): unknown {
    try {
      return (rbObjIvarGet(this, "@request") as { parameters: unknown }).parameters;
    } catch (e) {
      if (e instanceof BadRequest) return false;
      throw e;
    }
  }
}

ActionDispatch.DebugView = DebugView;

/** @noRailsEquivalent PERMANENT */
export interface DebugViewAssigns
  extends
    Pick<DebugView, "debugParams" | "debugHeaders" | "debugHash" | "editorUrl" | "isParamsValid">,
    Pick<ExceptionWrapper, "traces" | "sourceExtracts"> {
  request: Request & {
    constructor: typeof Request;
    parameters: { controller?: string; action?: string };
  };
  controller: null;
  _response?: { headers: Record<string, unknown> };
  exceptionWrapper: ExceptionWrapper;
  exception: Error;
  showSourceIdx: ReturnType<ExceptionWrapper["sourceToShowId"]>;
  traceToShow: ReturnType<ExceptionWrapper["traceToShow"]>;
  routesInspector: RoutesInspector | null;
  exceptionMessageForCopy: string;
}

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    rescues: DebugViewAssigns;
    "rescues/blocked_host": { controller: null; hosts: string[] };
    "rescues/missing_exact_template": DebugViewAssigns & { exception: MissingExactTemplate };
    "rescues/routing_error": DebugViewAssigns & { exception: RoutingError };
    "rescues/template_error": DebugViewAssigns & { exception: TemplateError };
    routes: { controller: null };
  }
}
