import { Tryable, type SafeBuffer } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";

export class Renderable {
  private readonly renderable: unknown;

  constructor(renderable: unknown) {
    this.renderable = renderable;
  }

  get identifier(): string {
    return this.renderable == null ? "NilClass" : this.renderable.constructor.name;
  }

  render(
    context: unknown,
    ..._args: unknown[]
  ): string | SafeBuffer | Promise<string | SafeBuffer> {
    const renderable = this.renderable as {
      renderIn?: (context: unknown) => string | SafeBuffer | Promise<string | SafeBuffer>;
    } | null;
    try {
      return renderable!.renderIn!(context);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      if (typeof renderable?.renderIn !== "function") {
        throw new ArgumentError(
          `'${rbInspect(this.renderable)}' is not a renderable object. It must implement #render_in.`,
        );
      } else {
        throw error;
      }
    }
  }

  get format(): unknown {
    return Tryable.try(this.renderable as object, "format");
  }
}
