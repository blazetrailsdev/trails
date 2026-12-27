import type { Request } from "@blazetrails/actionpack";
import { htmlSafe, type SafeBuffer } from "@blazetrails/activesupport";
import { EmberCli } from "../../ember-cli.js";
import { Capture, type CaptureBlock, type CaptureContext } from "../../html-page/capture.js";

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

  const markupCapturer = new Capture(this, block);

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
