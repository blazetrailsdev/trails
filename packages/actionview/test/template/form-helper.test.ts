import type { TimeZone } from "@blazetrails/activesupport";
import "../support/abstract-unit.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ActionController, RouteSet } from "@blazetrails/actionpack";
import { Conversion, ModelName, Naming, Translation } from "@blazetrails/activemodel";
import {
  BigDecimal,
  HashWithIndifferentAccess,
  I18n,
  extend,
  isBlank,
  htmlSafe,
  humanize,
  isHtmlSafe,
  isPlainObject,
  isPresent,
  setZone,
  zone,
  with as with_,
} from "@blazetrails/activesupport";
import {
  Mock,
  assertMock,
  expectCalledWith,
  stub,
} from "@blazetrails/activesupport/testing/method-call-assertions";
import {
  assertEqual,
  assertPredicate,
  assertNotIncludes,
  assertRaises,
} from "@blazetrails/activesupport/testing/assertions";
import { Date as RubyDate, DateTime } from "@blazetrails/date";
import {
  ArgumentError,
  Hash,
  NoMethodError,
  NotImplementedError,
  Range,
  Struct,
  include,
  publicInstanceMethods,
  rbObjSingletonClass,
  TopLevel,
  constSet,
  rbObjIvarSet,
} from "@blazetrails/ruby-compat";

import { Base } from "../../lib/base.js";
import type { UrlForTarget } from "../../lib/helpers/url-helper.js";
import { LookupContext } from "../../lib/lookup-context.js";
import { Template } from "../../lib/template.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import { FixtureResolver } from "../../lib/testing/resolvers.js";
import {
  FormBuilder,
  formWithGeneratesIds,
  setFormWithGeneratesIds,
  multipleFileFieldIncludeHidden,
  setMultipleFileFieldIncludeHidden,
} from "../../lib/helpers/form-helper.js";
import { defaultEnforceUtf8, setDefaultEnforceUtf8 } from "../../lib/helpers/form-tag-helper.js";
import { Base as TagsBase } from "../../lib/helpers/tags/base.js";
import type { LabelBuilder } from "../../lib/helpers/tags/label.js";
import type { CheckBoxBuilder } from "../../lib/helpers/tags/collection-check-boxes.js";
import type { RadioButtonBuilder } from "../../lib/helpers/tags/collection-radio-buttons.js";
import { assertDomEqual } from "../../lib/rails-dom-testing/assertions/dom-assertions.js";
import { assertSelect } from "../../lib/rails-dom-testing/assertions/selector-assertions.js";
import { Testing } from "../../lib/rails-dom-testing/testing.js";
import { Blog, Cpk } from "../support/fake-models.js";

class Post {
  static {
    extend(this, Naming);
    include(this, Conversion);
    extend(this, Translation);
  }
  declare static humanAttributeName: (attribute: string) => string;

  title: unknown = null;
  author_name: unknown = null;
  body: unknown = null;
  secret: unknown = null;
  persisted: unknown = false;
  written_on: unknown = null;
  cost: unknown = null;
  author: unknown = null;
  comments: unknown = null;
  comment_ids: unknown = null;
  tags: unknown = null;
  errors = { get: (field: string) => (field === "author_name" ? ["can't be empty"] : []) };
  get ["secret?"](): unknown {
    return this.secret;
  }
  isPersisted(): unknown {
    return this.persisted;
  }
  set author_attributes(attributes: unknown) {}
  set comments_attributes(attributes: unknown) {}
  set tags_attributes(attributes: unknown) {}
}

class PostDelegator extends Post {
  toModel(): unknown {
    return new PostDelegate();
  }
}

class PostDelegate extends Post {
  static override humanAttributeName(attribute: string): string {
    return `Delegate ${super.humanAttributeName(attribute)}`;
  }

  get modelName(): ModelName {
    return new ModelName(this.constructor);
  }
}

class Comment {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  relevances: unknown = null;
  body: unknown = null;

  constructor(
    public id: unknown = null,
    public post_id: unknown = null,
  ) {}

  toKey(): unknown[] | null {
    return this.id != null && this.id !== false ? [this.id] : null;
  }
  save(): void {
    this.id = 1;
    this.post_id = 1;
  }
  isPersisted(): boolean {
    return isPresent(this.id);
  }
  toParam(): unknown {
    return this.id != null && this.id !== false ? String(this.id) : this.id;
  }
  get name(): string {
    const name = this.constructor.name.toLowerCase();
    return this.id == null ? `new ${name}` : `${name} #${String(this.id)}`;
  }
  set relevances_attributes(attributes: unknown) {}
}

class Author extends Comment {
  post: unknown = null;
  set post_attributes(attributes: unknown) {}
}

class Tag {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  constructor(
    public id: unknown = null,
    public post_id: unknown = null,
  ) {}

  toKey(): unknown[] | null {
    return this.id != null && this.id !== false ? [this.id] : null;
  }
  isPersisted(): boolean {
    return isPresent(this.id);
  }
  toParam(): unknown {
    return this.id != null && this.id !== false ? String(this.id) : this.id;
  }
  get value(): string {
    return this.id == null ? "new tag" : `tag #${String(this.id)}`;
  }

  relevances: unknown = null;
  set relevances_attributes(attributes: unknown) {}
}

class Relevance {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  constructor(public id: unknown = null) {}

  toKey(): unknown[] | null {
    return this.id != null && this.id !== false ? [this.id] : null;
  }
  isPersisted(): boolean {
    return isPresent(this.id);
  }
  toParam(): unknown {
    return this.id != null && this.id !== false ? String(this.id) : this.id;
  }
  get value(): string {
    const name = this.constructor.name.toLowerCase();
    return this.id == null ? `new ${name}` : `${name} #${String(this.id)}`;
  }
}

class CommentRelevance extends Relevance {}
class TagRelevance extends Relevance {}

class HashBackedAuthor extends Hash<string, unknown> {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  isPersisted(): boolean {
    return false;
  }
  get name(): string {
    return "hash backed author";
  }
}

class HashWithIndifferentAccessBackedAuthor extends HashWithIndifferentAccess {
  static {
    extend(this, Naming);
    include(this, Conversion);
  }

  isPersisted(): boolean {
    return false;
  }
  get name(): string {
    return "hash backed author";
  }
}

class ArelLike {
  toAry(): boolean {
    return true;
  }
  each(block: (comment: Comment) => void): void {
    const a = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    a.forEach((x) => block(x));
  }
  *[Symbol.iterator](): Iterator<Comment> {
    const a: Comment[] = [];
    this.each((c) => a.push(c));
    yield* a;
  }
}

class FakeAssociationProxy {
  toAry(): number[] {
    return [1, 2, 3];
  }
}

class RecordForm {
  #toModel: unknown;

  constructor({ toModel }: { toModel: unknown }) {
    this.#toModel = toModel;
  }

  toModel(): unknown {
    return this.#toModel;
  }
}

class Car {
  constructor(public color: string) {}
}

const Routes = new RouteSet();
Routes.draw(function () {
  this.resources("posts", () => {
    this.resources("comments");
  });

  this.namespace("admin", () => {
    this.resources("posts", () => {
      this.resources("comments");
    });
  });

  this.namespace("cpk", () => {
    this.resources("books");
  });

  this.get("/foo", { to: "controller#action" });
  this.root({ to: "main#index" });
});

type View = Base &
  Record<string, (...args: unknown[]) => unknown> & {
    post: Post;
    car: Car;
  };

describe("FormHelperTest", () => {
  class WithActiveStorageRoutesControllers extends ActionController.Base {
    static ROUTES = this.testRoutes(function () {
      this.post("/trails/active_storage/direct_uploads", {
        to: "active_storage/direct_uploads#create",
        as: "trails_direct_uploads",
      });
    });

    override urlOptions = (): Record<string, unknown> => ({ host: "testtwo.host" });
  }

  let view: View;
  let post: Post;
  let comment: Comment;
  let rendered: unknown;
  let urlForOptions: Record<string, unknown>;

  async function formFor(...args: Parameters<Base["formFor"]>): Promise<unknown> {
    return (rendered = await view.formFor(...args));
  }

  function concat(string: unknown): unknown {
    return (view as unknown as { concat(string: unknown): unknown }).concat(string);
  }

  function hiddenFields(options: { method?: string; enforceUtf8?: boolean } = {}): string {
    const method = options.method;

    let txt = "";
    if (options.enforceUtf8 ?? true) {
      txt += `<input name="utf8" type="hidden" value="&#x2713;" autocomplete="off" />`;
    }

    if (method && !["get", "post"].includes(method)) {
      txt += `<input name="_method" type="hidden" value="${method}" autocomplete="off" />`;
    }

    return txt;
  }

  function formText(
    action: string | null = "/",
    id: string | null = null,
    htmlClass: string | null = null,
    remote: unknown = null,
    multipart: unknown = null,
    method: string | null = null,
  ): string {
    let txt = `<form accept-charset="UTF-8"` + (action ? ` action="${action}"` : "");
    if (multipart) txt += ` enctype="multipart/form-data"`;
    if (remote) txt += ` data-remote="true"`;
    if (htmlClass) txt += ` class="${htmlClass}"`;
    if (id) txt += ` id="${id}"`;
    method = method === "get" ? "get" : "post";
    return txt + ` method="${method}">`;
  }

  function wholeForm(
    action: string | null = "/",
    id: string | null = null,
    htmlClass: string | null = null,
    options: { method?: string; remote?: unknown; multipart?: unknown; enforceUtf8?: boolean } = {},
    block?: () => string,
  ): string {
    const contents = block ? block() : "";

    const { method, remote, multipart } = options;

    return (
      formText(action, id, htmlClass, remote, multipart, method) +
      hiddenFields({ method: options.method, enforceUtf8: options.enforceUtf8 }) +
      contents +
      "</form>"
    );
  }

  beforeEach(() => {
    I18n.backend().storeTranslations("label", {
      activemodel: {
        attributes: {
          post: { cost: "Total cost" },
          "post/language": { spanish: "Espanol" },
        },
      },
      helpers: {
        label: {
          post: {
            body: "Write entire text here",
            color: { red: "Rojo" },
            comments: { body: "Write body here" },
          },
          tag: { value: "Tag" },
          post_delegate: { title: "Delegate model_name title" },
        },
      },
    });
    I18n.backend().storeTranslations("submit", {
      helpers: {
        submit: {
          create: "Create %{model}",
          update: "Confirm %{model} changes",
          submit: "Save changes",
          another_post: { update: "Update your %{model}" },
          "blog/post": { update: "Update your %{model}" },
        },
      },
    });
    I18n.backend().storeTranslations("placeholder", {
      activemodel: {
        attributes: {
          post: { cost: "Total cost" },
          "post/cost": { uk: "Pounds" },
        },
      },
      helpers: {
        placeholder: {
          post: {
            title: "What is this about?",
            written_on: { spanish: "Escrito en" },
            comments: { body: "Write body here" },
          },
          post_delegate: { title: "Delegate model_name title" },
          tag: { value: "Tag" },
        },
      },
    });
    view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null) as View;
    include(view.constructor, Routes.urlHelpers());
    const urlFor = view.urlFor;
    view.urlFor = function (this: Base, object: UrlForTarget): string {
      urlForOptions = object as Record<string, unknown>;

      if (isPlainObject(object) && isBlank(object["useRoute"]) && isBlank(object["controller"])) {
        object["controller"] = "main";
        object["action"] = "index";
      }
      return urlFor.call(this, object);
    } as typeof view.urlFor;
    post = new Post();
    comment = new Comment();
    Object.assign(post, {
      toKey: () => [123],
      id: 0,
      idBeforeTypeCast: () => "omg",
      idCameFromUser: () => true,
      toParam: () => "123",
    });
    post.persisted = true;
    post.title = "Hello World";
    post.author_name = "";
    post.body = "Back to the hill and over it again!";
    post.secret = 1;
    post.written_on = RubyDate.civil(2004, 6, 15);
    post.comments = [comment];
    post.tags = [new Tag()];
    view.post = post;
    view.car = new Car("#000FFF");
    const postDelegator = new PostDelegator();
    postDelegator.title = "Hello World";
    rbObjIvarSet(view, "@post_delegator", postDelegator);
  });

  afterEach(async () => {
    await I18n.reloadBang();
  });

  class FooTag extends TagsBase {}

  it("tags base child without render method", async () => {
    await assertRaises([NotImplementedError], {}, () => new FooTag("post", "title", view).render());
  });

  it("label", () => {
    assertDomEqual('<label for="post_title">Title</label>', view.label("post", "title"));
    assertDomEqual(
      '<label for="post_title">The title goes here</label>',
      view.label("post", "title", "The title goes here"),
    );
    assertDomEqual(
      '<label class="title_label" for="post_title">Title</label>',
      view.label("post", "title", null, { class: "title_label" }),
    );
    assertDomEqual('<label for="post_secret">Secret?</label>', view.label("post", "secret?"));
  });

  it("label with symbols", () => {
    assertDomEqual('<label for="post_title">Title</label>', view.label("post", "title"));
    assertDomEqual('<label for="post_secret">Secret?</label>', view.label("post", "secret?"));
  });

  it("label with locales strings", () => {
    I18n.withLocale("label", () => {
      assertDomEqual(
        '<label for="post_body">Write entire text here</label>',
        view.label("post", "body"),
      );
    });
  });

  it("label with human attribute name", () => {
    I18n.withLocale("label", () => {
      assertDomEqual('<label for="post_cost">Total cost</label>', view.label("post", "cost"));
    });
  });

  it("label with human attribute name and options", () => {
    I18n.withLocale("label", () => {
      assertDomEqual(
        '<label for="post_language_spanish">Espanol</label>',
        view.label("post", "language", { value: "spanish" }),
      );
    });
  });

  it("label with locales symbols", () => {
    I18n.withLocale("label", () => {
      assertDomEqual(
        '<label for="post_body">Write entire text here</label>',
        view.label("post", "body"),
      );
    });
  });

  it("label with locales and options", () => {
    I18n.withLocale("label", () => {
      assertDomEqual(
        '<label for="post_body" class="post_body">Write entire text here</label>',
        view.label("post", "body", { class: "post_body" }),
      );
    });
  });

  it("label with locales and value", () => {
    I18n.withLocale("label", () => {
      assertDomEqual(
        '<label for="post_color_red">Rojo</label>',
        view.label("post", "color", { value: "red" }),
      );
    });
  });

  it("label with locales and nested attributes", async () => {
    await I18n.withLocale("label", async () => {
      await formFor(
        post,
        { html: { id: "create-post" } },
        async (f: FormBuilder) =>
          await f.fieldsFor("comments", null, null, (cf) => concat(cf.label("body"))),
      );

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () => '<label for="post_comments_attributes_0_body">Write body here</label>',
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("label with locales fallback and nested attributes", async () => {
    await I18n.withLocale("label", async () => {
      await formFor(
        post,
        { html: { id: "create-post" } },
        async (f: FormBuilder) =>
          await f.fieldsFor("tags", null, null, (cf) => concat(cf.label("value"))),
      );

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () => '<label for="post_tags_attributes_0_value">Tag</label>',
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("label with non active record object", async () => {
    const Person = Struct.new("name");

    await formFor(
      new Person("ok"),
      { as: "person", url: "/an", html: { id: "create-person" } },
      (f: FormBuilder) => f.label("name"),
    );

    const expected = wholeForm(
      "/an",
      "create-person",
      "new_person",
      { method: "post" },
      () => '<label for="person_name">Name</label>',
    );

    assertDomEqual(expected, rendered);
  });

  it("label with for attribute as symbol", () => {
    assertDomEqual(
      '<label for="my_for">Title</label>',
      view.label("post", "title", null, { for: "my_for" }),
    );
  });

  it("label with for attribute as string", () => {
    assertDomEqual(
      '<label for="my_for">Title</label>',
      view.label("post", "title", null, { for: "my_for" }),
    );
  });

  it("label does not generate for attribute when given nil", () => {
    assertDomEqual("<label>Title</label>", view.label("post", "title", { for: null }));
  });

  it("label with id attribute as symbol", () => {
    assertDomEqual(
      '<label for="post_title" id="my_id">Title</label>',
      view.label("post", "title", null, { id: "my_id" }),
    );
  });

  it("label with id attribute as string", () => {
    assertDomEqual(
      '<label for="post_title" id="my_id">Title</label>',
      view.label("post", "title", null, { id: "my_id" }),
    );
  });

  it("label with for and id attributes as symbol", () => {
    assertDomEqual(
      '<label for="my_for" id="my_id">Title</label>',
      view.label("post", "title", null, { for: "my_for", id: "my_id" }),
    );
  });

  it("label with for and id attributes as string", () => {
    assertDomEqual(
      '<label for="my_for" id="my_id">Title</label>',
      view.label("post", "title", null, { for: "my_for", id: "my_id" }),
    );
  });

  it("label for radio buttons with value", () => {
    assertDomEqual(
      '<label for="post_title_great_title">The title goes here</label>',
      view.label("post", "title", "The title goes here", { value: "great_title" }),
    );
    assertDomEqual(
      '<label for="post_title_great_title">The title goes here</label>',
      view.label("post", "title", "The title goes here", { value: "great title" }),
    );
  });

  it("label with block", async () => {
    assertDomEqual(
      '<label for="post_title">The title, please:</label>',
      await view.label("post", "title", null, null, () => "The title, please:"),
    );
  });

  it("label with block and html", async () => {
    assertDomEqual(
      '<label for="post_terms">Accept <a href="/terms">Terms</a>.</label>',
      await view.label("post", "terms", null, null, () =>
        view.raw('Accept <a href="/terms">Terms</a>.'),
      ),
    );
  });

  it("label with block and options", async () => {
    assertDomEqual(
      '<label for="my_for">The title, please:</label>',
      await view.label("post", "title", { for: "my_for" }, null, () => "The title, please:"),
    );
  });

  it("label with block and builder", async () => {
    await I18n.withLocale("label", async () => {
      assertDomEqual(
        '<label for="post_body"><b>Write entire text here</b></label>',
        await view.label("post", "body", null, null, (b: LabelBuilder) =>
          view.raw(`<b>${String(b.translation())}</b>`),
        ),
      );
    });
  });

  it("label with block in erb", async () => {
    Template.registerTemplateHandler("tse", new TSE());
    const erbView = Base.withEmptyTemplateCache().withViewPaths(
      [
        new FixtureResolver({
          "test/_label_with_block.html.tse":
            "<%= label('post', 'message', null, null, () => { %>\n" +
            "  Message\n" +
            "  <%= textField('post', 'message') %>\n" +
            "<% }) %>\n",
        }),
      ],
      {},
    );
    assertDomEqual(
      '<label for="post_message">\n  Message\n  <input id="post_message" name="post[message]" type="text" />\n</label>',
      await erbView.render("test/label_with_block"),
    );
  });

  it("label with to model", () => {
    assertDomEqual(
      `<label for="post_delegator_title">Delegate Title</label>`,
      view.label("post_delegator", "title"),
    );
  });

  it("label with to model and overridden model name", () => {
    I18n.withLocale("label", () => {
      assertDomEqual(
        `<label for="post_delegator_title">Delegate model_name title</label>`,
        view.label("post_delegator", "title"),
      );
    });
  });

  it("text field placeholder without locales", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_body" name="post[body]" placeholder="Body" type="text" value="Back to the hill and over it again!" />',
        view.textField("post", "body", { placeholder: true }),
      );
    });
  });

  it("text field placeholder with locales", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_title" name="post[title]" placeholder="What is this about?" type="text" value="Hello World" />',
        view.textField("post", "title", { placeholder: true }),
      );
    });
  });

  it("text field placeholder with locales and to model", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_delegator_title" name="post_delegator[title]" placeholder="Delegate model_name title" type="text" value="Hello World" />',
        view.textField("post_delegator", "title", { placeholder: true }),
      );
    });
  });

  it("text field placeholder with human attribute name", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_cost" name="post[cost]" placeholder="Total cost" type="text" />',
        view.textField("post", "cost", { placeholder: true }),
      );
    });
  });

  it("text field placeholder with human attribute name and to model", () => {
    assertDomEqual(
      '<input id="post_delegator_title" name="post_delegator[title]" placeholder="Delegate Title" type="text" value="Hello World" />',
      view.textField("post_delegator", "title", { placeholder: true }),
    );
  });

  it("text field placeholder with string value", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_cost" name="post[cost]" placeholder="HOW MUCH?" type="text" />',
        view.textField("post", "cost", { placeholder: "HOW MUCH?" }),
      );
    });
  });

  it("text field placeholder with human attribute name and value", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_cost" name="post[cost]" placeholder="Pounds" type="text" />',
        view.textField("post", "cost", { placeholder: ":uk" }),
      );
    });
  });

  it("text field placeholder with locales and value", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<input id="post_written_on" name="post[written_on]" placeholder="Escrito en" type="text" value="2004-06-15" />',
        view.textField("post", "written_on", { placeholder: ":spanish" }),
      );
    });
  });

  it("text field placeholder with locales and nested attributes", async () => {
    await I18n.withLocale("placeholder", async () => {
      await formFor(
        post,
        { html: { id: "create-post" } },
        async (f: FormBuilder) =>
          await f.fieldsFor("comments", null, null, (cf) =>
            concat(cf.textField("body", { placeholder: true })),
          ),
      );

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () =>
          '<input id="post_comments_attributes_0_body" name="post[comments_attributes][0][body]" placeholder="Write body here" type="text" />',
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("text field placeholder with locales fallback and nested attributes", async () => {
    await I18n.withLocale("placeholder", async () => {
      await formFor(
        post,
        { html: { id: "create-post" } },
        async (f: FormBuilder) =>
          await f.fieldsFor("tags", null, null, (cf) =>
            concat(cf.textField("value", { placeholder: true })),
          ),
      );

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () =>
          '<input id="post_tags_attributes_0_value" name="post[tags_attributes][0][value]" placeholder="Tag" type="text" value="new tag" />',
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("text field", () => {
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="text" value="Hello World" />',
      view.textField("post", "title"),
    );
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="password" />',
      view.passwordField("post", "title"),
    );
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="password" value="Hello World" />',
      view.passwordField("post", "title", { value: post.title }),
    );
    assertDomEqual(
      '<input id="person_name" name="person[name]" type="password" />',
      view.passwordField("person", "name"),
    );
  });

  it("text field with escapes", () => {
    post.title = "<b>Hello World</b>";
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="text" value="&lt;b&gt;Hello World&lt;/b&gt;" />',
      view.textField("post", "title"),
    );
  });

  it("text field with html entities", () => {
    post.title = "The HTML Entity for & is &amp;";
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="text" value="The HTML Entity for &amp; is &amp;amp;" />',
      view.textField("post", "title"),
    );
  });

  it("text field with options", () => {
    const expected =
      '<input id="post_title" name="post[title]" size="35" type="text" value="Hello World" />';
    assertDomEqual(expected, view.textField("post", "title", { size: 35 }));
    assertDomEqual(expected, view.textField("post", "title", { size: 35 }));
  });

  it("text field assuming size", () => {
    const expected =
      '<input id="post_title" maxlength="35" name="post[title]" size="35" type="text" value="Hello World" />';
    assertDomEqual(expected, view.textField("post", "title", { maxlength: 35 }));
    assertDomEqual(expected, view.textField("post", "title", { maxlength: 35 }));
  });

  it("text field removing size", () => {
    const expected =
      '<input id="post_title" maxlength="35" name="post[title]" type="text" value="Hello World" />';
    assertDomEqual(expected, view.textField("post", "title", { maxlength: 35, size: null }));
    assertDomEqual(expected, view.textField("post", "title", { maxlength: 35, size: null }));
  });

  it("text field with nil value", () => {
    const expected = '<input id="post_title" name="post[title]" type="text" />';
    assertDomEqual(expected, view.textField("post", "title", { value: null }));
  });

  it("text field with nil name", () => {
    const expected = '<input id="post_title" type="text" value="Hello World" />';
    assertDomEqual(expected, view.textField("post", "title", { name: null }));
  });

  it("text field doesnt change param values", () => {
    const objectName = "post[]";
    const expected =
      '<input id="post_123_title" name="post[123][title]" type="text" value="Hello World" />';
    assertDomEqual(expected, view.textField(objectName, "title"));
  });

  it("file field has no size", () => {
    const expected = '<input id="user_avatar" name="user[avatar]" type="file" />';
    assertDomEqual(expected, view.fileField("user", "avatar"));
  });

  it("file field with accept attribute", () => {
    const expected = '<input accept="image/*,video/*" type="file" name="import[file]" />';
    assertDomEqual(
      expected,
      view.fileField("import", "file", { accept: ["image/*", "video/*"], id: null }),
    );
  });

  it("file field with multiple behavior", () => {
    const expected =
      '<input id="import_file" multiple="multiple" name="import[file][]" type="file" />';
    assertDomEqual(expected, view.fileField("import", "file", { multiple: true }));
  });

  it("file field with multiple behavior configured include hidden", () => {
    const oldValue = multipleFileFieldIncludeHidden;
    setMultipleFileFieldIncludeHidden(true);
    try {
      const expected =
        '<input type="hidden" name="import[file][]" autocomplete="off" value="">' +
        '<input id="import_file" multiple="multiple" name="import[file][]" type="file" />';
      assertDomEqual(expected, view.fileField("import", "file", { multiple: true }));
    } finally {
      setMultipleFileFieldIncludeHidden(oldValue);
    }
  });

  it("file field with multiple behavior include hidden false", () => {
    const expected =
      '<input id="import_file" multiple="multiple" name="import[file][]" type="file" />';
    assertDomEqual(
      expected,
      view.fileField("import", "file", { multiple: true, includeHidden: false }),
    );
  });

  it("file field with multiple behavior and explicit name", () => {
    const expected = '<input id="import_file" multiple="multiple" name="custom" type="file" />';
    assertDomEqual(expected, view.fileField("import", "file", { multiple: true, name: "custom" }));
  });

  it("file field with multiple behavior and explicit name configured include hidden", () => {
    const oldValue = multipleFileFieldIncludeHidden;
    setMultipleFileFieldIncludeHidden(true);
    try {
      const expected =
        '<input type="hidden" name="custom" autocomplete="off" value="">' +
        '<input id="import_file" multiple="multiple" name="custom" type="file" />';
      assertDomEqual(
        expected,
        view.fileField("import", "file", { multiple: true, name: "custom" }),
      );
    } finally {
      setMultipleFileFieldIncludeHidden(oldValue);
    }
  });

  it("file field with multiple include hidden includes autocomplete", () => {
    with_(Base, { removeHiddenFieldAutocomplete: false }, () => {
      const expected =
        '<input type="hidden" name="import[file][]" value="" autocomplete="off">' +
        '<input id="import_file" multiple="multiple" name="import[file][]" type="file" />';
      assertDomEqual(
        expected,
        view.fileField("import", "file", { multiple: true, includeHidden: true }),
      );
    });
  });

  it("file field with multiple include hidden omits autocomplete", () => {
    with_(Base, { removeHiddenFieldAutocomplete: true }, () => {
      const expected =
        '<input type="hidden" name="import[file][]" value="">' +
        '<input id="import_file" multiple="multiple" name="import[file][]" type="file" />';
      assertDomEqual(
        expected,
        view.fileField("import", "file", { multiple: true, includeHidden: true }),
      );
    });
  });

  it("file field with direct upload when trails direct uploads url is not defined", () => {
    const expected = '<input type="file" name="import[file]" id="import_file" />';
    assertDomEqual(expected, view.fileField("import", "file", { directUpload: true }));
  });

  it("file field with direct upload when trails direct uploads url is defined", () => {
    const controller = new WithActiveStorageRoutesControllers();
    view = new (Base.withEmptyTemplateCache())(
      new LookupContext(null, {}, []),
      {},
      controller,
    ) as View;
    include(rbObjSingletonClass(view), WithActiveStorageRoutesControllers.ROUTES.urlHelpers());

    const expected =
      '<input data-direct-upload-url="http://testtwo.host/trails/active_storage/direct_uploads" type="file" name="import[file]" id="import_file" />';
    assertDomEqual(expected, view.fileField("import", "file", { directUpload: true }));
  });

  it("file field with direct upload dont mutate arguments", () => {
    const originalOptions = { class: "pix", directUpload: true };

    const expected = '<input class="pix" type="file" name="import[file]" id="import_file" />';
    assertDomEqual(expected, view.fileField("import", "file", originalOptions));

    assertEqual({ class: "pix", directUpload: true }, originalOptions);
  });

  it("hidden field", () => {
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="hidden" value="Hello World" autocomplete="off" />',
      view.hiddenField("post", "title"),
    );
    assertDomEqual(
      '<input id="post_secret" name="post[secret]" type="hidden" value="1" autocomplete="off" />',
      view.hiddenField("post", "secret?"),
    );
  });

  it("hidden field with escapes", () => {
    post.title = "<b>Hello World</b>";
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="hidden" value="&lt;b&gt;Hello World&lt;/b&gt;" autocomplete="off" />',
      view.hiddenField("post", "title"),
    );
  });

  it("hidden field with nil value", () => {
    const expected =
      '<input id="post_title" name="post[title]" type="hidden" autocomplete="off" />';
    assertDomEqual(expected, view.hiddenField("post", "title", { value: null }));
  });

  it("hidden field with options", () => {
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="hidden" value="Something Else" autocomplete="off" />',
      view.hiddenField("post", "title", { value: "Something Else" }),
    );
  });

  it("hidden field with autocomplete", () => {
    assertDomEqual(
      '<input id="session_username" name="session[username]" type="hidden" value="me@example.com" autocomplete="username" />',
      view.hiddenField("session", "username", {
        value: "me@example.com",
        autocomplete: "username",
      }),
    );
  });

  it("hidden field with autocomplete false", () => {
    assertDomEqual(
      '<input id="post_title" name="post[title]" type="hidden" value="Something Else" />',
      view.hiddenField("post", "title", { value: "Something Else", autocomplete: null }),
    );
  });

  it("hidden field omits autocomplete when remove hidden field autocomplete is true", () => {
    with_(Base, { removeHiddenFieldAutocomplete: true }, () => {
      assertDomEqual(
        '<input id="post_title" name="post[title]" type="hidden" value="Hello World" />',
        view.hiddenField("post", "title"),
      );
    });
  });

  it("hidden field respects explicit autocomplete when remove hidden field autocomplete is true", () => {
    with_(Base, { removeHiddenFieldAutocomplete: true }, () => {
      assertDomEqual(
        '<input id="session_username" name="session[username]" type="hidden" value="me@example.com" autocomplete="username" />',
        view.hiddenField("session", "username", {
          value: "me@example.com",
          autocomplete: "username",
        }),
      );
    });
  });

  it("text field with custom type", () => {
    assertDomEqual(
      '<input id="user_email" name="user[email]" type="email" />',
      view.textField("user", "email", { type: "email" }),
    );
  });

  it("checkbox is html safe", () => {
    assertPredicate(view.checkbox("post", "secret"), isHtmlSafe);
  });

  it("checkbox checked if object value is same that check value", () => {
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret"),
    );
  });

  it("checkbox not checked if object value is same that unchecked value", () => {
    post.secret = 0;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret"),
    );
  });

  it("checkbox checked if option checked is present", () => {
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { checked: "checked" }),
    );
  });

  it("checkbox checked if object value is true", () => {
    post.secret = true;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret"),
    );

    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret?"),
    );
  });

  it("checkbox checked if object value includes checked value", () => {
    post.secret = ["0"];
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret"),
    );

    post.secret = ["1"];
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret"),
    );

    post.secret = new Set(["1"]);
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret"),
    );
  });

  it("checkbox with include hidden false", () => {
    post.secret = false;
    assertDomEqual(
      '<input id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { includeHidden: false }),
    );
  });

  it("checkbox with explicit checked and unchecked values when object value is string", () => {
    post.secret = "on";
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="off" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="on" />',
      view.checkbox("post", "secret", {}, "on", "off"),
    );

    post.secret = "off";
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="off" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="on" />',
      view.checkbox("post", "secret", {}, "on", "off"),
    );
  });

  it("checkbox with explicit checked and unchecked values when object value is boolean", () => {
    post.secret = false;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="true" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="false" />',
      view.checkbox("post", "secret", {}, false, true),
    );

    post.secret = true;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="true" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="false" />',
      view.checkbox("post", "secret", {}, false, true),
    );
  });

  it("checkbox with explicit checked and unchecked values when object value is integer", () => {
    post.secret = 0;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );

    post.secret = 1;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );

    post.secret = 2;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );
  });

  it("checkbox with explicit checked and unchecked values when object value is float", () => {
    post.secret = 0.0;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );

    post.secret = 1.1;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );

    post.secret = 2.2;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );
  });

  it("checkbox with explicit checked and unchecked values when object value is big decimal", () => {
    post.secret = new BigDecimal(0);
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );

    post.secret = new BigDecimal(1);
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );

    post.secret = new BigDecimal(2.2, 1);
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="1" autocomplete="off" /><input id="post_secret" name="post[secret]" type="checkbox" value="0" />',
      view.checkbox("post", "secret", {}, 0, 1),
    );
  });

  it("checkbox with unchecked value hidden autocomplete", () => {
    post.secret = true;
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="true" autocomplete="off" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="true" />',
      view.checkbox("post", "secret", {}, true, true),
    );
  });

  it("checkbox with unchecked value omits hidden autocomplete", () => {
    with_(Base, { removeHiddenFieldAutocomplete: true }, () => {
      post.secret = true;
      assertDomEqual(
        '<input name="post[secret]" type="hidden" value="true" /><input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="true" />',
        view.checkbox("post", "secret", {}, true, true),
      );
    });
  });

  it("checkbox with nil unchecked value", () => {
    post.secret = "on";
    assertDomEqual(
      '<input checked="checked" id="post_secret" name="post[secret]" type="checkbox" value="on" />',
      view.checkbox("post", "secret", {}, "on", null),
    );
  });

  it("checkbox with nil unchecked value is html safe", () => {
    assertPredicate(view.checkbox("post", "secret", {}, "on", null), isHtmlSafe);
  });

  it("checkbox with multiple behavior", () => {
    post.comment_ids = [2, 3];
    assertDomEqual(
      '<input name="post[comment_ids][]" type="hidden" value="0" autocomplete="off" /><input id="post_comment_ids_1" name="post[comment_ids][]" type="checkbox" value="1" />',
      view.checkbox("post", "comment_ids", { multiple: true }, 1),
    );
    assertDomEqual(
      '<input name="post[comment_ids][]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_comment_ids_3" name="post[comment_ids][]" type="checkbox" value="3" />',
      view.checkbox("post", "comment_ids", { multiple: true }, 3),
    );
  });

  it("checkbox with multiple behavior and index", () => {
    post.comment_ids = [2, 3];
    assertDomEqual(
      '<input name="post[foo][comment_ids][]" type="hidden" value="0" autocomplete="off" /><input id="post_foo_comment_ids_1" name="post[foo][comment_ids][]" type="checkbox" value="1" />',
      view.checkbox("post", "comment_ids", { multiple: true, index: "foo" }, 1),
    );
    assertDomEqual(
      '<input name="post[bar][comment_ids][]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_bar_comment_ids_3" name="post[bar][comment_ids][]" type="checkbox" value="3" />',
      view.checkbox("post", "comment_ids", { multiple: true, index: "bar" }, 3),
    );
  });

  it("checkbox disabled disables hidden field", () => {
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" disabled="disabled" autocomplete="off"/><input checked="checked" disabled="disabled" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { disabled: true }),
    );
  });

  it("checkbox form html5 attribute", () => {
    assertDomEqual(
      '<input form="new_form" name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" form="new_form" id="post_secret" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { form: "new_form" }),
    );
  });

  it("radio button", () => {
    assertDomEqual(
      '<input checked="checked" id="post_title_hello_world" name="post[title]" type="radio" value="Hello World" />',
      view.radioButton("post", "title", "Hello World"),
    );
    assertDomEqual(
      '<input id="post_title_goodbye_world" name="post[title]" type="radio" value="Goodbye World" />',
      view.radioButton("post", "title", "Goodbye World"),
    );
    assertDomEqual(
      '<input id="item_subobject_title_inside_world" name="item[subobject][title]" type="radio" value="inside world"/>',
      view.radioButton("item[subobject]", "title", "inside world"),
    );
  });

  it("radio button is checked with integers", () => {
    assertDomEqual(
      '<input checked="checked" id="post_secret_1" name="post[secret]" type="radio" value="1" />',
      view.radioButton("post", "secret", "1"),
    );
  });

  it("radio button with negative integer value", () => {
    assertDomEqual(
      '<input id="post_secret_-1" name="post[secret]" type="radio" value="-1" />',
      view.radioButton("post", "secret", "-1"),
    );
  });

  it("radio button respects passed in id", () => {
    assertDomEqual(
      '<input checked="checked" id="foo" name="post[secret]" type="radio" value="1" />',
      view.radioButton("post", "secret", "1", { id: "foo" }),
    );
  });

  it("radio button with booleans", () => {
    assertDomEqual(
      '<input id="post_secret_true" name="post[secret]" type="radio" value="true" />',
      view.radioButton("post", "secret", true),
    );

    assertDomEqual(
      '<input id="post_secret_false" name="post[secret]" type="radio" value="false" />',
      view.radioButton("post", "secret", false),
    );
  });

  it("textarea placeholder without locales", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<textarea id="post_body" name="post[body]" placeholder="Body">\nBack to the hill and over it again!</textarea>',
        view.textarea("post", "body", { placeholder: true }),
      );
    });
  });

  it("textarea placeholder with locales", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<textarea id="post_title" name="post[title]" placeholder="What is this about?">\nHello World</textarea>',
        view.textarea("post", "title", { placeholder: true }),
      );
    });
  });

  it("textarea placeholder with human attribute name", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<textarea id="post_cost" name="post[cost]" placeholder="Total cost">\n</textarea>',
        view.textarea("post", "cost", { placeholder: true }),
      );
    });
  });

  it("textarea placeholder with string value", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<textarea id="post_cost" name="post[cost]" placeholder="HOW MUCH?">\n</textarea>',
        view.textarea("post", "cost", { placeholder: "HOW MUCH?" }),
      );
    });
  });

  it("textarea placeholder with human attribute name and value", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<textarea id="post_cost" name="post[cost]" placeholder="Pounds">\n</textarea>',
        view.textarea("post", "cost", { placeholder: ":uk" }),
      );
    });
  });

  it("textarea placeholder with locales and value", () => {
    I18n.withLocale("placeholder", () => {
      assertDomEqual(
        '<textarea id="post_written_on" name="post[written_on]" placeholder="Escrito en">\n2004-06-15</textarea>',
        view.textarea("post", "written_on", { placeholder: ":spanish" }),
      );
    });
  });

  it("textarea placeholder with locales and nested attributes", async () => {
    await I18n.withLocale("placeholder", async () => {
      await formFor(
        post,
        { html: { id: "create-post" } },
        async (f: FormBuilder) =>
          await f.fieldsFor("comments", null, null, (cf) =>
            concat(cf.textarea("body", { placeholder: true })),
          ),
      );

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () =>
          '<textarea id="post_comments_attributes_0_body" name="post[comments_attributes][0][body]" placeholder="Write body here">\n</textarea>',
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("textarea placeholder with locales fallback and nested attributes", async () => {
    await I18n.withLocale("placeholder", async () => {
      await formFor(
        post,
        { html: { id: "create-post" } },
        async (f: FormBuilder) =>
          await f.fieldsFor("tags", null, null, (cf) =>
            concat(cf.textarea("value", { placeholder: true })),
          ),
      );

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () =>
          '<textarea id="post_tags_attributes_0_value" name="post[tags_attributes][0][value]" placeholder="Tag">\nnew tag</textarea>',
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("textarea", () => {
    assertDomEqual(
      '<textarea id="post_body" name="post[body]">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body"),
    );
  });

  it("textarea with escapes", () => {
    post.body = "Back to <i>the</i> hill and over it again!";
    assertDomEqual(
      '<textarea id="post_body" name="post[body]">\nBack to &lt;i&gt;the&lt;/i&gt; hill and over it again!</textarea>',
      view.textarea("post", "body"),
    );
  });

  it("textarea with alternate value", () => {
    assertDomEqual(
      '<textarea id="post_body" name="post[body]">\nTesting alternate values.</textarea>',
      view.textarea("post", "body", { value: "Testing alternate values." }),
    );
  });

  it("textarea with nil alternate value", () => {
    assertDomEqual(
      '<textarea id="post_body" name="post[body]">\n</textarea>',
      view.textarea("post", "body", { value: null }),
    );
  });

  it("textarea with html entities", () => {
    post.body = "The HTML Entity for & is &amp;";
    assertDomEqual(
      '<textarea id="post_body" name="post[body]">\nThe HTML Entity for &amp; is &amp;amp;</textarea>',
      view.textarea("post", "body"),
    );
  });

  it("textarea with size option", () => {
    assertDomEqual(
      '<textarea cols="183" id="post_body" name="post[body]" rows="820">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body", { size: "183x820" }),
    );
  });

  it("color field with valid hex color string", () => {
    const expected = '<input id="car_color" name="car[color]" type="color" value="#000fff" />';
    assertDomEqual(expected, view.colorField("car", "color"));
  });

  it("color field with invalid hex color string", () => {
    const expected = '<input id="car_color" name="car[color]" type="color" value="#000000" />';
    view.car.color = "#1234TR";
    assertDomEqual(expected, view.colorField("car", "color"));
  });

  it("color field with value attr", () => {
    const expected = '<input id="car_color" name="car[color]" type="color" value="#00FF00" />';
    assertDomEqual(expected, view.colorField("car", "color", { value: "#00FF00" }));
  });

  it("search field", () => {
    const expected = '<input id="contact_notes_query" name="contact[notes_query]" type="search" />';
    assertDomEqual(expected, view.searchField("contact", "notes_query"));
  });

  it("search field with onsearch value", () => {
    const expected =
      '<input onsearch="true" type="search" name="contact[notes_query]" id="contact_notes_query" incremental="true" />';
    assertDomEqual(expected, view.searchField("contact", "notes_query", { onsearch: true }));
  });

  it("telephone field", () => {
    const expected = '<input id="user_cell" name="user[cell]" type="tel" />';
    assertDomEqual(expected, view.telephoneField("user", "cell"));
  });

  it("date field", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="date" value="2004-06-15" />';
    assertDomEqual(expected, view.dateField("post", "written_on"));
  });

  it("date field with datetime value", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="date" value="2004-06-15" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.dateField("post", "written_on"));
  });

  it("date field with extra attrs", () => {
    const expected =
      '<input id="post_written_on" step="2" max="2010-08-15" min="2000-06-15" name="post[written_on]" type="date" value="2004-06-15" />';
    post.written_on = DateTime.civil(2004, 6, 15);
    const minValue = DateTime.civil(2000, 6, 15);
    const maxValue = DateTime.civil(2010, 8, 15);
    const step = 2;
    assertDomEqual(
      expected,
      view.dateField("post", "written_on", { min: minValue, max: maxValue, step: step }),
    );
  });

  it("date field with value attr", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="date" value="2013-06-29" />';
    const value = RubyDate.civil(2013, 6, 29);
    assertDomEqual(expected, view.dateField("post", "written_on", { value: value }));
  });

  it("date field with nil value attr", () => {
    const expected = '<input id="post_written_on" name="post[written_on]" type="date"/>';
    assertDomEqual(expected, view.dateField("post", "written_on", { value: null }));
  });

  it("date field with datetime value attr", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="date" value="2013-06-29" />';
    const value = DateTime.civil(2013, 6, 29);
    assertDomEqual(expected, view.dateField("post", "written_on", { value: value }));
  });

  it("date field with timewithzone value", () => {
    const previousTimeZone = zone();
    setZone("UTC");
    try {
      const expected =
        '<input id="post_written_on" name="post[written_on]" type="date" value="2004-06-15" />';
      post.written_on = (zone() as TimeZone).parse("2004-06-15 15:30:45");
      assertDomEqual(expected, view.dateField("post", "written_on"));
    } finally {
      setZone(previousTimeZone);
    }
  });

  it("date field with nil value", () => {
    const expected = '<input id="post_written_on" name="post[written_on]" type="date" />';
    post.written_on = null;
    assertDomEqual(expected, view.dateField("post", "written_on"));
  });

  it("date field with string values for min and max", () => {
    const expected =
      '<input id="post_written_on" max="2010-08-15" min="2000-06-15" name="post[written_on]" type="date" value="2004-06-15" />';
    post.written_on = DateTime.civil(2004, 6, 15);
    const minValue = "2000-06-15";
    const maxValue = "2010-08-15";
    assertDomEqual(
      expected,
      view.dateField("post", "written_on", { min: minValue, max: maxValue }),
    );
  });

  it("date field with invalid string values for min and max", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="date" value="2004-06-15" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = "foo";
    const maxValue = "bar";
    assertDomEqual(
      expected,
      view.dateField("post", "written_on", { min: minValue, max: maxValue }),
    );
  });

  it("time field", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="time" value="00:00:00.000" />';
    assertDomEqual(expected, view.timeField("post", "written_on"));
  });

  it("time field with datetime value", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="time" value="01:02:03.000" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.timeField("post", "written_on"));
  });

  it("time field with extra attrs", () => {
    const expected =
      '<input id="post_written_on" step="60" max="10:25:00.000" min="20:45:30.000" name="post[written_on]" type="time" value="01:02:03.000" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = DateTime.civil(2000, 6, 15, 20, 45, 30);
    const maxValue = DateTime.civil(2010, 8, 15, 10, 25, 0);
    const step = 60;
    assertDomEqual(
      expected,
      view.timeField("post", "written_on", { min: minValue, max: maxValue, step: step }),
    );
  });

  it("time field with value attr", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="time" value="01:02:03.000" />';
    const value = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.timeField("post", "written_on", { value: value }));
  });

  it("time field with value attr that excludes seconds", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="time" value="01:45" />';
    assertDomEqual(expected, view.timeField("post", "written_on", { value: "01:45" }));
  });

  it("time field with timewithzone value", () => {
    const previousTimeZone = zone();
    setZone("UTC");
    try {
      const expected =
        '<input id="post_written_on" name="post[written_on]" type="time" value="01:02:03.000" />';
      post.written_on = (zone() as TimeZone).parse("2004-06-15 01:02:03");
      assertDomEqual(expected, view.timeField("post", "written_on"));
    } finally {
      setZone(previousTimeZone);
    }
  });

  it("time field with nil value", () => {
    const expected = '<input id="post_written_on" name="post[written_on]" type="time" />';
    post.written_on = null;
    assertDomEqual(expected, view.timeField("post", "written_on"));
  });

  it("time field with string values for min and max", () => {
    const expected =
      '<input id="post_written_on" max="10:25:00.000" min="20:45:30.000" name="post[written_on]" type="time" value="01:02:03.000" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = "20:45:30.000";
    const maxValue = "10:25:00.000";
    assertDomEqual(
      expected,
      view.timeField("post", "written_on", { min: minValue, max: maxValue }),
    );
  });

  it("time field with invalid string values for min and max", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="time" value="01:02:03.000" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = "foo";
    const maxValue = "bar";
    assertDomEqual(
      expected,
      view.timeField("post", "written_on", { min: minValue, max: maxValue }),
    );
  });

  it("time field without seconds", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="time" value="01:02" max="10:25" min="20:45" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = DateTime.civil(2000, 6, 15, 20, 45, 30);
    const maxValue = DateTime.civil(2010, 8, 15, 10, 25, 0);
    assertDomEqual(
      expected,
      view.timeField("post", "written_on", { includeSeconds: false, min: minValue, max: maxValue }),
    );
  });

  it("datetime field", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T00:00:00" />';
    assertDomEqual(expected, view.datetimeField("post", "written_on"));
  });

  it("datetime field with datetime value", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T01:02:03" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.datetimeField("post", "written_on"));
  });

  it("datetime field with extra attrs", () => {
    const expected =
      '<input id="post_written_on" step="60" max="2010-08-15T10:25:00" min="2000-06-15T20:45:30" name="post[written_on]" type="datetime-local" value="2004-06-15T01:02:03" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = DateTime.civil(2000, 6, 15, 20, 45, 30);
    const maxValue = DateTime.civil(2010, 8, 15, 10, 25, 0);
    const step = 60;
    assertDomEqual(
      expected,
      view.datetimeField("post", "written_on", { min: minValue, max: maxValue, step: step }),
    );
  });

  it("datetime field with value attr", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2013-06-29T13:37:00" />';
    const value = DateTime.civil(2013, 6, 29, 13, 37);
    assertDomEqual(expected, view.datetimeField("post", "written_on", { value: value }));
  });

  it("datetime field with timewithzone value", () => {
    const previousTimeZone = zone();
    setZone("UTC");
    try {
      const expected =
        '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T15:30:45" />';
      post.written_on = (zone() as TimeZone).parse("2004-06-15 15:30:45");
      assertDomEqual(expected, view.datetimeField("post", "written_on"));
    } finally {
      setZone(previousTimeZone);
    }
  });

  it("datetime field with nil value", () => {
    const expected = '<input id="post_written_on" name="post[written_on]" type="datetime-local" />';
    post.written_on = null;
    assertDomEqual(expected, view.datetimeField("post", "written_on"));
  });

  it("datetime field with string values for min and max", () => {
    const expected =
      '<input id="post_written_on" max="2010-08-15T10:25:00" min="2000-06-15T20:45:30" name="post[written_on]" type="datetime-local" value="2004-06-15T01:02:03" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = "2000-06-15T20:45:30";
    const maxValue = "2010-08-15T10:25:00";
    assertDomEqual(
      expected,
      view.datetimeField("post", "written_on", { min: minValue, max: maxValue }),
    );
  });

  it("datetime field with invalid string values for min and max", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T01:02:03" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = "foo";
    const maxValue = "bar";
    assertDomEqual(
      expected,
      view.datetimeField("post", "written_on", { min: minValue, max: maxValue }),
    );
  });

  it("datetime local field", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T00:00:00" />';
    assertDomEqual(expected, view.datetimeLocalField("post", "written_on"));
  });

  it("datetime local field without seconds", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T00:00" />';
    assertDomEqual(
      expected,
      view.datetimeLocalField("post", "written_on", { includeSeconds: false }),
    );
  });

  it("month field", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="month" value="2004-06" />';
    assertDomEqual(expected, view.monthField("post", "written_on"));
  });

  it("month field with nil value", () => {
    const expected = '<input id="post_written_on" name="post[written_on]" type="month" />';
    post.written_on = null;
    assertDomEqual(expected, view.monthField("post", "written_on"));
  });

  it("week field", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="week" value="2004-W25" />';
    assertDomEqual(expected, view.weekField("post", "written_on"));
  });

  it("week field with nil value", () => {
    const expected = '<input id="post_written_on" name="post[written_on]" type="week" />';
    post.written_on = null;
    assertDomEqual(expected, view.weekField("post", "written_on"));
  });

  it("datetime local field with value attr that excludes seconds", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="datetime-local" value="2004-06-15T00:00" />';
    assertDomEqual(
      expected,
      view.datetimeLocalField("post", "written_on", { value: "2004-06-15T00:00" }),
    );
  });

  it("month field with datetime value", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="month" value="2004-06" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.monthField("post", "written_on"));
  });

  it("month field with extra attrs", () => {
    const expected =
      '<input id="post_written_on" step="2" max="2010-12" min="2000-02" name="post[written_on]" type="month" value="2004-06" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = DateTime.civil(2000, 2, 13);
    const maxValue = DateTime.civil(2010, 12, 23);
    const step = 2;
    assertDomEqual(
      expected,
      view.monthField("post", "written_on", { min: minValue, max: maxValue, step: step }),
    );
  });

  it("month field with datetime value attr", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="month" value="2004-06" />';
    const value = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.monthField("post", "written_on", { value: value }));
  });

  it("month field with timewithzone value", () => {
    const previousTimeZone = zone();
    setZone("UTC");
    try {
      const expected =
        '<input id="post_written_on" name="post[written_on]" type="month" value="2004-06" />';
      post.written_on = (zone() as TimeZone).parse("2004-06-15 15:30:45");
      assertDomEqual(expected, view.monthField("post", "written_on"));
    } finally {
      setZone(previousTimeZone);
    }
  });

  it("week field with datetime value", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="week" value="2004-W25" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.weekField("post", "written_on"));
  });

  it("week field with extra attrs", () => {
    const expected =
      '<input id="post_written_on" step="2" max="2010-W51" min="2000-W06" name="post[written_on]" type="week" value="2004-W25" />';
    post.written_on = DateTime.civil(2004, 6, 15, 1, 2, 3);
    const minValue = DateTime.civil(2000, 2, 13);
    const maxValue = DateTime.civil(2010, 12, 23);
    const step = 2;
    assertDomEqual(
      expected,
      view.weekField("post", "written_on", { min: minValue, max: maxValue, step: step }),
    );
  });

  it("week field with datetime value attr", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="week" value="2004-W25" />';
    const value = DateTime.civil(2004, 6, 15, 1, 2, 3);
    assertDomEqual(expected, view.weekField("post", "written_on", { value: value }));
  });

  it("week field with timewithzone value", () => {
    const previousTimeZone = zone();
    setZone("UTC");
    try {
      const expected =
        '<input id="post_written_on" name="post[written_on]" type="week" value="2004-W25" />';
      post.written_on = (zone() as TimeZone).parse("2004-06-15 15:30:45");
      assertDomEqual(expected, view.weekField("post", "written_on"));
    } finally {
      setZone(previousTimeZone);
    }
  });

  it("week field week number base", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="week" value="2015-W01" />';
    post.written_on = DateTime.civil(2015, 1, 1, 1, 2, 3);
    assertDomEqual(expected, view.weekField("post", "written_on"));
  });

  it("week field with iso week year boundary", () => {
    const expected =
      '<input id="post_written_on" name="post[written_on]" type="week" value="2015-W53" />';
    post.written_on = DateTime.civil(2016, 1, 1, 1, 2, 3);
    assertDomEqual(expected, view.weekField("post", "written_on"));
  });

  it("explicit name", () => {
    assertDomEqual(
      '<input id="post_title" name="dont guess" type="text" value="Hello World" />',
      view.textField("post", "title", { name: "dont guess" }),
    );
    assertDomEqual(
      '<textarea id="post_body" name="really!">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body", { name: "really!" }),
    );
    assertDomEqual(
      '<input name="i mean it" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_secret" name="i mean it" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { name: "i mean it" }),
    );
  });

  it("explicit id", () => {
    assertDomEqual(
      '<input id="dont guess" name="post[title]" type="text" value="Hello World" />',
      view.textField("post", "title", { id: "dont guess" }),
    );
    assertDomEqual(
      '<textarea id="really!" name="post[body]">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body", { id: "really!" }),
    );
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="i mean it" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { id: "i mean it" }),
    );
  });

  it("nil id", () => {
    assertDomEqual(
      '<input name="post[title]" type="text" value="Hello World" />',
      view.textField("post", "title", { id: null }),
    );
    assertDomEqual(
      '<textarea name="post[body]">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body", { id: null }),
    );
    assertDomEqual(
      '<input name="post[secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" name="post[secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { id: null }),
    );
    assertDomEqual(
      '<input type="radio" name="post[secret]" value="0" />',
      view.radioButton("post", "secret", "0", { id: null }),
    );
    assertDomEqual(
      '<select name="post[secret]"></select>',
      view.select("post", "secret", [], {}, { id: null }),
    );
  });

  it("index", () => {
    assertDomEqual(
      '<input name="post[5][title]" id="post_5_title" type="text" value="Hello World" />',
      view.textField("post", "title", { index: 5 }),
    );
    assertDomEqual(
      '<textarea name="post[5][body]" id="post_5_body">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body", { index: 5 }),
    );
    assertDomEqual(
      '<input name="post[5][secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_5_secret" name="post[5][secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { index: 5 }),
    );
    assertDomEqual(
      view.textField("post", "title", { index: 5 }),
      view.textField("post", "title", { index: 5 }),
    );
    assertDomEqual(
      view.textarea("post", "body", { index: 5 }),
      view.textarea("post", "body", { index: 5 }),
    );
    assertDomEqual(
      view.checkbox("post", "secret", { index: 5 }),
      view.checkbox("post", "secret", { index: 5 }),
    );
  });

  it("index with nil id", () => {
    assertDomEqual(
      '<input name="post[5][title]" type="text" value="Hello World" />',
      view.textField("post", "title", { index: 5, id: null }),
    );
    assertDomEqual(
      '<textarea name="post[5][body]">\nBack to the hill and over it again!</textarea>',
      view.textarea("post", "body", { index: 5, id: null }),
    );
    assertDomEqual(
      '<input name="post[5][secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" name="post[5][secret]" type="checkbox" value="1" />',
      view.checkbox("post", "secret", { index: 5, id: null }),
    );
  });

  it("auto index", () => {
    const pid = 123;
    assertDomEqual(`<label for="post_${pid}_title">Title</label>`, view.label("post[]", "title"));
    assertDomEqual(
      `<input id="post_${pid}_title" name="post[${pid}][title]" type="text" value="Hello World" />`,
      view.textField("post[]", "title"),
    );
    assertDomEqual(
      `<textarea id="post_${pid}_body" name="post[${pid}][body]">\nBack to the hill and over it again!</textarea>`,
      view.textarea("post[]", "body"),
    );
    assertDomEqual(
      `<input name="post[${pid}][secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" id="post_${pid}_secret" name="post[${pid}][secret]" type="checkbox" value="1" />`,
      view.checkbox("post[]", "secret"),
    );
    assertDomEqual(
      `<input checked="checked" id="post_${pid}_title_hello_world" name="post[${pid}][title]" type="radio" value="Hello World" />`,
      view.radioButton("post[]", "title", "Hello World"),
    );
    assertDomEqual(
      `<input id="post_${pid}_title_goodbye_world" name="post[${pid}][title]" type="radio" value="Goodbye World" />`,
      view.radioButton("post[]", "title", "Goodbye World"),
    );
  });

  it("auto index with nil id", () => {
    const pid = 123;
    assertDomEqual(
      `<input name="post[${pid}][title]" type="text" value="Hello World" />`,
      view.textField("post[]", "title", { id: null }),
    );
    assertDomEqual(
      `<textarea name="post[${pid}][body]">\nBack to the hill and over it again!</textarea>`,
      view.textarea("post[]", "body", { id: null }),
    );
    assertDomEqual(
      `<input name="post[${pid}][secret]" type="hidden" value="0" autocomplete="off" /><input checked="checked" name="post[${pid}][secret]" type="checkbox" value="1" />`,
      view.checkbox("post[]", "secret", { id: null }),
    );
    assertDomEqual(
      `<input checked="checked" name="post[${pid}][title]" type="radio" value="Hello World" />`,
      view.radioButton("post[]", "title", "Hello World", { id: null }),
    );
    assertDomEqual(
      `<input name="post[${pid}][title]" type="radio" value="Goodbye World" />`,
      view.radioButton("post[]", "title", "Goodbye World", { id: null }),
    );
  });

  it("url field", () => {
    const expected = '<input id="user_homepage" name="user[homepage]" type="url" />';
    assertDomEqual(expected, view.urlField("user", "homepage"));
  });

  it("email field", () => {
    const expected = '<input id="user_address" name="user[address]" type="email" />';
    assertDomEqual(expected, view.emailField("user", "address"));
  });

  it("number field", () => {
    let expected =
      '<input name="order[quantity]" max="9" id="order_quantity" type="number" min="1" />';
    assertDomEqual(expected, view.numberField("order", "quantity", { in: new Range(1, 10, true) }));
    expected =
      '<input name="order[quantity]" size="30" max="9" id="order_quantity" type="number" min="1" />';
    assertDomEqual(
      expected,
      view.numberField("order", "quantity", { size: 30, in: new Range(1, 10, true) }),
    );
  });

  it("range input", () => {
    let expected =
      '<input name="hifi[volume]" step="0.1" max="11" id="hifi_volume" type="range" min="0" />';
    assertDomEqual(
      expected,
      view.rangeField("hifi", "volume", { in: new Range(0, 11), step: 0.1 }),
    );
    expected =
      '<input name="hifi[volume]" step="0.1" size="30" max="11" id="hifi_volume" type="range" min="0" />';
    assertDomEqual(
      expected,
      view.rangeField("hifi", "volume", { size: 30, in: new Range(0, 11), step: 0.1 }),
    );
  });

  it("field id with model", () => {
    const value = view.fieldId(new Post(), "title");

    expect(value).toBe("post_title");
  });

  it("field id with predicate method", () => {
    const value = view.fieldId(new Post(), "secret?");

    expect(value).toBe("post_secret");
  });

  function tag(): { span(content: unknown, options: Record<string, unknown>): unknown } {
    return view.tag();
  }

  const editPost = (block: () => string) =>
    wholeForm("/posts/123", "edit_post_123", "edit_post", { method: "patch" }, block);
  const titleInput = '<input name="post[title]" type="text" id="post_title" value="Hello World" />';
  const authorName =
    '<input id="post_author_attributes_name" name="post[author_attributes][name]" type="text" value="author #321" />';
  const authorId =
    '<input id="post_author_attributes_id" name="post[author_attributes][id]" type="hidden" value="321" autocomplete="off" />';
  const commentName = (i: number, value: string) =>
    `<input id="post_comments_attributes_${i}_name" name="post[comments_attributes][${i}][name]" type="text" value="${value}" />`;
  const commentId = (i: number, value: number) =>
    `<input id="post_comments_attributes_${i}_id" name="post[comments_attributes][${i}][id]" type="hidden" value="${value}" autocomplete="off" />`;

  it("form for requires block", async () => {
    const error = await assertRaises([ArgumentError], {}, async () => {
      await formFor(post, { html: { id: "create-post" } });
    });
    assertEqual("Missing block", error.message);
  });

  it("form for requires arguments", async () => {
    let error = await assertRaises([ArgumentError], {}, async () => {
      await formFor(null, { html: { id: "create-post" } }, () => {});
    });
    assertEqual("First argument in form cannot contain nil or be empty", error.message);

    error = await assertRaises([ArgumentError], {}, async () => {
      await formFor([null, null], { html: { id: "create-post" } }, () => {});
    });
    assertEqual("First argument in form cannot contain nil or be empty", error.message);
  });

  it("form for text area alias", async () => {
    await formFor(post, { html: { id: "create-post" } }, (f) => {
      concat(f.textArea("body"));
    });

    const expected = wholeForm(
      "/posts/123",
      "create-post",
      "edit_post",
      { method: "patch" },
      () =>
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with file field generate multipart", async () => {
    await formFor(post, { html: { id: "create-post" } }, (f) => {
      concat(f.fileField("file"));
    });

    const expected = wholeForm(
      "/posts/123",
      "create-post",
      "edit_post",
      { method: "patch", multipart: true },
      () => "<input name='post[file]' type='file' id='post_file' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for false url", async () => {
    await formFor(new Post(), { url: false }, () => {});

    assertDomEqual(wholeForm(null, "new_post", "new_post"), rendered);
  });

  it("form for false action", async () => {
    await formFor(new Post(), { html: { action: false } }, () => {});

    assertDomEqual(wholeForm(null, "new_post", "new_post"), rendered);
  });

  it("form for field id", async () => {
    await formFor(new Post(), {}, (form) => {
      concat(form.label("title"));
      concat(form.textField("title", { aria: { describedby: form.fieldId("title", "error") } }));
      concat(tag().span("is blank", { id: form.fieldId("title", "error") }));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        '<label for="post_title">Title</label>' +
        '<input id="post_title" name="post[title]" type="text" aria-describedby="post_title_error">' +
        '<span id="post_title_error">is blank</span>',
    );

    assertDomEqual(expected, rendered);
  });

  it("form for field id with index", async () => {
    await formFor(new Post(), { index: 1 }, (form) => {
      concat(form.textField("title", { aria: { describedby: form.fieldId("title", "error") } }));
      concat(tag().span("is blank", { id: form.fieldId("title", "error") }));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        '<input id="post_1_title" name="post[1][title]" type="text" aria-describedby="post_1_title_error">' +
        '<span id="post_1_title_error">is blank</span>',
    );

    assertDomEqual(expected, rendered);
  });

  it("form for field name with blank as", async () => {
    await formFor(new Post(), { as: "" }, (form) => {
      concat(form.textField("title", { name: form.fieldName("title") }));
    });

    const expected = wholeForm(
      "/posts",
      "new_",
      "new_",
      {},
      () => '<input id="title" name="title" type="text">',
    );

    assertDomEqual(expected, rendered);
  });

  it("form for field id with namespace", async () => {
    await formFor(new Post(), { namespace: "special" }, (form) => {
      concat(form.label("title"));
      concat(form.textField("title", { aria: { describedby: form.fieldId("title", "error") } }));
      concat(tag().span("is blank", { id: form.fieldId("title", "error") }));
    });

    const expected = wholeForm(
      "/posts",
      "special_new_post",
      "new_post",
      {},
      () =>
        '<label for="special_post_title">Title</label>' +
        '<input id="special_post_title" name="post[title]" type="text" aria-describedby="special_post_title_error">' +
        '<span id="special_post_title_error">is blank</span>',
    );

    assertDomEqual(expected, rendered);
  });

  it("form for field name with blank as and multiple", async () => {
    await formFor(new Post(), { as: "" }, (form) => {
      concat(form.textField("title", { name: form.fieldName("title", { multiple: true }) }));
    });

    const expected = wholeForm(
      "/posts",
      "new_",
      "new_",
      {},
      () => '<input id="title" name="title[]" type="text">',
    );

    assertDomEqual(expected, rendered);
  });

  async function assertFieldNameForm(
    options: Record<string, unknown>,
    fieldName: (form: FormBuilder) => string,
    expectedInput: string,
  ): Promise<void> {
    await formFor(new Post(), options, (form) => {
      concat(form.textField("title", { name: fieldName(form) }));
    });

    assertDomEqual(
      wholeForm("/posts", "new_post", "new_post", {}, () => expectedInput),
      rendered,
    );
  }

  it("form for field name without method names or multiple or index", async () => {
    await assertFieldNameForm(
      {},
      (form) => form.fieldName("title"),
      '<input id="post_title" name="post[title]" type="text">',
    );
  });

  it("form for field name without method names and multiple", async () => {
    await assertFieldNameForm(
      {},
      (form) => form.fieldName("title", { multiple: true }),
      '<input id="post_title" name="post[title][]" type="text">',
    );
  });

  it("form for field name without method names and index", async () => {
    await assertFieldNameForm(
      { index: 1 },
      (form) => form.fieldName("title"),
      '<input id="post_1_title" name="post[1][title]" type="text">',
    );
  });

  it("form for field name without method names and index and multiple", async () => {
    await assertFieldNameForm(
      { index: 1 },
      (form) => form.fieldName("title", { multiple: true }),
      '<input id="post_1_title" name="post[1][title][]" type="text">',
    );
  });

  it("form for field name with method names", async () => {
    await assertFieldNameForm(
      {},
      (form) => form.fieldName("title", "subtitle"),
      '<input id="post_title" name="post[title][subtitle]" type="text">',
    );
  });

  it("form for field name with method names and index", async () => {
    await assertFieldNameForm(
      { index: 1 },
      (form) => form.fieldName("title", "subtitle"),
      '<input id="post_1_title" name="post[1][title][subtitle]" type="text">',
    );
  });

  it("form for field name with method names and multiple", async () => {
    await assertFieldNameForm(
      {},
      (form) => form.fieldName("title", "subtitle", { multiple: true }),
      '<input id="post_title" name="post[title][subtitle][]" type="text">',
    );
  });

  it("form for field name with method names and multiple and index", async () => {
    await assertFieldNameForm(
      { index: 1 },
      (form) => form.fieldName("title", "subtitle", { multiple: true }),
      '<input id="post_1_title" name="post[1][title][subtitle][]" type="text">',
    );
  });

  it("form for field id with namespace and index", async () => {
    await formFor(new Post(), { namespace: "special", index: 1 }, (form) => {
      concat(form.textField("title", { aria: { describedby: form.fieldId("title", "error") } }));
      concat(tag().span("is blank", { id: form.fieldId("title", "error") }));
    });

    const expected = wholeForm(
      "/posts",
      "special_new_post",
      "new_post",
      {},
      () =>
        '<input id="special_post_1_title" name="post[1][title]" type="text" aria-describedby="special_post_1_title_error">' +
        '<span id="special_post_1_title_error">is blank</span>',
    );

    assertDomEqual(expected, rendered);
  });

  async function assertNestedAttributesField(
    call: (commentForm: FormBuilder) => unknown,
    expectedText: string,
  ): Promise<void> {
    const [post, comment, tag] = [new Post(), new Comment(), new Tag()];
    comment.relevances = [tag];
    post.comments = [comment];
    await formFor(post, {}, async (form) => {
      return await form.fieldsFor("comments", null, null, (commentForm) => {
        concat(call(commentForm));
      });
    });

    assertDomEqual(
      wholeForm("/posts", "new_post", "new_post", {}, () => expectedText),
      rendered,
    );
  }

  it("form for with nested attributes field id", async () => {
    await assertNestedAttributesField(
      (f) => f.fieldId("relevances_attributes"),
      "post_comments_attributes_0_relevances_attributes",
    );
  });

  it("form for with nested attributes field name", async () => {
    await assertNestedAttributesField(
      (f) => f.fieldName("relevances_attributes"),
      "post[comments_attributes][0][relevances_attributes]",
    );
  });

  it("form for with nested attributes field name multiple", async () => {
    await assertNestedAttributesField(
      (f) => f.fieldName("relevances_attributes", { multiple: true }),
      "post[comments_attributes][0][relevances_attributes][]",
    );
  });

  it("button with method name", async () => {
    await formFor(post, {}, async (f) => {
      concat(await f.button(":secret", { value: true }));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        `<button type="submit" id="post_secret" name="post[secret]" value="true">Update Post</button>`,
    );

    assertDomEqual(expected, rendered);
  });

  it("button with method name and attributes", async () => {
    await formFor(post, {}, async (f) => {
      concat(
        await f.button(":secret", {
          value: true,
          id: "not_generated",
          name: "post[not_generated]",
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        `<button type="submit" id="not_generated" name="post[not_generated]" value="true">Update Post</button>`,
    );

    assertDomEqual(expected, rendered);
  });

  it("button with method name and block", async () => {
    await formFor(post, {}, async (f) => {
      concat(await f.button(":secret", { value: true }, () => "Update secret Post"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        `<button type="submit" id="post_secret" name="post[secret]" value="true">Update secret Post</button>`,
    );

    assertDomEqual(expected, rendered);
  });

  it("button with get formmethod attribute", async () => {
    await formFor(post, { as: "another_post" }, async (f) => {
      concat(await f.button("GET", { formmethod: "get" }));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_another_post",
      "edit_another_post",
      { method: "patch" },
      () => "<button type='submit' formmethod='get' name='button'>GET</button>",
    );

    assertDomEqual(expected, rendered);
  });

  it("button with post formmethod attribute", async () => {
    await formFor(post, { as: "another_post" }, async (f) => {
      concat(await f.button("POST", { formmethod: "post" }));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_another_post",
      "edit_another_post",
      { method: "patch" },
      () => "<button type='submit' formmethod='post' name='button'>POST</button>",
    );

    assertDomEqual(expected, rendered);
  });

  it("button with other formmethod attribute", async () => {
    await formFor(post, { as: "another_post" }, async (f) => {
      concat(await f.button("Delete", { formmethod: "delete" }));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_another_post",
      "edit_another_post",
      { method: "patch" },
      () => "<button type='submit' formmethod='post' name='_method' value='delete'>Delete</button>",
    );

    assertDomEqual(expected, rendered);
  });

  it("button with other formmethod attribute and name", async () => {
    await formFor(post, { as: "another_post" }, async (f) => {
      concat(await f.button("Delete", { formmethod: "delete", name: "existing" }));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_another_post",
      "edit_another_post",
      { method: "patch" },
      () => "<button type='submit' formmethod='delete' name='existing'>Delete</button>",
    );

    assertDomEqual(expected, rendered);
  });

  it("button with other formmethod attribute and value", async () => {
    await formFor(post, { as: "another_post" }, async (f) => {
      concat(await f.button("Delete", { formmethod: "delete", value: "existing" }));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_another_post",
      "edit_another_post",
      { method: "patch" },
      () =>
        "<button type='submit' formmethod='delete' name='button' value='existing'>Delete</button>",
    );

    assertDomEqual(expected, rendered);
  });

  class LabelledFormBuilder extends FormBuilder {
    static {
      for (const selector of this.fieldHelpers.filter((helper) => helper !== "hiddenField")) {
        const zuper = (
          FormBuilder.prototype as unknown as Record<string, (...args: unknown[]) => unknown>
        )[selector];
        (this.prototype as unknown as Record<string, (...args: unknown[]) => unknown>)[selector] =
          function (this: FormBuilder, ...args: unknown[]) {
            return htmlSafe(
              `<label for='${String(args[0])}'>${humanize(String(args[0]))}:</label> ` +
                String(zuper.apply(this, args)) +
                "<br/>",
            );
          };
      }
    }
  }

  it("default form builder", async () => {
    const base = Base as unknown as { defaultFormBuilder: unknown };
    const oldDefaultFormBuilder = base.defaultFormBuilder;
    base.defaultFormBuilder = LabelledFormBuilder;
    try {
      await formFor(post, {}, (f) => {
        concat(f.textField("title"));
        concat(f.textarea("body"));
        concat(f.checkbox("secret"));
      });

      const expected = editPost(
        () =>
          "<label for='title'>Title:</label> <input name='post[title]' type='text' id='post_title' value='Hello World' /><br/>" +
          "<label for='body'>Body:</label> <textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea><br/>" +
          "<label for='secret'>Secret:</label> <input name='post[secret]' type='hidden' value='0' autocomplete='off' /><input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' /><br/>",
      );

      assertDomEqual(expected, rendered);
    } finally {
      base.defaultFormBuilder = oldDefaultFormBuilder;
    }
  });

  it("lazy loading default form builder", async () => {
    constSet(TopLevel, "FormHelperTest", { LabelledFormBuilder });
    const base = Base as unknown as { defaultFormBuilder: unknown };
    const oldDefaultFormBuilder = base.defaultFormBuilder;
    base.defaultFormBuilder = "FormHelperTest::LabelledFormBuilder";
    try {
      await formFor(post, {}, (f) => {
        concat(f.textField("title"));
      });

      const expected = editPost(
        () =>
          "<label for='title'>Title:</label> <input name='post[title]' type='text' id='post_title' value='Hello World' /><br/>",
      );

      assertDomEqual(expected, rendered);
    } finally {
      base.defaultFormBuilder = oldDefaultFormBuilder;
    }
  });

  it("form builder override", async () => {
    view.defaultFormBuilder = LabelledFormBuilder;

    rendered = await view.fieldsFor("post", post, {}, (f) => {
      concat(f.textField("title"));
    });

    const expected =
      "<label for='title'>Title:</label> <input name='post[title]' type='text' id='post_title' value='Hello World' /><br/>";

    assertDomEqual(expected, rendered);
  });

  it("form for with labelled builder", async () => {
    await formFor(post, { builder: LabelledFormBuilder }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = editPost(
      () =>
        "<label for='title'>Title:</label> <input name='post[title]' type='text' id='post_title' value='Hello World' /><br/>" +
        "<label for='body'>Body:</label> <textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea><br/>" +
        "<label for='secret'>Secret:</label> <input name='post[secret]' type='hidden' value='0' autocomplete='off' /><input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' /><br/>",
    );

    assertDomEqual(expected, rendered);
  });

  it("fields for with labelled builder", async () => {
    rendered = await view.fieldsFor("post", post, { builder: LabelledFormBuilder }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<label for='title'>Title:</label> <input name='post[title]' type='text' id='post_title' value='Hello World' /><br/>" +
      "<label for='body'>Body:</label> <textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea><br/>" +
      "<label for='secret'>Secret:</label> <input name='post[secret]' type='hidden' value='0' autocomplete='off' /><input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' /><br/>";

    assertDomEqual(expected, rendered);
  });

  it("form for with labelled builder with nested fields for without options hash", async () => {
    let klass: unknown = null;

    await formFor(post, { builder: LabelledFormBuilder }, async (f) => {
      await f.fieldsFor("comments", new Comment(), null, (nestedFields) => {
        klass = nestedFields.constructor;
        return "";
      });
    });

    expect(klass).toBe(LabelledFormBuilder);
  });

  it("form for with labelled builder with nested fields for with options hash", async () => {
    let klass: unknown = null;

    await formFor(post, { builder: LabelledFormBuilder }, async (f) => {
      await f.fieldsFor("comments", new Comment(), { index: "foo" }, (nestedFields) => {
        klass = nestedFields.constructor;
        return "";
      });
    });

    expect(klass).toBe(LabelledFormBuilder);
  });

  it("form for with labelled builder path", async () => {
    let path: unknown = null;

    await formFor(post, { builder: LabelledFormBuilder }, (f) => {
      path = f.toPartialPath();
      return "";
    });

    expect(path).toBe("labelled_form");
  });

  class LabelledFormBuilderSubclass extends LabelledFormBuilder {}

  it("to partial path for subclass without builder suffix", async () => {
    let path: unknown = null;

    await formFor(post, { builder: LabelledFormBuilderSubclass }, (f) => {
      path = f.toPartialPath();
      return "";
    });

    expect(path).toBe("labelled_form_builder_subclass");
  });

  it("form for with labelled builder with nested fields for with custom builder", async () => {
    let klass: unknown = null;

    await formFor(post, { builder: LabelledFormBuilder }, async (f) => {
      await f.fieldsFor(
        "comments",
        new Comment(),
        { builder: LabelledFormBuilderSubclass },
        (nestedFields) => {
          klass = nestedFields.constructor;
          return "";
        },
      );
    });

    expect(klass).toBe(LabelledFormBuilderSubclass);
  });

  it("form for with html options adds options to form tag", async () => {
    await formFor(
      post,
      { html: { id: "some_form", class: "some_class", multipart: true } },
      () => {},
    );
    const expected = wholeForm("/posts/123", "some_form", "some_class", {
      method: "patch",
      multipart: "multipart/form-data",
    });

    assertDomEqual(expected, rendered);
  });

  it("form for with string url option", async () => {
    await formFor(post, { url: "http://www.otherdomain.com" }, () => {});

    assertDomEqual(
      wholeForm("http://www.otherdomain.com", "edit_post_123", "edit_post", { method: "patch" }),
      rendered,
    );
  });

  it("form for with record url option", async () => {
    await formFor(post, { url: post }, () => {});

    const expected = wholeForm("/posts/123", "edit_post_123", "edit_post", { method: "patch" });
    assertDomEqual(expected, rendered);
  });

  it("form for with existing object", async () => {
    await formFor(post, {}, () => {});

    const expected = wholeForm("/posts/123", "edit_post_123", "edit_post", { method: "patch" });
    assertDomEqual(expected, rendered);
  });

  it("form for with new object", async () => {
    const post = new Post();
    post.persisted = false;
    (post as unknown as { toKey(): null }).toKey = () => null;

    await formFor(post, {}, () => {});

    const expected = wholeForm("/posts", "new_post", "new_post");
    assertDomEqual(expected, rendered);
  });

  it("form for with hash url option", async () => {
    await formFor(post, { url: { controller: "controller", action: "action" } }, () => {});

    expect(urlForOptions["controller"]).toBe("controller");
    expect(urlForOptions["action"]).toBe("action");
  });

  it("form for with existing object in list", async () => {
    comment.save();
    await formFor([post, comment], {}, () => {});

    const expected = wholeForm(
      view.postCommentPath(post, comment) as string,
      "edit_comment_1",
      "edit_comment",
      { method: "patch" },
    );
    assertDomEqual(expected, rendered);
  });

  it("form for with new object in list", async () => {
    await formFor([post, comment], {}, () => {});

    const expected = wholeForm(view.postCommentsPath(post) as string, "new_comment", "new_comment");
    assertDomEqual(expected, rendered);
  });

  it("form for with existing object and namespace in list", async () => {
    comment.save();
    await formFor([Symbol.for("admin"), post, comment], {}, () => {});

    const expected = wholeForm(
      view.adminPostCommentPath(post, comment) as string,
      "edit_comment_1",
      "edit_comment",
      { method: "patch" },
    );
    assertDomEqual(expected, rendered);
  });

  it("form for with new object and namespace in list", async () => {
    await formFor([Symbol.for("admin"), post, comment], {}, () => {});

    const expected = wholeForm(
      view.adminPostCommentsPath(post) as string,
      "new_comment",
      "new_comment",
    );
    assertDomEqual(expected, rendered);
  });

  it("form for with new cpk model", async () => {
    await formFor(new Cpk.Book(), {}, () => {});

    const expected = wholeForm("/cpk/books", "new_cpk_book", "new_cpk_book", { method: "post" });
    assertDomEqual(expected, rendered);
  });

  it("form for with persisted cpk model", async () => {
    await formFor(new Cpk.Book({ id: [1, 2], title: "Some book" }), {}, () => {});

    const expected = wholeForm("/cpk/books/1-2", "edit_cpk_book_1_2", "edit_cpk_book", {
      method: "patch",
    });
    assertDomEqual(expected, rendered);
  });

  it("form for with existing object and custom url", async () => {
    await formFor(post, { url: "/super_posts" }, () => {});

    const expected = wholeForm("/super_posts", "edit_post_123", "edit_post", { method: "patch" });
    assertDomEqual(expected, rendered);
  });

  it("form for with default method as patch", async () => {
    await formFor(post, {}, () => {});
    const expected = wholeForm("/posts/123", "edit_post_123", "edit_post", { method: "patch" });
    assertDomEqual(expected, rendered);
  });

  it("form for with data attributes", async () => {
    await formFor(post, { data: { behavior: "stuff" }, remote: true }, () => {});
    expect(String(rendered)).toMatch(/data-behavior="stuff"/);
    expect(String(rendered)).toMatch(/data-remote="true"/);
  });

  it("fields for returns block result", async () => {
    const output = await view.fieldsFor(new Post(), null, {}, () => "fields");
    expect(String(output)).toBe("fields");
  });

  it("form for only instantiates builder once", async () => {
    let initializationCount = 0;
    const builderClass = class extends FormBuilder {
      constructor(...args: ConstructorParameters<typeof FormBuilder>) {
        super(...args);
        initializationCount += 1;
      }
    };

    await formFor(post, { builder: builderClass }, () => {});
    expect(initializationCount, "form builder instantiated more than once").toBe(1);
  });

  it("lazy loading form builder override", async () => {
    constSet(TopLevel, "FormHelperTest", { LabelledFormBuilder });
    view.defaultFormBuilder = "FormHelperTest::LabelledFormBuilder";

    rendered = await view.fieldsFor("post", post, {}, (f) => {
      concat(f.textField("title"));
    });

    const expected =
      "<label for='title'>Title:</label> <input name='post[title]' type='text' id='post_title' value='Hello World' /><br/>";

    assertDomEqual(expected, rendered);
  });

  it("nested fields for", async () => {
    comment.body = "Hello World";
    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor(comment, null, null, (c) => {
          concat(c.textField("body"));
        }),
      );
    });

    const expected = editPost(
      () =>
        "<input name='post[comment][body]' type='text' id='post_comment_body' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for field id", async () => {
    await formFor(post, {}, async (form) => {
      concat(
        await form.fieldsFor("comment_attributes", comment, null, (c) => {
          concat(c.fieldId("body"));
        }),
      );
    });

    assertDomEqual(
      editPost(() => "post_comment_attributes_body"),
      rendered,
    );
  });

  it("nested fields for field id with index override", async () => {
    await formFor(post, {}, async (form) => {
      concat(
        await form.fieldsFor("comment_attributes", comment, { index: 1 }, (c) => {
          concat(c.fieldId("body"));
        }),
      );
    });

    assertDomEqual(
      editPost(() => "post_comment_attributes_1_body"),
      rendered,
    );
  });

  it("deep nested fields for", async () => {
    comment.save();
    await formFor("posts", {}, async (f) => {
      return await f.fieldsFor("post[]", post, null, async (f2) => {
        f2.textField("id");
        for (const comment of post.comments as Comment[]) {
          concat(
            await f2.fieldsFor("comment[]", comment, null, (c) => {
              concat(c.textField("name"));
            }),
          );
        }
      });
    });

    const expected = wholeForm(
      "/",
      null,
      null,
      {},
      () =>
        "<input name='posts[post][0][comment][1][name]' type='text' id='posts_post_0_comment_1_name' value='comment #1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with index and parent fields", async () => {
    await formFor(post, { index: 1 }, async (c) => {
      concat(c.textField("title"));
      concat(
        await c.fieldsFor("comment", comment, { index: 1 }, (r) => {
          concat(r.textField("name"));
        }),
      );
    });

    const expected = editPost(
      () =>
        "<input name='post[1][title]' type='text' id='post_1_title' value='Hello World' />" +
        "<input name='post[1][comment][1][name]' type='text' id='post_1_comment_1_name' value='new comment' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with index and nested fields for", async () => {
    rendered = await formFor(post, { index: 1 }, async (f) => {
      concat(
        await f.fieldsFor("comment", post, null, (c) => {
          concat(c.textField("title"));
        }),
      );
    });

    const expected = editPost(
      () =>
        "<input name='post[1][comment][title]' type='text' id='post_1_comment_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with nested collections", async () => {
    await formFor(post, { as: "post[]" }, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("comment[]", comment, null, (c) => {
          concat(c.textField("name"));
        }),
      );
      concat(f.textField("body"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post[]",
      "edit_post[]",
      { method: "patch" },
      () =>
        "<input name='post[123][title]' type='text' id='post_123_title' value='Hello World' />" +
        "<input name='post[123][comment][][name]' type='text' id='post_123_comment__name' value='new comment' />" +
        "<input name='post[123][body]' type='text' id='post_123_body' value='Back to the hill and over it again!' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with index on both", async () => {
    await formFor(post, { index: 1 }, async (f) => {
      concat(
        await f.fieldsFor("comment", post, { index: 5 }, (c) => {
          concat(c.textField("title"));
        }),
      );
    });

    const expected = editPost(
      () =>
        "<input name='post[1][comment][5][title]' type='text' id='post_1_comment_5_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with auto index", async () => {
    await formFor(post, { as: "post[]" }, async (f) => {
      concat(
        await f.fieldsFor("comment", post, null, (c) => {
          concat(c.textField("title"));
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post[]",
      "edit_post[]",
      { method: "patch" },
      () =>
        "<input name='post[123][comment][title]' type='text' id='post_123_comment_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with index radio button", async () => {
    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("comment", post, { index: 5 }, (c) => {
          concat(c.radioButton("title", "hello"));
        }),
      );
    });

    const expected = editPost(
      () =>
        "<input name='post[comment][5][title]' type='radio' id='post_comment_5_title_hello' value='hello' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with auto index on both", async () => {
    await formFor(post, { as: "post[]" }, async (f) => {
      concat(
        await f.fieldsFor("comment[]", post, null, (c) => {
          concat(c.textField("title"));
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post[]",
      "edit_post[]",
      { method: "patch" },
      () =>
        "<input name='post[123][comment][123][title]' type='text' id='post_123_comment_123_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with index and auto index", async () => {
    await formFor(post, { as: "post[]" }, async (f) => {
      concat(
        await f.fieldsFor("comment", post, { index: 5 }, (c) => {
          concat(c.textField("title"));
        }),
      );
    });

    let expected = wholeForm(
      "/posts/123",
      "edit_post[]",
      "edit_post[]",
      { method: "patch" },
      () =>
        "<input name='post[123][comment][5][title]' type='text' id='post_123_comment_5_title' value='Hello World' />",
    );
    assertDomEqual(expected, rendered);

    await formFor(post, { as: "post", index: 1 }, async (f) => {
      concat(
        await f.fieldsFor("comment[]", post, null, (c) => {
          concat(c.textField("title"));
        }),
      );
    });

    expected = wholeForm(
      "/posts/123",
      "edit_post",
      "edit_post",
      { method: "patch" },
      () =>
        "<input name='post[1][comment][123][title]' type='text' id='post_1_comment_123_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with a new record on a nested attributes one to one association", async () => {
    post.author = new Author();

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          concat(af.textField("name"));
        }),
      );
    });

    const expected = editPost(
      () =>
        '<input name="post[title]" type="text" id="post_title" value="Hello World" />' +
        '<input id="post_author_attributes_name" name="post[author_attributes][name]" type="text" value="new author" />',
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with explicitly passed object on a nested attributes one to one association", async () => {
    await formFor(post, {}, async (f) => {
      await f.fieldsFor("author", new Author(123), null, (af) => {
        expect(af.object).not.toBeNull();
        expect((af.object as Author).id).toBe(123);
      });
    });
  });

  it("nested fields for with an existing record on a nested attributes one to one association", async () => {
    post.author = new Author(321);

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          concat(af.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(() => titleInput + authorName + authorId),
      rendered,
    );
  });

  it("nested fields for with an existing record on a nested attributes one to one association using erb and inline block", async () => {
    post.author = new Author(321);

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          return af.textField("name");
        }),
      );
    });

    assertDomEqual(
      editPost(() => titleInput + authorName + authorId),
      rendered,
    );
  });

  it("nested fields for with an existing record on a nested attributes one to one association with disabled hidden id", async () => {
    post.author = new Author(321);

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, { includeId: false }, (af) => {
          return af.textField("name");
        }),
      );
    });

    assertDomEqual(
      editPost(() => titleInput + authorName),
      rendered,
    );
  });

  it("nested fields for with an existing record on a nested attributes one to one association with disabled hidden id inherited", async () => {
    post.author = new Author(321);

    await formFor(post, { includeId: false }, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          return af.textField("name");
        }),
      );
    });

    assertDomEqual(
      editPost(() => titleInput + authorName),
      rendered,
    );
  });

  it("nested fields for with an existing record on a nested attributes one to one association with disabled hidden id override", async () => {
    post.author = new Author(321);

    await formFor(post, { includeId: false }, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, { includeId: true }, (af) => {
          return af.textField("name");
        }),
      );
    });

    assertDomEqual(
      editPost(() => titleInput + authorName + authorId),
      rendered,
    );
  });

  it("nested fields for with existing records on a nested attributes one to one association with explicit hidden field placement", async () => {
    post.author = new Author(321);

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          concat(af.hiddenField("id"));
          concat(af.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(() => titleInput + authorId + authorName),
      rendered,
    );
  });

  it("nested fields for with existing records on a nested attributes collection association with disabled hidden id", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    post.author = new Author(321);
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          concat(af.textField("name"));
        }),
      );
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, { includeId: false }, (cf) => {
            concat(cf.textField("name"));
          }),
        );
      }
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          authorName +
          authorId +
          commentName(0, "comment #1") +
          commentName(1, "comment #2"),
      ),
      rendered,
    );
  });

  it("nested fields for with existing records on a nested attributes collection association with disabled hidden id inherited", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    post.author = new Author(321);
    await formFor(post, { includeId: false }, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, null, (af) => {
          concat(af.textField("name"));
        }),
      );
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            concat(cf.textField("name"));
          }),
        );
      }
    });

    assertDomEqual(
      editPost(
        () => titleInput + authorName + commentName(0, "comment #1") + commentName(1, "comment #2"),
      ),
      rendered,
    );
  });

  it("nested fields for with existing records on a nested attributes collection association with disabled hidden id override", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    post.author = new Author(321);
    await formFor(post, { includeId: false }, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("author", null, { includeId: true }, (af) => {
          concat(af.textField("name"));
        }),
      );
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            concat(cf.textField("name"));
          }),
        );
      }
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          authorName +
          authorId +
          commentName(0, "comment #1") +
          commentName(1, "comment #2"),
      ),
      rendered,
    );
  });

  it("nested fields for with existing records on a nested attributes collection association using erb and inline block", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            return cf.textField("name");
          }),
        );
      }
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentName(0, "comment #1") +
          commentId(0, 1) +
          commentName(1, "comment #2") +
          commentId(1, 2),
      ),
      rendered,
    );
  });

  it("nested fields for with existing records on a nested attributes collection association with explicit hidden field placement", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            concat(cf.hiddenField("id"));
            concat(cf.textField("name"));
          }),
        );
      }
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentId(0, 1) +
          commentName(0, "comment #1") +
          commentId(1, 2) +
          commentName(1, "comment #2"),
      ),
      rendered,
    );
  });

  it("nested fields for with new records on a nested attributes collection association", async () => {
    post.comments = [new Comment(), new Comment()];
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            concat(cf.textField("name"));
          }),
        );
      }
    });

    assertDomEqual(
      editPost(() => titleInput + commentName(0, "new comment") + commentName(1, "new comment")),
      rendered,
    );
  });

  it("nested fields for with existing and new records on a nested attributes collection association", async () => {
    post.comments = [new Comment(321), new Comment()];
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            concat(cf.textField("name"));
          }),
        );
      }
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentName(0, "comment #321") +
          commentId(0, 321) +
          commentName(1, "new comment"),
      ),
      rendered,
    );
  });

  it("nested fields for with an empty supplied attributes collection", async () => {
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      await f.fieldsFor("comments", [], null, (cf) => {
        concat(cf.textField("name"));
      });
    });

    assertDomEqual(
      editPost(() => titleInput),
      rendered,
    );
  });

  it("nested fields for with existing records on a supplied nested attributes collection", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("comments", post.comments, null, (cf) => {
          concat(cf.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentName(0, "comment #1") +
          commentId(0, 1) +
          commentName(1, "comment #2") +
          commentId(1, 2),
      ),
      rendered,
    );
  });

  it("nested fields label translation with more than 10 records", async () => {
    post.comments = Array.from({ length: 11 }, (_, id) => new Comment(id + 1));

    const mock = new Mock();
    for (const _ of post.comments as Comment[]) {
      expectCalledWith(
        mock,
        ["post.comments.body", { default: [":comment.body", ""], scope: "helpers.label" }],
        { returns: "body" },
      );
    }

    await stub(I18n, "t", mock, [], async () => {
      await formFor(post, {}, async (f) => {
        await f.fieldsFor("comments", null, null, (cf) => {
          concat(cf.label("body"));
        });
      });
    });

    assertMock(mock);
  });

  it("nested fields for with existing records on a supplied nested attributes collection different from record one", async () => {
    const comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    post.comments = [];

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("comments", comments, null, (cf) => {
          concat(cf.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentName(0, "comment #1") +
          commentId(0, 1) +
          commentName(1, "comment #2") +
          commentId(1, 2),
      ),
      rendered,
    );
  });

  it("nested fields for on a nested attributes collection association yields only builder", async () => {
    post.comments = [new Comment(321), new Comment()];
    const yieldedComments: unknown[] = [];

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("comments", null, null, (cf) => {
          concat(cf.textField("name"));
          yieldedComments.push(cf.object);
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentName(0, "comment #321") +
          commentId(0, 321) +
          commentName(1, "new comment"),
      ),
      rendered,
    );
    expect(yieldedComments).toEqual(post.comments);
  });

  it("nested fields for with child index option override on a nested attributes collection association", async () => {
    post.comments = [];

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("comments", new Comment(321), { childIndex: "abc" }, (cf) => {
          concat(cf.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          '<input id="post_comments_attributes_abc_name" name="post[comments_attributes][abc][name]" type="text" value="comment #321" />' +
          '<input id="post_comments_attributes_abc_id" name="post[comments_attributes][abc][id]" type="hidden" value="321" autocomplete="off" />',
      ),
      rendered,
    );
  });

  it("nested fields for with child index as lambda option override on a nested attributes collection association", async () => {
    post.comments = [];

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("comments", new Comment(321), { childIndex: () => "abc" }, (cf) => {
          concat(cf.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          '<input id="post_comments_attributes_abc_name" name="post[comments_attributes][abc][name]" type="text" value="comment #321" />' +
          '<input id="post_comments_attributes_abc_id" name="post[comments_attributes][abc][id]" type="hidden" value="321" autocomplete="off" />',
      ),
      rendered,
    );
  });

  it("nested fields for index method with existing records on a nested attributes collection association", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));

    await formFor(post, {}, async (f) => {
      let expected = 0;
      for (const comment of post.comments as Comment[]) {
        await f.fieldsFor("comments", comment, null, (cf) => {
          expect(cf.index).toBe(expected);
          expected += 1;
        });
      }
    });
  });

  it("nested fields for index method with existing and new records on a nested attributes collection association", async () => {
    post.comments = [new Comment(321), new Comment()];

    await formFor(post, {}, async (f) => {
      let expected = 0;
      for (const comment of post.comments as Comment[]) {
        await f.fieldsFor("comments", comment, null, (cf) => {
          expect(cf.index).toBe(expected);
          expected += 1;
        });
      }
    });
  });

  it("nested fields for index method with existing records on a supplied nested attributes collection", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));

    await formFor(post, {}, async (f) => {
      let expected = 0;
      await f.fieldsFor("comments", post.comments, null, (cf) => {
        expect(cf.index).toBe(expected);
        expected += 1;
      });
    });
  });

  it("nested fields for index method with child index option override on a nested attributes collection association", async () => {
    post.comments = [];

    await formFor(post, {}, async (f) => {
      await f.fieldsFor("comments", new Comment(321), { childIndex: "abc" }, (cf) => {
        expect(cf.index).toBe("abc");
      });
    });
  });

  it("nested fields for arel like", async () => {
    post.comments = new ArelLike();

    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      concat(
        await f.fieldsFor("comments", post.comments, null, (cf) => {
          concat(cf.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          titleInput +
          commentName(0, "comment #1") +
          commentId(0, 1) +
          commentName(1, "comment #2") +
          commentId(1, 2),
      ),
      rendered,
    );
  });

  it("nested fields for with child index option override on a nested attributes collection association with proxy", async () => {
    post.comments = new FakeAssociationProxy();

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("comments", new Comment(321), { childIndex: "abc" }, (cf) => {
          concat(cf.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          '<input id="post_comments_attributes_abc_name" name="post[comments_attributes][abc][name]" type="text" value="comment #321" />' +
          '<input id="post_comments_attributes_abc_id" name="post[comments_attributes][abc][id]" type="hidden" value="321" autocomplete="off" />',
      ),
      rendered,
    );
  });

  it("nested fields uses unique indices for different collection associations", async () => {
    post.comments = [new Comment(321)];
    post.tags = [new Tag(123), new Tag(456)];
    const comments = post.comments as Comment[];
    const tags = post.tags as Tag[];
    comments[0].relevances = [];
    tags[0].relevances = [];
    tags[1].relevances = [];

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("comments", comments[0], null, async (cf) => {
          concat(cf.textField("name"));
          concat(
            await cf.fieldsFor("relevances", new CommentRelevance(314), null, (crf) => {
              concat(crf.textField("value"));
            }),
          );
        }),
      );
      concat(
        await f.fieldsFor("tags", tags[0], null, async (tf) => {
          concat(tf.textField("value"));
          concat(
            await tf.fieldsFor("relevances", new TagRelevance(3141), null, (trf) => {
              concat(trf.textField("value"));
            }),
          );
        }),
      );
      concat(
        await f.fieldsFor("tags", tags[1], null, async (tf) => {
          concat(tf.textField("value"));
          concat(
            await tf.fieldsFor("relevances", new TagRelevance(31415), null, (trf) => {
              concat(trf.textField("value"));
            }),
          );
        }),
      );
    });

    const expected = editPost(
      () =>
        '<input id="post_comments_attributes_0_name" name="post[comments_attributes][0][name]" type="text" value="comment #321" />' +
        '<input id="post_comments_attributes_0_relevances_attributes_0_value" name="post[comments_attributes][0][relevances_attributes][0][value]" type="text" value="commentrelevance #314" />' +
        '<input id="post_comments_attributes_0_relevances_attributes_0_id" name="post[comments_attributes][0][relevances_attributes][0][id]" type="hidden" value="314" autocomplete="off" />' +
        '<input id="post_comments_attributes_0_id" name="post[comments_attributes][0][id]" type="hidden" value="321" autocomplete="off" />' +
        '<input id="post_tags_attributes_0_value" name="post[tags_attributes][0][value]" type="text" value="tag #123" />' +
        '<input id="post_tags_attributes_0_relevances_attributes_0_value" name="post[tags_attributes][0][relevances_attributes][0][value]" type="text" value="tagrelevance #3141" />' +
        '<input id="post_tags_attributes_0_relevances_attributes_0_id" name="post[tags_attributes][0][relevances_attributes][0][id]" type="hidden" value="3141" autocomplete="off" />' +
        '<input id="post_tags_attributes_0_id" name="post[tags_attributes][0][id]" type="hidden" value="123" autocomplete="off" />' +
        '<input id="post_tags_attributes_1_value" name="post[tags_attributes][1][value]" type="text" value="tag #456" />' +
        '<input id="post_tags_attributes_1_relevances_attributes_0_value" name="post[tags_attributes][1][relevances_attributes][0][value]" type="text" value="tagrelevance #31415" />' +
        '<input id="post_tags_attributes_1_relevances_attributes_0_id" name="post[tags_attributes][1][relevances_attributes][0][id]" type="hidden" value="31415" autocomplete="off" />' +
        '<input id="post_tags_attributes_1_id" name="post[tags_attributes][1][id]" type="hidden" value="456" autocomplete="off" />',
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with hash like model", async () => {
    const author = new HashBackedAuthor();

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("author", author, null, (af) => {
          concat(af.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          '<input id="post_author_attributes_name" name="post[author_attributes][name]" type="text" value="hash backed author" />',
      ),
      rendered,
    );
  });

  it("nested fields for with hash with indifferent access like model and options", async () => {
    const author = new HashWithIndifferentAccessBackedAuthor();

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("author", author, {}, (af) => {
          concat(af.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(
        () =>
          '<input id="post_author_attributes_name" name="post[author_attributes][name]" type="text" value="hash backed author" />',
      ),
      rendered,
    );
  });

  it("nested fields for with hash with indifferent access like model without options", async () => {
    const author = new HashWithIndifferentAccessBackedAuthor();

    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("author", author, null, (af) => {
          concat(af.textField("name"));
        }),
      );
    });

    assertDomEqual(
      editPost(() => ""),
      rendered,
    );
  });

  it("fields for", async () => {
    rendered = await view.fieldsFor("post", post, {}, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
      "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
      "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
      "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />";

    assertDomEqual(expected, rendered);
  });

  it("fields for field id", async () => {
    await view.fieldsFor("post", post, {}, (fields) => {
      expect(fields.fieldId("title")).toBe("post_title");
    });
  });

  it("fields for with index", async () => {
    rendered = await view.fieldsFor("post[]", post, {}, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<input name='post[123][title]' type='text' id='post_123_title' value='Hello World' />" +
      "<textarea name='post[123][body]' id='post_123_body'>\nBack to the hill and over it again!</textarea>" +
      "<input name='post[123][secret]' type='hidden' value='0' autocomplete='off' />" +
      "<input name='post[123][secret]' checked='checked' type='checkbox' id='post_123_secret' value='1' />";

    assertDomEqual(expected, rendered);
  });

  it("fields for field id with index option", async () => {
    await view.fieldsFor("post", post, {}, (fields) => {
      expect(fields.fieldId("title", { index: 5 })).toBe("post_5_title");
    });
  });

  it("fields for with nil index option override", async () => {
    rendered = await view.fieldsFor("post[]", post, { index: null }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<input name='post[][title]' type='text' id='post__title' value='Hello World' />" +
      "<textarea name='post[][body]' id='post__body'>\nBack to the hill and over it again!</textarea>" +
      "<input name='post[][secret]' type='hidden' value='0' autocomplete='off' />" +
      "<input name='post[][secret]' checked='checked' type='checkbox' id='post__secret' value='1' />";

    assertDomEqual(expected, rendered);
  });

  it("fields for with index option override field id", async () => {
    await view.fieldsFor("post", post, { index: 1 }, (fields) => {
      expect(fields.fieldId("title")).toBe("post_1_title");
    });
  });

  it("fields for with index option override", async () => {
    rendered = await view.fieldsFor("post[]", post, { index: "abc" }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<input name='post[abc][title]' type='text' id='post_abc_title' value='Hello World' />" +
      "<textarea name='post[abc][body]' id='post_abc_body'>\nBack to the hill and over it again!</textarea>" +
      "<input name='post[abc][secret]' type='hidden' value='0' autocomplete='off' />" +
      "<input name='post[abc][secret]' checked='checked' type='checkbox' id='post_abc_secret' value='1' />";

    assertDomEqual(expected, rendered);
  });

  it("fields for without object", async () => {
    rendered = await view.fieldsFor("post", null, {}, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
      "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
      "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
      "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />";

    assertDomEqual(expected, rendered);
  });

  it("fields for with only object", async () => {
    rendered = await view.fieldsFor(post, null, {}, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected =
      "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
      "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
      "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
      "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />";

    assertDomEqual(expected, rendered);
  });

  it("fields for object with bracketed name", async () => {
    rendered = await view.fieldsFor("author[post]", post, {}, (f) => {
      concat(f.label("title"));
      concat(f.textField("title"));
    });

    assertDomEqual(
      '<label for="author_post_title">Title</label>' +
        "<input name='author[post][title]' type='text' id='author_post_title' value='Hello World' />",
      rendered,
    );
  });

  it("fields for object with bracketed name and index", async () => {
    rendered = await view.fieldsFor("author[post]", post, { index: 1 }, (f) => {
      concat(f.label("title"));
      concat(f.textField("title"));
    });

    assertDomEqual(
      '<label for="author_post_1_title">Title</label>' +
        "<input name='author[post][1][title]' type='text' id='author_post_1_title' value='Hello World' />",
      rendered,
    );
  });

  it("form builder does not have form for method", () => {
    assertNotIncludes(publicInstanceMethods(FormBuilder), "formFor");
  });

  it("form for and fields for", async () => {
    await formFor(post, { as: "post", html: { id: "create-post" } }, async (postForm) => {
      concat(postForm.textField("title"));
      concat(postForm.textarea("body"));

      concat(
        await view.fieldsFor("parent_post", post, {}, (parentFields) => {
          concat(parentFields.checkbox("secret"));
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "create-post",
      "edit_post",
      { method: "patch" },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='parent_post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='parent_post[secret]' checked='checked' type='checkbox' id='parent_post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for and fields for with object", async () => {
    await formFor(post, { as: "post", html: { id: "create-post" } }, async (postForm) => {
      concat(postForm.textField("title"));
      concat(postForm.textarea("body"));

      concat(
        await postForm.fieldsFor(comment, null, null, (commentFields) => {
          concat(commentFields.textField("name"));
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "create-post",
      "edit_post",
      { method: "patch" },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[comment][name]' type='text' id='post_comment_name' value='new comment' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for and fields for with non nested association and without object", async () => {
    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("category", null, null, (c) => {
          concat(c.textField("name"));
        }),
      );
    });

    const expected = editPost(
      () => "<input name='post[category][name]' type='text' id='post_category_name' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("nested fields for with existing records on a nested attributes collection association", async () => {
    post.comments = Array.from({ length: 2 }, (_, id) => new Comment(id + 1));
    await formFor(post, {}, async (f) => {
      concat(f.textField("title"));
      for (const comment of post.comments as Comment[]) {
        concat(
          await f.fieldsFor("comments", comment, null, (cf) => {
            concat(cf.textField("name"));
          }),
        );
      }
    });

    const expected = editPost(
      () =>
        titleInput +
        commentName(0, "comment #1") +
        commentId(0, 1) +
        commentName(1, "comment #2") +
        commentId(1, 2),
    );

    assertDomEqual(expected, rendered);
  });

  async function withDefaultEnforceUtf8(value: boolean, block: () => unknown): Promise<void> {
    const oldValue = defaultEnforceUtf8;
    setDefaultEnforceUtf8(value);
    try {
      await block();
    } finally {
      setDefaultEnforceUtf8(oldValue);
    }
  }

  it("form for", async () => {
    await formFor(post, { html: { id: "create-post" } }, async (f) => {
      concat(await f.label("title", null, {}, () => "The Title"));
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
      concat(f.submit("Create post"));
      concat(await f.button("Create post"));
      concat(await f.button(null, {}, () => concat(view.contentTag("span", "Create post"))));
    });

    const expected = wholeForm(
      "/posts/123",
      "create-post",
      "edit_post",
      { method: "patch" },
      () =>
        "<label for='post_title'>The Title</label>" +
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />" +
        "<input name='commit' data-disable-with='Create post' type='submit' value='Create post' />" +
        "<button name='button' type='submit'>Create post</button>" +
        "<button name='button' type='submit'><span>Create post</span></button>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for is not affected by form with generates ids", async () => {
    const oldValue = formWithGeneratesIds;
    setFormWithGeneratesIds(false);
    try {
      await formFor(post, { html: { id: "create-post" } }, async (f) => {
        concat(await f.label("title", null, {}, () => "The Title"));
        concat(f.textField("title"));
        concat(f.textarea("body"));
        concat(f.checkbox("secret"));
        concat(f.submit("Create post"));
        concat(await f.button("Create post"));
        concat(await f.button(null, {}, () => concat(view.contentTag("span", "Create post"))));
      });

      const expected = wholeForm(
        "/posts/123",
        "create-post",
        "edit_post",
        { method: "patch" },
        () =>
          "<label for='post_title'>The Title</label>" +
          "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
          "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
          "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
          "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />" +
          "<input name='commit' data-disable-with='Create post' type='submit' value='Create post' />" +
          "<button name='button' type='submit'>Create post</button>" +
          "<button name='button' type='submit'><span>Create post</span></button>",
      );

      assertDomEqual(expected, rendered);
    } finally {
      setFormWithGeneratesIds(oldValue);
    }
  });

  it("form for id", async () => {
    await formFor(new Post(), {}, async (form) => {
      concat(await form.button({ form: form.id() }));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () => '<button name="button" type="submit" form="new_post">Create Post</button>',
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with format", async () => {
    await formFor(
      post,
      { format: "json", html: { id: "edit_post_123", class: "edit_post" } },
      (f) => {
        concat(f.label("title"));
      },
    );

    const expected = wholeForm(
      "/posts/123.json",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () => "<label for='post_title'>Title</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("new form for without format", async () => {
    await formFor(post, { html: { id: "edit_post_123", class: "edit_post" } }, (f) => {
      concat(f.label("title"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () => "<label for='post_title'>Title</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with symbol as", async () => {
    await formFor(post, { as: "other_name", html: { id: "create-post" } }, (f) => {
      concat(f.label("title", { class: "post_title" }));
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
      concat(f.submit("Create post"));
    });

    const expected = wholeForm(
      "/posts/123",
      "create-post",
      "edit_other_name",
      { method: "patch" },
      () =>
        "<label for='other_name_title' class='post_title'>Title</label>" +
        "<input name='other_name[title]' id='other_name_title' value='Hello World' type='text' />" +
        "<textarea name='other_name[body]' id='other_name_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='other_name[secret]' value='0' type='hidden' autocomplete='off' />" +
        "<input name='other_name[secret]' checked='checked' id='other_name_secret' value='1' type='checkbox' />" +
        "<input name='commit' value='Create post' data-disable-with='Create post' type='submit' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with method as part of html options", async () => {
    await formFor(post, { url: "/", html: { id: "create-post", method: "delete" } }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = wholeForm(
      "/",
      "create-post",
      "edit_post",
      { method: "delete" },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with method", async () => {
    await formFor(post, { url: "/", method: "delete", html: { id: "create-post" } }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = wholeForm(
      "/",
      "create-post",
      "edit_post",
      { method: "delete" },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with search field", async () => {
    await formFor(
      new Post(),
      { url: "/search", html: { id: "search-post", method: "get" } },
      (f) => {
        concat(f.searchField("title"));
      },
    );

    const expected = wholeForm(
      "/search",
      "search-post",
      "new_post",
      { method: "get" },
      () => "<input name='post[title]' type='search' id='post_title' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with remote", async () => {
    await formFor(
      post,
      { url: "/", remote: true, html: { id: "create-post", method: "patch" } },
      (f) => {
        concat(f.textField("title"));
        concat(f.textarea("body"));
        concat(f.checkbox("secret"));
      },
    );

    const expected = wholeForm(
      "/",
      "create-post",
      "edit_post",
      { method: "patch", remote: true },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for enforce utf8 true", async () => {
    await formFor("post", { enforceUtf8: true }, (f) => {
      concat(f.textField("title"));
    });

    const expected = wholeForm(
      "/",
      null,
      null,
      { enforceUtf8: true },
      () => "<input name='post[title]' type='text' id='post_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for enforce utf8 false", async () => {
    await formFor("post", { enforceUtf8: false }, (f) => {
      concat(f.textField("title"));
    });

    const expected = wholeForm(
      "/",
      null,
      null,
      { enforceUtf8: false },
      () => "<input name='post[title]' type='text' id='post_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for default enforce utf8 false", async () => {
    await withDefaultEnforceUtf8(false, async () => {
      await formFor("post", {}, (f) => {
        concat(f.textField("title"));
      });

      const expected = wholeForm(
        "/",
        null,
        null,
        { enforceUtf8: false },
        () => "<input name='post[title]' type='text' id='post_title' value='Hello World' />",
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("form for default enforce utf8 true", async () => {
    await withDefaultEnforceUtf8(true, async () => {
      await formFor("post", {}, (f) => {
        concat(f.textField("title"));
      });

      const expected = wholeForm(
        "/",
        null,
        null,
        { enforceUtf8: true },
        () => "<input name='post[title]' type='text' id='post_title' value='Hello World' />",
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("form for with remote in html", async () => {
    await formFor(
      post,
      { url: "/", html: { remote: true, id: "create-post", method: "patch" } },
      (f) => {
        concat(f.textField("title"));
        concat(f.textarea("body"));
        concat(f.checkbox("secret"));
      },
    );

    const expected = wholeForm(
      "/",
      "create-post",
      "edit_post",
      { method: "patch", remote: true },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with remote without html", async () => {
    post.persisted = false;
    await stub(post as Post & { toKey(): unknown }, "toKey", null, [], async () => {
      await formFor(post, { remote: true }, (f) => {
        concat(f.textField("title"));
        concat(f.textarea("body"));
        concat(f.checkbox("secret"));
      });

      const expected = wholeForm(
        "/posts",
        "new_post",
        "new_post",
        { remote: true },
        () =>
          "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
          "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
          "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
          "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />",
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("form for without object", async () => {
    await formFor("post", { html: { id: "create-post" } }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = wholeForm(
      "/",
      "create-post",
      null,
      {},
      () =>
        "<input name='post[title]' type='text' id='post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with index", async () => {
    await formFor(post, { as: "post[]" }, (f) => {
      concat(f.label("title"));
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post[]",
      "edit_post[]",
      { method: "patch" },
      () =>
        "<label for='post_123_title'>Title</label>" +
        "<input name='post[123][title]' type='text' id='post_123_title' value='Hello World' />" +
        "<textarea name='post[123][body]' id='post_123_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[123][secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[123][secret]' checked='checked' type='checkbox' id='post_123_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with nil index option override", async () => {
    await formFor(post, { as: "post[]", index: null }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post[]",
      "edit_post[]",
      { method: "patch" },
      () =>
        "<input name='post[][title]' type='text' id='post__title' value='Hello World' />" +
        "<textarea name='post[][body]' id='post__body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[][secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[][secret]' checked='checked' type='checkbox' id='post__secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with namespace", async () => {
    await formFor(post, { namespace: "namespace" }, (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(f.checkbox("secret"));
    });

    const expected = wholeForm(
      "/posts/123",
      "namespace_edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<input name='post[title]' type='text' id='namespace_post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='namespace_post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[secret]' type='hidden' value='0' autocomplete='off' />" +
        "<input name='post[secret]' checked='checked' type='checkbox' id='namespace_post_secret' value='1' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with namespace with date select", async () => {
    await formFor(post, { namespace: "namespace" }, (f) => {
      concat(f.dateSelect("written_on"));
    });

    assertSelect.call(
      {
        selected: null,
        documentRootElement: () => Testing.htmlDocument().parse(String(rendered)).root,
      },
      "select#namespace_post_written_on_1i",
    );
  });

  it("form for with namespace with label", async () => {
    await formFor(post, { namespace: "namespace" }, (f) => {
      concat(f.label("title"));
      concat(f.textField("title"));
    });

    const expected = wholeForm(
      "/posts/123",
      "namespace_edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<label for='namespace_post_title'>Title</label>" +
        "<input name='post[title]' type='text' id='namespace_post_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with namespace with custom label for", async () => {
    await formFor(post, { namespace: "namespace" }, (f) => {
      concat(f.label("title", { for: "my_title" }));
      concat(f.textField("title", { id: "my_title" }));
    });

    const expected = wholeForm(
      "/posts/123",
      "namespace_edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<label for='namespace_my_title'>Title</label>" +
        "<input name='post[title]' type='text' id='namespace_my_title' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with namespace and as option", async () => {
    await formFor(post, { namespace: "namespace", as: "custom_name" }, (f) => {
      concat(f.textField("title"));
    });

    const expected = wholeForm(
      "/posts/123",
      "namespace_edit_custom_name",
      "edit_custom_name",
      { method: "patch" },
      () =>
        "<input id='namespace_custom_name_title' name='custom_name[title]' type='text' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("two form for with namespace", async () => {
    await formFor(post, { namespace: "namespace_1" }, (f) => {
      concat(f.label("title"));
      concat(f.textField("title"));
    });

    const expected1 = wholeForm(
      "/posts/123",
      "namespace_1_edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<label for='namespace_1_post_title'>Title</label>" +
        "<input name='post[title]' type='text' id='namespace_1_post_title' value='Hello World' />",
    );

    assertDomEqual(expected1, rendered);

    await formFor(post, { namespace: "namespace_2" }, (f) => {
      concat(f.label("title"));
      concat(f.textField("title"));
    });

    const expected2 = wholeForm(
      "/posts/123",
      "namespace_2_edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<label for='namespace_2_post_title'>Title</label>" +
        "<input name='post[title]' type='text' id='namespace_2_post_title' value='Hello World' />",
    );

    assertDomEqual(expected2, rendered);
  });

  it("fields for with namespace", async () => {
    comment.body = "Hello World";
    await formFor(post, { namespace: "namespace" }, async (f) => {
      concat(f.textField("title"));
      concat(f.textarea("body"));
      concat(
        await f.fieldsFor(comment, null, {}, (c) => {
          concat(c.textField("body"));
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "namespace_edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<input name='post[title]' type='text' id='namespace_post_title' value='Hello World' />" +
        "<textarea name='post[body]' id='namespace_post_body'>\nBack to the hill and over it again!</textarea>" +
        "<input name='post[comment][body]' type='text' id='namespace_post_comment_body' value='Hello World' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("fields for with file field generate multipart", async () => {
    await formFor(post, {}, async (f) => {
      concat(
        await f.fieldsFor("comment", post, {}, (c) => {
          concat(c.fileField("file"));
        }),
      );
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch", multipart: true },
      () => "<input name='post[comment][file]' type='file' id='post_comment_file' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for label error wrapping block and non block versions", async () => {
    await formFor(post, {}, async (f) => {
      concat(f.label("author_name", "Name", { class: "label" }));
      concat(await f.label("author_name", { class: "label" }, {}, () => "Name"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<div class='field_with_errors'><label for='post_author_name' class='label'>Name</label></div>" +
        "<div class='field_with_errors'><label for='post_author_name' class='label'>Name</label></div>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with collection radio buttons", async () => {
    const post = new Post();
    Object.assign(post, { active: false });
    await formFor(post, {}, (f) => {
      concat(f.collectionRadioButtons("active", [true, false], "toString", "toString"));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        "<input type='hidden' name='post[active]' value='' autocomplete='off' />" +
        "<input id='post_active_true' name='post[active]' type='radio' value='true' />" +
        "<label for='post_active_true'>true</label>" +
        "<input checked='checked' id='post_active_false' name='post[active]' type='radio' value='false' />" +
        "<label for='post_active_false'>false</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("inputs use before type cast to retain information from validations like numericality", () => {
    assertDomEqual(
      `<textarea id="post_id" name="post[id]">\nomg</textarea>`,
      view.textarea("post", "id"),
    );
  });

  it("inputs dont use before type cast when value did not come from user", () => {
    Object.assign(post, { idCameFromUser: () => false });

    assertDomEqual(
      `<textarea id="post_id" name="post[id]">\n0</textarea>`,
      view.textarea("post", "id"),
    );
  });

  it("inputs use before typecast when object doesnt respond to came from user", () => {
    delete (post as Post & { idCameFromUser?: unknown }).idCameFromUser;
    assertDomEqual(
      `<textarea id="post_id" name="post[id]">\nomg</textarea>`,
      view.textarea("post", "id"),
    );
  });

  it("form for with collection radio buttons with custom builder block", async () => {
    const post = new Post();
    Object.assign(post, { active: false });

    await formFor(post, {}, async (f) => {
      const renderedRadioButtons = await f.collectionRadioButtons(
        "active",
        [true, false],
        "toString",
        "toString",
        {},
        {},
        async (b) => await b.label({}, () => (b as RadioButtonBuilder).radioButton().plus(b.text)),
      );
      concat(renderedRadioButtons);
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        "<input type='hidden' name='post[active]' value='' autocomplete='off' />" +
        "<label for='post_active_true'>" +
        "<input id='post_active_true' name='post[active]' type='radio' value='true' />" +
        "true</label>" +
        "<label for='post_active_false'>" +
        "<input checked='checked' id='post_active_false' name='post[active]' type='radio' value='false' />" +
        "false</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with collection radio buttons with custom builder block does not leak the template", async () => {
    const post = new Post();
    Object.assign(post, { active: false, id: 1 });

    await formFor(post, {}, async (f) => {
      const renderedRadioButtons = await f.collectionRadioButtons(
        "active",
        [true, false],
        "toString",
        "toString",
        {},
        {},
        async (b) => await b.label({}, () => (b as RadioButtonBuilder).radioButton().plus(b.text)),
      );
      concat(renderedRadioButtons);
      concat(f.hiddenField("id"));
    });

    const expected = wholeForm(
      "/posts",
      "new_post_1",
      "new_post",
      {},
      () =>
        "<input type='hidden' name='post[active]' value='' autocomplete='off' />" +
        "<label for='post_active_true'>" +
        "<input id='post_active_true' name='post[active]' type='radio' value='true' />" +
        "true</label>" +
        "<label for='post_active_false'>" +
        "<input checked='checked' id='post_active_false' name='post[active]' type='radio' value='false' />" +
        "false</label>" +
        "<input id='post_id' name='post[id]' type='hidden' value='1' autocomplete='off' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form with namespace and with collection radio buttons", async () => {
    const post = new Post();
    Object.assign(post, { active: false });

    await formFor(post, { namespace: "foo" }, (f) => {
      concat(f.collectionRadioButtons("active", [true, false], "toString", "toString"));
    });

    const expected = wholeForm(
      "/posts",
      "foo_new_post",
      "new_post",
      {},
      () =>
        "<input type='hidden' name='post[active]' value='' autocomplete='off' />" +
        "<input id='foo_post_active_true' name='post[active]' type='radio' value='true' />" +
        "<label for='foo_post_active_true'>true</label>" +
        "<input checked='checked' id='foo_post_active_false' name='post[active]' type='radio' value='false' />" +
        "<label for='foo_post_active_false'>false</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form with index and with collection radio buttons", async () => {
    const post = new Post();
    Object.assign(post, { active: false });

    await formFor(post, { index: "1" }, (f) => {
      concat(f.collectionRadioButtons("active", [true, false], "toString", "toString"));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        "<input type='hidden' name='post[1][active]' value='' autocomplete='off' />" +
        "<input id='post_1_active_true' name='post[1][active]' type='radio' value='true' />" +
        "<label for='post_1_active_true'>true</label>" +
        "<input checked='checked' id='post_1_active_false' name='post[1][active]' type='radio' value='false' />" +
        "<label for='post_1_active_false'>false</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with collection checkboxes", async () => {
    const post = new Post();
    Object.assign(post, { tag_ids: [1, 3] });
    const collection = [1, 2, 3].map((i) => [i, `Tag ${i}`]);
    await formFor(post, {}, (f) => {
      concat(f.collectionCheckboxes("tag_ids", collection, "first", "last"));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        "<input name='post[tag_ids][]' type='hidden' value='' autocomplete='off' />" +
        "<input checked='checked' id='post_tag_ids_1' name='post[tag_ids][]' type='checkbox' value='1' />" +
        "<label for='post_tag_ids_1'>Tag 1</label>" +
        "<input id='post_tag_ids_2' name='post[tag_ids][]' type='checkbox' value='2' />" +
        "<label for='post_tag_ids_2'>Tag 2</label>" +
        "<input checked='checked' id='post_tag_ids_3' name='post[tag_ids][]' type='checkbox' value='3' />" +
        "<label for='post_tag_ids_3'>Tag 3</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with collection checkboxes with custom builder block", async () => {
    const post = new Post();
    Object.assign(post, { tag_ids: [1, 3] });
    const collection = [1, 2, 3].map((i) => [i, `Tag ${i}`]);
    await formFor(post, {}, async (f) => {
      const renderedCheckboxes = await f.collectionCheckboxes(
        "tag_ids",
        collection,
        "first",
        "last",
        {},
        {},
        async (b) => await b.label({}, () => (b as CheckBoxBuilder).checkbox().plus(b.text)),
      );
      concat(renderedCheckboxes);
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        "<input name='post[tag_ids][]' type='hidden' value='' autocomplete='off' />" +
        "<label for='post_tag_ids_1'>" +
        "<input checked='checked' id='post_tag_ids_1' name='post[tag_ids][]' type='checkbox' value='1' />" +
        "Tag 1</label>" +
        "<label for='post_tag_ids_2'>" +
        "<input id='post_tag_ids_2' name='post[tag_ids][]' type='checkbox' value='2' />" +
        "Tag 2</label>" +
        "<label for='post_tag_ids_3'>" +
        "<input checked='checked' id='post_tag_ids_3' name='post[tag_ids][]' type='checkbox' value='3' />" +
        "Tag 3</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with collection checkboxes with custom builder block does not leak the template", async () => {
    const post = new Post();
    Object.assign(post, { tag_ids: [1, 3], id: 1 });
    const collection = [1, 2, 3].map((i) => [i, `Tag ${i}`]);

    await formFor(post, {}, async (f) => {
      const renderedCheckboxes = await f.collectionCheckboxes(
        "tag_ids",
        collection,
        "first",
        "last",
        {},
        {},
        async (b) => await b.label({}, () => (b as CheckBoxBuilder).checkbox().plus(b.text)),
      );
      concat(renderedCheckboxes);
      concat(f.hiddenField("id"));
    });

    const expected = wholeForm(
      "/posts",
      "new_post_1",
      "new_post",
      {},
      () =>
        "<input name='post[tag_ids][]' type='hidden' value='' autocomplete='off' />" +
        "<label for='post_tag_ids_1'>" +
        "<input checked='checked' id='post_tag_ids_1' name='post[tag_ids][]' type='checkbox' value='1' />" +
        "Tag 1</label>" +
        "<label for='post_tag_ids_2'>" +
        "<input id='post_tag_ids_2' name='post[tag_ids][]' type='checkbox' value='2' />" +
        "Tag 2</label>" +
        "<label for='post_tag_ids_3'>" +
        "<input checked='checked' id='post_tag_ids_3' name='post[tag_ids][]' type='checkbox' value='3' />" +
        "Tag 3</label>" +
        "<input id='post_id' name='post[id]' type='hidden' value='1' autocomplete='off' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form with namespace and with collection checkboxes", async () => {
    const post = new Post();
    Object.assign(post, { tag_ids: [1] });
    const collection = [[1, "Tag 1"]];

    await formFor(post, { namespace: "foo" }, (f) => {
      concat(f.collectionCheckboxes("tag_ids", collection, "first", "last"));
    });

    const expected = wholeForm(
      "/posts",
      "foo_new_post",
      "new_post",
      {},
      () =>
        "<input name='post[tag_ids][]' type='hidden' value='' autocomplete='off' />" +
        "<input checked='checked' id='foo_post_tag_ids_1' name='post[tag_ids][]' type='checkbox' value='1' />" +
        "<label for='foo_post_tag_ids_1'>Tag 1</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form with index and with collection checkboxes", async () => {
    const post = new Post();
    Object.assign(post, { tag_ids: [1] });
    const collection = [[1, "Tag 1"]];

    await formFor(post, { index: "1" }, (f) => {
      concat(f.collectionCheckboxes("tag_ids", collection, "first", "last"));
    });

    const expected = wholeForm(
      "/posts",
      "new_post",
      "new_post",
      {},
      () =>
        "<input name='post[1][tag_ids][]' type='hidden' value='' autocomplete='off' />" +
        "<input checked='checked' id='post_1_tag_ids_1' name='post[1][tag_ids][]' type='checkbox' value='1' />" +
        "<label for='post_1_tag_ids_1'>Tag 1</label>",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with persisted to model", async () => {
    const postForm = new RecordForm({ toModel: post });

    await formFor(postForm, {}, () => {});

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () => "",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for with new record to model", async () => {
    const postForm = new RecordForm({ toModel: new Post() });

    await formFor(postForm, {}, () => {});

    const expected = wholeForm("/posts", "new_post", "new_post", { method: "post" }, () => "");

    assertDomEqual(expected, rendered);
  });

  it("form for with model using relative model naming", async () => {
    const blogPost = new Blog.Post("And his name will be forty and four.", 44);

    await formFor(blogPost, {}, (f) => {
      concat(f.textField("title"));
      concat(f.submit("Edit post"));
    });

    const expected = wholeForm(
      "/posts/44",
      "edit_post_44",
      "edit_post",
      { method: "patch" },
      () =>
        "<input name='post[title]' type='text' id='post_title' value='And his name will be forty and four.' />" +
        "<input name='commit' data-disable-with='Edit post' type='submit' value='Edit post' />",
    );

    assertDomEqual(expected, rendered);
  });

  // PERMANENT-SKIP: docs/porting/visibility.md, "Method visibility is compile-time only (`Module#private`, `basic_obj_respond_to`'s `pub`)" — a TS private method is callable at run time, so no NoMethodError is raised.
  it.skip("form tags do not call private properties on form object", async () => {
    const obj = new (class {
      private privateProperty(): never {
        throw new Error("This method should not be called.");
      }
    })();

    await formFor(
      obj,
      { as: "other_name", url: "/", html: { id: "edit-other-name" } },
      async (f) => {
        await assertRaises([NoMethodError], {}, () => f.hiddenField("privateProperty"));
      },
    );
  });

  it("form for label error wrapping", async () => {
    await formFor(post, {}, (f) => {
      concat(f.label("author_name", { class: "label" }));
      concat(f.textField("author_name"));
      concat(f.submit("Create post"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<div class='field_with_errors'><label for='post_author_name' class='label'>Author name</label></div>" +
        "<div class='field_with_errors'><input name='post[author_name]' type='text' id='post_author_name' value='' /></div>" +
        "<input name='commit' data-disable-with='Create post' type='submit' value='Create post' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("form for label error wrapping without conventional instance variable", async () => {
    const post = view.post;
    delete (view as Partial<View>).post;

    await formFor(post, {}, (f) => {
      concat(f.label("author_name", { class: "label" }));
      concat(f.textField("author_name"));
      concat(f.submit("Create post"));
    });

    const expected = wholeForm(
      "/posts/123",
      "edit_post_123",
      "edit_post",
      { method: "patch" },
      () =>
        "<div class='field_with_errors'><label for='post_author_name' class='label'>Author name</label></div>" +
        "<div class='field_with_errors'><input name='post[author_name]' type='text' id='post_author_name' value='' /></div>" +
        "<input name='commit' data-disable-with='Create post' type='submit' value='Create post' />",
    );

    assertDomEqual(expected, rendered);
  });

  it("submit with object as new record and locale strings", async () => {
    await I18n.withLocale("submit", async () => {
      post.persisted = false;
      await stub(post as Post & { toKey(): unknown }, "toKey", null, [], async () => {
        await formFor(post, {}, (f) => {
          concat(f.submit());
        });

        const expected = wholeForm(
          "/posts",
          "new_post",
          "new_post",
          {},
          () =>
            "<input name='commit' data-disable-with='Create Post' type='submit' value='Create Post' />",
        );

        assertDomEqual(expected, rendered);
      });
    });
  });

  it("submit with object as existing record and locale strings", async () => {
    await I18n.withLocale("submit", async () => {
      await formFor(post, {}, (f) => {
        concat(f.submit());
      });

      const expected = wholeForm(
        "/posts/123",
        "edit_post_123",
        "edit_post",
        { method: "patch" },
        () =>
          "<input name='commit' data-disable-with='Confirm Post changes' type='submit' value='Confirm Post changes' />",
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("submit without object and locale strings", async () => {
    await I18n.withLocale("submit", async () => {
      await formFor("post", {}, (f) => {
        concat(f.submit({ class: "extra" }));
      });

      const expected = wholeForm(
        undefined,
        undefined,
        undefined,
        undefined,
        () =>
          "<input name='commit' class='extra' data-disable-with='Save changes' type='submit' value='Save changes' />",
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("submit with object which is overwritten by as option", async () => {
    await I18n.withLocale("submit", async () => {
      await formFor(post, { as: "another_post" }, (f) => {
        concat(f.submit());
      });

      const expected = wholeForm(
        "/posts/123",
        "edit_another_post",
        "edit_another_post",
        { method: "patch" },
        () =>
          "<input name='commit' data-disable-with='Update your Post' type='submit' value='Update your Post' />",
      );

      assertDomEqual(expected, rendered);
    });
  });

  it("submit with object which is namespaced", async () => {
    const blogPost = new Blog.Post("And his name will be forty and four.", 44);
    await I18n.withLocale("submit", async () => {
      await formFor(blogPost, {}, (f) => {
        concat(f.submit());
      });

      const expected = wholeForm(
        "/posts/44",
        "edit_post_44",
        "edit_post",
        { method: "patch" },
        () =>
          "<input name='commit' data-disable-with='Update your Post' type='submit' value='Update your Post' />",
      );

      assertDomEqual(expected, rendered);
    });
  });
});
