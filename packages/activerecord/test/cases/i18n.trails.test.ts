import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { I18n } from "@blazetrails/activemodel";
import "../../lib/i18n.js";
import { Base } from "../../lib/index.js";

describe("ActiveRecordI18nLoadPathTest", () => {
  let oldBackend: ReturnType<typeof I18n.backend>;

  beforeEach(() => {
    oldBackend = I18n.backend();
    I18n.setBackend(new I18n.Simple());
  });

  afterEach(() => {
    I18n.setBackend(oldBackend);
  });

  it("re-reads Active Model's and Active Record's locales after reload!", async () => {
    expect(I18n.t("errors.messages.blank")).toBe("can't be blank");
    expect(I18n.t("errors.messages.taken")).toBe("has already been taken");

    await I18n.reloadBang();

    expect(I18n.t("errors.messages.blank")).toBe("can't be blank");
    expect(I18n.t("errors.messages.taken")).toBe("has already been taken");
  });
});

describe("ActiveRecordTranslationLookupAncestorsTest", () => {
  it("stops at the STI base class", () => {
    class Topic extends Base {}
    class Reply extends Topic {}

    expect(Reply.lookupAncestors()).toEqual([Reply, Topic]);
    expect(Topic.lookupAncestors()).toEqual([Topic]);
    expect(Base.lookupAncestors()).toEqual([Base]);
  });
});
