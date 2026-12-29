import { describe, expect, it } from "vitest";

import { Base } from "../../lib/base.js";
import { FormBuilder, FormHelper } from "../../lib/helpers/form-helper.js";
import { ModelNaming } from "../../lib/model-naming.js";
import { RecordIdentifier } from "../../lib/record-identifier.js";
import { include, isModuleIncluded } from "@blazetrails/ruby-compat";
import { LookupContext } from "../../lib/lookup-context.js";

class Post {
  static readonly modelName = { paramKey: "post" };

  readonly modelName = Post.modelName;

  constructor(readonly id: number | null) {}

  toKey(): unknown[] | null {
    return this.id == null ? null : [this.id];
  }
}

describe("FormHelper includes RecordIdentifier (form_helper.rb:120)", () => {
  const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);

  it("renders domId from a template", async () => {
    const rendered = await view.render({
      inline: "<div id=\"<%= domId(post) %>\"></div><%= domId(newPost, 'edit') %>",
      locals: { post: new Post(1), newPost: new Post(null) },
    });
    expect(String(rendered)).toBe('<div id="post_1"></div>edit_post');
  });

  it("renders domClass from a template", async () => {
    const rendered = await view.render({
      inline: "<%= domClass(post) %> <%= domClass(post, 'edit') %>",
      locals: { post: new Post(1) },
    });
    expect(String(rendered)).toBe("post edit_post");
  });
});

describe("FormHelper includes ModelNaming (form_helper.rb:119)", () => {
  const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);

  it("renders convertToModel from a template", async () => {
    const model = new Post(1);
    const rendered = await view.render({
      inline: "<%= convertToModel(post) === model %>",
      locals: { post: { toModel: () => model }, model },
    });
    expect(String(rendered)).toBe("true");
  });

  it("renders modelNameFromRecordOrClass from a template", async () => {
    const rendered = await view.render({
      inline: "<%= modelNameFromRecordOrClass(post).paramKey %>",
      locals: { post: new Post(1) },
    });
    expect(String(rendered)).toBe("post");
  });
});

describe("FormHelper attr_internal :default_form_builder (form_helper.rb:122)", () => {
  class SpecializedFormBuilder extends FormBuilder {}

  it("hands a controller's default_form_builder to form_with", async () => {
    const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
    view.assignController({ defaultFormBuilder: () => SpecializedFormBuilder });

    let builder: unknown;
    await view.formWith({ url: "/posts" }, (f: unknown) => {
      builder = f;
      return "";
    });
    expect(builder).toBeInstanceOf(SpecializedFormBuilder);
  });
});

describe("formWith model kwarg", () => {
  it("raises ArgumentError for an explicitly passed undefined model, as for nil", async () => {
    const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
    await expect(view.formWith({ model: undefined }, () => "")).rejects.toThrow(
      "Passed nil to the :model argument, expect an object or false",
    );
  });
});

describe("FormHelper records the modules it includes (form_helper.rb:117-120)", () => {
  it("reports ModelNaming and RecordIdentifier as included by its includer", () => {
    class Host {}
    include(Host, FormHelper);
    expect(isModuleIncluded(Host, ModelNaming)).toBe(true);
    expect(isModuleIncluded(Host, RecordIdentifier)).toBe(true);
  });
});

describe("Tags::Base auto index", () => {
  it("answers a plain object's to_param, as Hash#to_param", () => {
    const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
    expect(String(view.textField("post[]", "title", { object: { title: "Hi" } }))).toBe(
      '<input type="text" value="Hi" name="post[title=Hi][title]" id="post_title=Hi_title" />',
    );
  });

  it("humanizes a camelCase attribute as Rails does its snake_case one", async () => {
    const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
    const rendered = await view.render({
      inline:
        '<%= label("post", "publishedOn") %><%= textField("post", "publishedOn", { placeholder: true }) %>' +
        '<%= textArea("post", "publishedOn", { placeholder: true }) %><%= labelTag("publishedOn") %>',
    });
    expect(String(rendered).match(/>Published on</g)).toHaveLength(2);
    expect(String(rendered).match(/placeholder="Published on"/g)).toHaveLength(2);
  });

  it("keeps the hyphens and colons of a label or placeholder fallback, as String#humanize does", async () => {
    const view = new (Base.withEmptyTemplateCache())(new LookupContext(null, {}, []), {}, null);
    const rendered = await view.render({
      inline:
        '<%= label("post", "e-mail") %><%= textField("post", "e-mail", { placeholder: true }) %>' +
        '<%= textArea("post", "e-mail", { placeholder: true }) %><%= labelTag("user-email") %>' +
        '<%= labelTag("Admin::User") %><%= labelTag("userId") %>' +
        '<%= labelTag("user_ID") %>',
    });
    expect([...String(rendered).matchAll(/<label[^>]*>([^<]*)/g)].map((m) => m[1])).toEqual([
      "E-mail",
      "User-email",
      "Admin::user",
      "User",
      "User id",
    ]);
    expect(String(rendered).match(/placeholder="E-mail"/g)).toHaveLength(2);
  });
});
