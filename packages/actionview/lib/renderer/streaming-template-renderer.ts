import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { I18n, Notifications, type SafeBuffer } from "@blazetrails/activesupport";
import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { excBacktrace } from "@blazetrails/ruby-compat/backtrace-location";
import { rbObjClassname, rbObjRespondTo, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { StreamingBuffer } from "../buffers.js";
import { StreamingFlow } from "../flows.js";
import { Base } from "../base.js";
import { TemplateRenderer } from "./template-renderer.js";
import type {
  RenderableTemplate,
  RenderedTemplate,
  RenderOptions,
  ViewContext,
} from "./abstract-renderer.js";

type Buffer = (chunk: string) => void;

/** @internal */
export class Body {
  /** @internal */
  private readonly start: (buffer: Buffer) => Promise<void>;

  constructor(start: (buffer: Buffer) => Promise<void>) {
    this.start = start;
  }

  async each(block: Buffer): Promise<this> {
    try {
      await this.start(block);
    } catch (exception) {
      if (throwDataP(exception)) throw exception;
      this.logError(exception as Error);
      block(Base.streamingCompletionOnException);
    }
    return this;
  }

  async body(): Promise<string> {
    let buffer = "";
    await this.each((part) => {
      buffer += part;
    });
    return buffer;
  }

  /** @internal */
  private logError(exception: Error & { annotatedSourceCode?(): unknown }): void {
    const logger = Base.logger as { fatal(message: string): unknown } | null;
    if (logger == null) return;

    let message = `\n${rbObjClassname(exception)} (${exception.message}):\n`;
    if (rbObjRespondTo(exception, "annotatedSourceCode")) {
      message += rbObjAsString(exception.annotatedSourceCode!());
    }
    message += "  " + excBacktrace(exception)!.join("\n  ");
    logger.fatal(`${message}\n\n`);
  }
}

/** @internal */
export class StreamingTemplateRenderer extends TemplateRenderer<
  Promise<Body | (string | SafeBuffer | Uint8Array | null)[]>
> {
  /** @internal */
  protected override async renderTemplate(
    view: ViewContext & ConstructorParameters<typeof StreamingFlow>[0],
    template: RenderableTemplate,
    layoutName: RenderOptions["layout"] = null,
    locals: Record<string, unknown> = {},
  ): Promise<Body | (string | SafeBuffer | Uint8Array | null)[]> {
    if (!template.supportsStreaming?.()) {
      const rendered = await super.renderTemplate(view, template, layoutName, locals);
      return [(rendered as unknown as RenderedTemplate).body];
    }

    locals ??= {};
    const layout = this.findLayout(layoutName, Object.keys(locals), [this.formats[0] as string]);

    return new Body((buffer) => this.delayedRender(buffer, template, layout, view, locals));
  }

  /** @internal */
  private async delayedRender(
    buffer: Buffer,
    template: RenderableTemplate,
    layout: RenderableTemplate | null,
    view: ViewContext & ConstructorParameters<typeof StreamingFlow>[0],
    locals: Record<string, unknown>,
  ): Promise<void> {
    const output = new StreamingBuffer(buffer);
    const yielder = (...name: Parameters<ViewContext["_layoutFor"]>) => view._layoutFor(...name);

    await Notifications.instrument(
      "render_template.action_view",
      {
        identifier: template.identifier,
        layout: layout && layout.virtualPath,
        locals,
      },
      async () => {
        const outerConfig = I18n.config();
        const fiber = new Fiber(async () => {
          I18n.setConfig(outerConfig);
          if (layout) {
            await layout.render(view, locals, output, {}, yielder);
          } else {
            output.safeConcat(await view._layoutFor());
          }
        });

        view.viewFlow = new StreamingFlow(view, fiber);

        await fiber.resume();

        if (fiber.isAlive()) {
          const content = await template.render(view, locals, null, {}, yielder);

          view.viewFlow.set("layout", content);

          while (fiber.isAlive()) await fiber.resume();
        }
      },
    );
  }
}
