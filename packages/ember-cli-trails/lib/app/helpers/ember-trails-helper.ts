import type { Request } from "@blazetrails/actionpack";
import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { EmberCli } from "../../ember-cli.js";
import type { CaptureBlock, CaptureContext } from "../../html-page/capture.js";
import { HtmlPage } from "../../html-page/html-page.js";

interface HelperHost extends CaptureContext {
  request: Request;
  render(options: { html: SafeBuffer }): unknown;
  emberMountPoint: typeof emberMountPoint;
}

export async function renderEmberApp(
  this: HelperHost,
  name: string,
  block: CaptureBlock | null = null,
): Promise<SafeBuffer> {
  await EmberCli.get(name).build();

  const markupCapturer = new HtmlPage.Capture(this, block);

  const [head, body] = await markupCapturer.capture();

  const indexHtml = await EmberCli.get(name).indexHtml({
    head,
    body,
    mountPoint: this.emberMountPoint(),
  });

  return (await this.render({ html: htmlSafe(indexHtml) })) as SafeBuffer;
}

/** @internal */
export function emberMountPoint(this: HelperHost): string | null {
  return (this.request.pathParameters["emberMountPoint"] as string | undefined) ?? null;
}

/** @noRailsEquivalent PERMANENT */
export const EmberTrailsHelper = { renderEmberApp, emberMountPoint };

declare module "@blazetrails/actionpack" {
  interface BaseHelpers {
    renderEmberApp: OmitThisParameter<typeof renderEmberApp>;
  }
}

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "ember-cli/ember": { params: { get(key: "emberApp"): string } };
  }
}
