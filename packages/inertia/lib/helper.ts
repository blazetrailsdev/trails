import type { Request } from "@blazetrails/actionpack";
import {
  ActiveSupportJSON,
  htmlSafe,
  isPresent,
  jsonEscape,
  SafeBuffer,
} from "@blazetrails/activesupport";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import type { Configuration } from "./configuration.js";
import { Devtools } from "./devtools.js";
import type { MetaTag, TagHelper } from "./meta-tag.js";
import { InertiaRails } from "./namespaces.js";
import type { Page } from "./renderer.js";

type TagBuilder = TagHelper &
  Record<"script" | "div" | "title", (...args: unknown[]) => SafeBuffer>;

interface HelperHost {
  controller: {
    _inertiaSsrHead?: SafeBuffer | null;
    _inertiaRendering?: boolean;
    _inertiaPage?: Page;
    inertiaConfiguration(): Configuration;
  };
  request: Request;
  capture(block: () => unknown): Promise<SafeBuffer | null>;
  tag(): TagBuilder;
  safeJoin(array: unknown[], sep?: string): SafeBuffer;
  contentSecurityPolicyNonce?(): string | null;
  inertiaSsrHead(): SafeBuffer | null | undefined;
  inertiaPage(): Page | undefined;
  inertiaDevtoolsTag(): SafeBuffer | null;
}

export function inertiaSsrHead(this: HelperHost): SafeBuffer | null | undefined;
export function inertiaSsrHead(
  this: HelperHost,
  block: () => unknown,
): SafeBuffer | null | undefined | Promise<SafeBuffer | null>;
export function inertiaSsrHead(
  this: HelperHost,
  block: (() => unknown) | null = null,
): SafeBuffer | null | undefined | Promise<SafeBuffer | null> {
  const head = this.controller._inertiaSsrHead;
  if (head == null && block) return this.capture(block);

  return head;
}

export function inertiaHeaders(this: HelperHost): SafeBuffer | null | undefined {
  InertiaRails.deprecator().warn(
    "`inertia_headers` is deprecated and will be removed in InertiaRails 4.0, use `inertia_ssr_head` instead.",
  );
  return this.inertiaSsrHead();
}

export function isInertiaRendering(this: HelperHost): boolean | null {
  return this.controller._inertiaRendering ?? null;
}

export function inertiaPage(this: HelperHost): Page | undefined {
  return this.controller._inertiaPage;
}

/** @missingRailsCall dig — PERMANENT */
export function inertiaMetaTags(
  this: HelperHost,
  { defaultTitle = null }: { defaultTitle?: string | SafeBuffer | null } = {},
): SafeBuffer {
  const config = this.controller.inertiaConfiguration();
  const metaTagData = ((this.inertiaSsrHead() == null &&
    this.inertiaPage()?.props?.[config.metaProp]) ||
    []) as (MetaTag | SafeBuffer | string)[];
  const attribute = config.headAttribute;

  const metaTags: unknown[] = metaTagData.map((inertiaMetaTag) => {
    if (typeof inertiaMetaTag === "string" || inertiaMetaTag instanceof SafeBuffer) {
      return inertiaMetaTag;
    }

    return inertiaMetaTag.toTag(this.tag(), { inertiaAttribute: attribute });
  });

  const head = this.inertiaSsrHead() ?? this.safeJoin(metaTags);
  if (defaultTitle != null && !String(head).includes("<title")) {
    metaTags.push(this.tag().title(defaultTitle));
  }

  return this.safeJoin(metaTags, "\n");
}

export function inertiaRoot(
  this: HelperHost,
  {
    id = null,
    page = this.inertiaPage(),
  }: { id?: string | null; page?: Page | Record<string, unknown> } = {},
): SafeBuffer {
  const config = this.controller.inertiaConfiguration();
  id ??= config.rootDomId as string;

  let root: SafeBuffer;
  if (rtest(config.useScriptElementForInitialPage)) {
    const scriptOptions: Record<string, unknown> = { "data-page": id, type: "application/json" };
    if (rbObjRespondTo(this, "contentSecurityPolicyNonce")) {
      const nonce = this.contentSecurityPolicyNonce!();
      if (isPresent(nonce)) scriptOptions.nonce = nonce;
    }

    root = this.safeJoin(
      [
        this.tag().script(
          htmlSafe(String(jsonEscape(ActiveSupportJSON.encode(page)))),
          scriptOptions,
        ),
        this.tag().div({ id }),
      ],
      "\n",
    );
  } else {
    root = this.tag().div({ id, "data-page": ActiveSupportJSON.encode(page) });
  }

  const devtoolsTag = this.inertiaDevtoolsTag();
  return devtoolsTag != null ? this.safeJoin([root, devtoolsTag], "\n") : root;
}

export function inertiaDevtoolsTag(this: HelperHost): SafeBuffer | null {
  return Devtools.recorder(this.request)?.discoveryTag() ?? null;
}

export const Helper = {
  inertiaSsrHead,
  inertiaHeaders,
  isInertiaRendering,
  inertiaPage,
  inertiaMetaTags,
  inertiaRoot,
  inertiaDevtoolsTag,
};

type HelperMethods = {
  [K in Exclude<keyof typeof Helper, "inertiaSsrHead">]: OmitThisParameter<(typeof Helper)[K]>;
} & {
  inertiaSsrHead(): SafeBuffer | null | undefined;
  inertiaSsrHead(block: () => unknown): SafeBuffer | null | undefined | Promise<SafeBuffer | null>;
};

declare module "@blazetrails/actionpack" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface BaseHelpers extends HelperMethods {}
}
