import * as I18n from "@blazetrails/i18n";
import {
  Headers,
  Rack,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { sortBy } from "@blazetrails/ruby-compat/enumerable";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { toF } from "@blazetrails/ruby-compat/numeric";
import { rbObjAsString, rbProcCall } from "@blazetrails/ruby-compat/object";
import { casecmp } from "@blazetrails/ruby-compat/string/case-mapping";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { Thread } from "@blazetrails/ruby-compat/thread";

const HEADERS_KLASS = Headers;

export class Locale {
  /** @internal */
  private _app: RackApp;

  constructor(app: RackApp) {
    this._app = app;
  }

  /** @inventedArm fork — PERMANENT */
  async call(env: RackEnv): Promise<RackResponse> {
    return Thread.forkVariable(":i18n_config", async () => {
      I18n.setConfig(rbObjDup(I18n.config()));
      const localeToRestore = I18n.locale();
      try {
        let locale: unknown = this.userPreferredLocale(
          env["HTTP_ACCEPT_LANGUAGE"] as string | null,
        );
        locale ??= I18n.defaultLocale();

        I18n.setLocale(String(locale));
        env["rack.locale"] = String(locale);
        // eslint-disable-next-line prefer-const -- `headers` is reassigned
        let [status, headers, body] = (await rbProcCall(this._app, env)) as [
          number,
          Headers,
          RackBody,
        ];
        headers = new HEADERS_KLASS().merge(headers);

        if (headers.get("Content-Language") == null) {
          headers.set("Content-Language", String(locale));
        }

        return [status, headers, body];
      } finally {
        I18n.setLocale(localeToRestore);
      }
    });
  }

  /** @internal */
  protected userPreferredLocale(header: string | null | undefined): string | null {
    if (header == null) return null;

    const locales = sortBy(
      stringSplit(header.replace(/\s+/g, ""), ",")
        .map((languageTag): [string | null, number] => {
          const [locale = null, q] = stringSplit(languageTag, /;q=/i);
          const quality = q != null ? Number(toF(q)) : 1.0;
          return [locale, quality];
        })
        .filter(([locale, quality]) => !(locale === "*" || quality === 0)),
      ([, quality]) => quality,
    ).map(([locale]) => locale);

    if (locales.length === 0) return null;

    if (I18n.enforceAvailableLocales()) {
      const locale = [...locales]
        .reverse()
        .find((locale) => I18n.availableLocales().some((al) => this.isMatch(al, locale)));
      let matchedLocale: string | null = null;
      if (locale != null)
        matchedLocale = I18n.availableLocales().find((al) => this.isMatch(al, locale)) ?? null;
      if (locale == null && matchedLocale == null) {
        matchedLocale =
          [...locales]
            .reverse()
            .find((locale) =>
              I18n.availableLocales().some((al) => this.isVariantMatch(al, locale)),
            ) ?? null;
        if (matchedLocale != null) matchedLocale = matchedLocale.slice(0, 2);
      }
      return matchedLocale;
    } else {
      return locales.at(-1) ?? null;
    }
  }

  /** @internal */
  protected isMatch(s1: unknown, s2: unknown): boolean {
    return casecmp(rbObjAsString(s1), rbObjAsString(s2)) === 0;
  }

  /** @internal */
  protected isVariantMatch(s1: unknown, s2: string | null): boolean {
    return casecmp(rbObjAsString(s1), s2!.slice(0, 2)) === 0;
  }
}

Rack.Locale = Locale;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    Locale?: typeof Locale;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Locale, null, "Rack::Locale"]]);
