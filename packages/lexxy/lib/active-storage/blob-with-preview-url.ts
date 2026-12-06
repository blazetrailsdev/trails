import { Current } from "@blazetrails/activestorage";
import { TopLevel } from "@blazetrails/activesupport";
import { rbCallSuper } from "@blazetrails/ruby-compat";

interface BlobHost {
  isPreviewable(): boolean;
  preview(transformations: Record<string, unknown>): unknown;
}

const PREVIEW_SIZE = Object.freeze([1024, 768]);

export const BlobWithPreviewUrl = {
  PREVIEW_SIZE,

  asJson(this: BlobHost, options: unknown = null): Record<string, unknown> {
    const json = rbCallSuper(this, BlobWithPreviewUrl.asJson, options) as Record<string, unknown>;

    if (this.isPreviewable()) {
      json["previewable"] = true;
      const trails = TopLevel.Trails as unknown as {
        application: {
          routes(): { urlHelpers(): { trailsRepresentationPath(...a: unknown[]): unknown } };
        };
      };
      json["url"] = trails.application
        .routes()
        .urlHelpers()
        .trailsRepresentationPath(this.preview({ resizeToLimit: [...PREVIEW_SIZE] }), {
          ...(Current.urlOptions as Record<string, unknown>),
          onlyPath: true,
        });
    }

    return json;
  },
};
