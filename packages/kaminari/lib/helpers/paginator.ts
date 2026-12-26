import type { Context } from "@blazetrails/actionview/context";
import { OutputBuffer } from "@blazetrails/actionview/buffers";
import {
  IsolatedExecutionState,
  presence,
  type Included,
  type SafeBuffer,
} from "@blazetrails/activesupport";
import { Comparable } from "@blazetrails/ruby-compat/comparable";
import { toEnum, type Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { include } from "@blazetrails/ruby-compat/include";
import { methodMissingPrototype } from "@blazetrails/ruby-compat/method-missing-proxy";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbFSend, rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Range } from "@blazetrails/ruby-compat/range";
import { Kaminari } from "../namespaces.js";
import {
  FirstPage,
  Gap,
  LastPage,
  type Locals,
  NextPage,
  Page,
  PrevPage,
  Tag,
  type TagOptions,
  type Template,
} from "./tags.js";

type WindowOptions = {
  window: number;
  left: number;
  right: number;
  totalPages: number;
  currentPage: number | PageProxy;
} & Locals;

export interface PaginatorOptions extends TagOptions {
  window?: number | null;
  outerWindow?: number;
  left?: number;
  right?: number;
  innerWindow?: number;
}

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface Paginator extends Pick<Context, "outputBuffer"> {}
export class Paginator extends Tag {
  private _windowOptions: WindowOptions;
  private _last: Tag | null;

  constructor(
    template: Template,
    {
      window = null,
      outerWindow = Kaminari.config().outerWindow,
      left = Kaminari.config().left,
      right = Kaminari.config().right,
      innerWindow = Kaminari.config().window,
      ...options
    }: PaginatorOptions = {},
  ) {
    super(template, options);

    this._windowOptions = {
      window: window ?? innerWindow,
      left: left === 0 ? outerWindow : left,
      right: right === 0 ? outerWindow : right,
    } as WindowOptions;

    this._last = null;
    this._urlCache = {};
    this._partialCache = {};
    Object.assign(this._windowOptions, this._options);
    this._windowOptions.currentPage = this._options.currentPage = new PageProxy(
      this._windowOptions,
      this._options.currentPage as number,
      null,
    );

    this.outputBuffer = new OutputBuffer();
  }

  async render(block: (this: this) => unknown): Promise<OutputBuffer | null> {
    if ((this._options.totalPages as number) > 1) {
      const outputBuffer = this._template.outputBuffer;
      this._template.outputBuffer = this.outputBuffer;
      try {
        await block.call(this);
      } finally {
        this._template.outputBuffer = outputBuffer;
      }
    }

    return presence(this.outputBuffer);
  }

  eachRelevantPage(): Enumerator<PageProxy>;
  eachRelevantPage(block: (page: PageProxy) => unknown): Promise<number[]>;
  eachRelevantPage(
    block?: (page: PageProxy) => unknown,
  ): Enumerator<PageProxy> | Promise<number[]> {
    if (!block) return toEnum<PageProxy>(this, "eachRelevantPage");

    return (async () => {
      const relevantPages = this.relevantPages(this._windowOptions);
      for (const page of relevantPages) {
        await block(new PageProxy(this._windowOptions, page, this._last));
      }
      return relevantPages;
    })();
  }

  declare eachPage: Paginator["eachRelevantPage"];

  /** @internal */
  private relevantPages(options: WindowOptions): number[] {
    const currentPage = Number(toI(options.currentPage));
    const leftWindowPlusOne = new Range(1, options.left + 1);
    const rightWindowPlusOne = new Range(options.totalPages - options.right, options.totalPages);
    const insideWindowPlusEachSides = new Range(
      currentPage - options.window - 1,
      currentPage + options.window + 1,
    );

    return [
      ...new Set([
        ...leftWindowPlusOne.toA(),
        ...insideWindowPlusEachSides.toA(),
        ...rightWindowPlusOne.toA(),
      ]),
    ]
      .sort((a, b) => a - b)
      .filter((x) => !(x < 1 || x > options.totalPages));
  }

  pageTag(page: unknown): Page {
    return (this._last = new Page(this._template, {
      paramName: this._paramName,
      theme: this._theme,
      viewsPrefix: this._viewsPrefix,
      internalParams: this._params,
      internalUrlCache: this._urlCache,
      internalPartialCache: this._partialCache,
      ...this._options,
      page,
    }));
  }

  /** @noRailsEquivalent PERMANENT */
  declare firstPageTag: () => FirstPage;
  /** @noRailsEquivalent PERMANENT */
  declare prevPageTag: () => PrevPage;
  /** @noRailsEquivalent PERMANENT */
  declare nextPageTag: () => NextPage;
  /** @noRailsEquivalent PERMANENT */
  declare lastPageTag: () => LastPage;
  /** @noRailsEquivalent PERMANENT */
  declare gapTag: () => Gap;

  static {
    for (const [tag, klass] of Object.entries({
      firstPage: FirstPage,
      prevPage: PrevPage,
      nextPage: NextPage,
      lastPage: LastPage,
      gap: Gap,
    })) {
      Object.defineProperty(this.prototype, `${tag}Tag`, {
        value(this: Paginator): Tag {
          return (this._last = new klass(this._template, {
            paramName: this._paramName,
            theme: this._theme,
            viewsPrefix: this._viewsPrefix,
            internalParams: this._params,
            internalUrlCache: this._urlCache,
            internalPartialCache: this._partialCache,
            ...this._options,
          }));
        },
        writable: true,
        configurable: true,
      });
    }
    this.prototype.eachPage = this.prototype.eachRelevantPage;
  }

  /** @inventedArm fork — PERMANENT */
  override toString(): Promise<string | SafeBuffer | null> {
    return IsolatedExecutionState.fork("kaminari_rendering", async () => {
      IsolatedExecutionState.set("kaminari_rendering", true);
      try {
        return await super.toString({ ...this._windowOptions, paginator: this });
      } finally {
        IsolatedExecutionState.set("kaminari_rendering", false);
      }
    });
  }

  /** @internal */
  methodMissing(
    name: string,
    ...args: unknown[] | [...unknown[], (...args: unknown[]) => unknown]
  ): unknown {
    if (rbObjRespondTo(this._template, name)) return rbFSend(this._template, name, ...args);
    throw new NoMethodError(
      `undefined method '${name}' for an instance of ${rbObjClassname(this)}`,
    );
  }
}

methodMissingPrototype(Paginator, {
  delegate: (paginator) => (paginator as unknown as { _template: object })._template,
});

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
export interface PageProxy extends Included<typeof Comparable> {}
export class PageProxy {
  static {
    include(this, Comparable);
  }

  private _page: number;
  private _currentPage: number | PageProxy;
  private _totalPages: number;
  private _left: number;
  private _right: number;
  private _window: number;
  private _wasTruncated: boolean;

  constructor(options: Partial<WindowOptions>, page: number, last: Tag | null) {
    this._page = page;
    this._currentPage = options.currentPage!;
    this._totalPages = options.totalPages!;
    this._left = options.left!;
    this._right = options.right!;
    this._window = options.window!;
    this._wasTruncated = last instanceof Gap;
  }

  number(): number {
    return this._page;
  }

  isCurrent(): boolean {
    return this._page === toI(this._currentPage);
  }

  isFirst(): boolean {
    return this._page === 1;
  }

  isLast(): boolean {
    return this._page === this._totalPages;
  }

  isPrev(): boolean {
    return this._page === Number(toI(this._currentPage)) - 1;
  }

  isNext(): boolean {
    return this._page === Number(toI(this._currentPage)) + 1;
  }

  rel(): "next" | "prev" | null {
    if (this.isNext()) {
      return "next";
    } else if (this.isPrev()) {
      return "prev";
    }
    return null;
  }

  isLeftOuter(): boolean {
    return this._page <= this._left;
  }

  isRightOuter(): boolean {
    return this._totalPages - this._page < this._right;
  }

  isInsideWindow(): boolean {
    return Math.abs(Number(toI(this._currentPage)) - this._page) <= this._window;
  }

  isSingleGap(): boolean {
    const currentPage = Number(toI(this._currentPage));
    return (
      (this._page === currentPage - this._window - 1 && this._page === this._left + 1) ||
      (this._page === currentPage + this._window + 1 &&
        this._page === this._totalPages - this._right)
    );
  }

  isOutOfRange(): boolean {
    return this._page > this._totalPages;
  }

  wasTruncated(): boolean {
    return this._wasTruncated;
  }

  isDisplayTag(): boolean {
    return this.isLeftOuter() || this.isRightOuter() || this.isInsideWindow() || this.isSingleGap();
  }

  toI(): number {
    return this.number();
  }

  toString(): string {
    return String(this.number());
  }

  plus(other: unknown): number {
    return this.toI() + Number(toI(other));
  }

  minus(other: unknown): number {
    return this.toI() - Number(toI(other));
  }

  /** @noRailsEquivalent PERMANENT */
  compareTo(other: unknown): number {
    return Math.sign(this.toI() - Number(toI(other)));
  }
}
