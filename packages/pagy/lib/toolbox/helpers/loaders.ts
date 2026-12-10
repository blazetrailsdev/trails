import { nextTag, previousTag } from "./anchor-tags.js";
import { bootstrapInputNavJs } from "./bootstrap/input-nav-js.js";
import { bootstrapSeriesNavJs } from "./bootstrap/series-nav-js.js";
import { bootstrapSeriesNav } from "./bootstrap/series-nav.js";
import { bulmaInputNavJs } from "./bulma/input-nav-js.js";
import { bulmaSeriesNavJs } from "./bulma/series-nav-js.js";
import { bulmaSeriesNav } from "./bulma/series-nav.js";
import { dataHash } from "./data-hash.js";
import { headersHash } from "./headers-hash.js";
import { infoTag } from "./info-tag.js";
import { inputNavJs } from "./input-nav-js.js";
import { limitTagJs } from "./limit-tag-js.js";
import { pageUrl } from "./page-url.js";
import { seriesNavJs } from "./series-nav-js.js";
import { seriesNav } from "./series-nav.js";
import { aLambda, pageLabel } from "./support/a-lambda.js";
import { series } from "./support/series.js";
import { urlsHash } from "./urls-hash.js";

type Helper = (this: never, ...args: never[]) => unknown;
type Paths = Record<"public" | "protected", Record<string, () => Helper>>;

const aliaser = (receiver: Record<string, unknown>, paths: Paths): void => {
  for (const methods of Object.values(paths)) {
    for (const [method, path] of Object.entries(methods)) {
      const loaderName = `_pagyLoaderFor${method[0].toUpperCase()}${method.slice(1)}`;
      const loader = {
        [loaderName](this: object, ...args: unknown[]): unknown {
          return (path() as unknown as (...a: unknown[]) => unknown).apply(this, args);
        },
      }[loaderName];
      Object.defineProperty(receiver, loaderName, {
        value: loader,
        enumerable: true,
        writable: true,
        configurable: true,
      });
      receiver[method] = receiver[loaderName];
    }
  }
};

export interface HelperLoader {
  pageUrl: typeof pageUrl;
  dataHash: typeof dataHash;
  headersHash: typeof headersHash;
  urlsHash: typeof urlsHash;
  nextTag: typeof nextTag;
  /** @internal */
  series: typeof series;
  /** @internal */
  pageLabel: typeof pageLabel;
  /** @internal */
  aLambda: typeof aLambda;
}

export const HelperLoader = {} as HelperLoader;

aliaser(HelperLoader as unknown as Record<string, unknown>, {
  public: {
    pageUrl: () => pageUrl,
    dataHash: () => dataHash,
    headersHash: () => headersHash,
    urlsHash: () => urlsHash,
    nextTag: () => nextTag,
  },
  protected: {
    series: () => series,
    pageLabel: () => pageLabel,
    aLambda: () => aLambda,
  },
});

export interface NumericHelperLoader {
  previousTag: typeof previousTag;
  inputNavJs: typeof inputNavJs;
  infoTag: typeof infoTag;
  limitTagJs: typeof limitTagJs;
  seriesNav: typeof seriesNav;
  seriesNavJs: typeof seriesNavJs;
  /** @internal */
  bootstrapSeriesNav: typeof bootstrapSeriesNav;
  /** @internal */
  bootstrapSeriesNavJs: typeof bootstrapSeriesNavJs;
  /** @internal */
  bootstrapInputNavJs: typeof bootstrapInputNavJs;
  /** @internal */
  bulmaSeriesNav: typeof bulmaSeriesNav;
  /** @internal */
  bulmaSeriesNavJs: typeof bulmaSeriesNavJs;
  /** @internal */
  bulmaInputNavJs: typeof bulmaInputNavJs;
}

export const NumericHelperLoader = {} as NumericHelperLoader;

aliaser(NumericHelperLoader as unknown as Record<string, unknown>, {
  public: {
    previousTag: () => previousTag,
    inputNavJs: () => inputNavJs,
    infoTag: () => infoTag,
    limitTagJs: () => limitTagJs,
    seriesNav: () => seriesNav,
    seriesNavJs: () => seriesNavJs,
  },
  protected: {
    bootstrapSeriesNav: () => bootstrapSeriesNav,
    bootstrapSeriesNavJs: () => bootstrapSeriesNavJs,
    bootstrapInputNavJs: () => bootstrapInputNavJs,
    bulmaSeriesNav: () => bulmaSeriesNav,
    bulmaSeriesNavJs: () => bulmaSeriesNavJs,
    bulmaInputNavJs: () => bulmaInputNavJs,
  },
});
