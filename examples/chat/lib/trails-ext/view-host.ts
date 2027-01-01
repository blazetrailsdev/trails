import type { SafeBuffer } from "@blazetrails/activesupport";
import type { TagElement } from "@blazetrails/actionview/helpers/tag-helper";
import type { LinkToOptions, UrlForTarget } from "@blazetrails/actionview/helpers/url-helper";

/** The view-context methods Chat's helpers call, typed for these modules. */
export interface ViewHost {
  tag(): Record<string, TagElement>;
  tag(name: string, options?: Record<string, unknown>): SafeBuffer;
  linkTo(
    name: unknown,
    options: LinkToOptions | UrlForTarget,
    htmlOptions: LinkToOptions | null | undefined,
    block: () => unknown,
  ): Promise<SafeBuffer>;
  linkTo(
    name?: unknown,
    options?: LinkToOptions | UrlForTarget,
    htmlOptions?: LinkToOptions | null,
    block?: () => unknown,
  ): SafeBuffer;
  buttonTo(
    name?: unknown,
    options?: unknown,
    htmlOptions?: Record<string, unknown> | null,
    block?: () => unknown,
  ): Promise<SafeBuffer>;
  imageTag(source: unknown, options?: Record<string, unknown>): SafeBuffer;
  viteImageTag(name: string, options?: Record<string, unknown>): Promise<SafeBuffer>;
  viteAssetPath(name: string): Promise<string>;
  formWith(options: Record<string, unknown>, block?: unknown): Promise<SafeBuffer> | SafeBuffer;
  render(...args: unknown[]): Promise<SafeBuffer>;
  urlFor(options: unknown): string;
  domId(record: unknown, prefix?: string): string;
  sanitize(html: unknown, options?: Record<string, unknown>): SafeBuffer;
  highlight(text: unknown, phrases: unknown, options?: Record<string, unknown>): SafeBuffer;
  pluralize(count: unknown, singular: string): string;
  numberWithDelimiter(number: unknown): string;
  concat(value: unknown): void;
  [helper: string]: unknown;
}
