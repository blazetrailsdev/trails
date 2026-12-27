import { Mime, type MimeType, type Request } from "@blazetrails/actionpack";
import type { RackResponse } from "@blazetrails/rack";

interface ExceptionWrapper {
  rescueTemplate(): string;
  statusCode: number;
}

interface DebugExceptionsHost {
  createTemplate(
    request: Request,
    wrapper: ExceptionWrapper,
  ): {
    render(options: { template: string; layout: string | false; formats?: string[] }): unknown;
  };
  render(status: number, body: string, format: string): RackResponse;
}

export const InertiaDebugExceptions = {
  async renderForBrowserRequest(
    this: DebugExceptionsHost,
    request: Request,
    wrapper: ExceptionWrapper,
    contentType: MimeType | null = null,
  ): Promise<RackResponse> {
    const template = this.createTemplate(request, wrapper);
    const file = `rescues/${wrapper.rescueTemplate()}`;

    let body: string;
    let format: string;
    if (Mime.get("md") != null && contentType === Mime.get("md")) {
      body = String(await template.render({ template: file, layout: false, formats: [":text"] }));
      format = "text/markdown";
    } else if (request.isXhr() && !request.headers.get("X-Inertia")) {
      body = String(await template.render({ template: file, layout: false, formats: [":text"] }));
      format = "text/plain";
    } else {
      body = String(await template.render({ template: file, layout: "rescues/layout" }));
      format = "text/html";
    }

    return this.render(wrapper.statusCode, body, format);
  },
};
