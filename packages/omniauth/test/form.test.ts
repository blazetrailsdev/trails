import type {} from "@blazetrails/vitest-matchers";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Form } from "../lib/form.js";
import { OmniAuth } from "../lib/omniauth.js";

describe("OmniAuth::Form", () => {
  const describedClass = Form;
  let originalCss: string;
  beforeEach(() => {
    originalCss = OmniAuth.config().formCss;
    OmniAuth.config().formCss = "body { color: red; }";
  });
  afterEach(() => {
    OmniAuth.config().formCss = originalCss;
  });

  function head(
    formTag: string,
    { title = "Authentication Info Required", headerInfo = "" } = {},
  ): string {
    return [
      "      <!DOCTYPE html>",
      "      <html>",
      "      <head>",
      '        <meta http-equiv="Content-Type" content="text/html; charset=utf-8">',
      `        <title>${title}</title>`,
      "        ",
      "<style type='text/css'>body { color: red; }</style>",
      `        ${headerInfo}`,
      "      </head>",
      "      <body>",
      `      <h1>${title}</h1>`,
      `      ${formTag}`,
      "",
    ].join("\n");
  }

  function foot(): string {
    return "      </form>\n      </body>\n      </html>\n";
  }

  function page(
    formTag: string,
    fields: string,
    options: { title?: string; headerInfo?: string } = {},
  ): string {
    return head(formTag, options) + fields + foot();
  }

  const POST = "<form method='post' noValidate='noValidate'>";
  const CONNECT = "\n<button type='submit'>Connect</button>";
  const NAME_FIELD =
    "\n<label for='name'>Name:</label>\n<input type='text' id='name' name='name'/>";

  describe(".build", () => {
    it("yields the instance when called with a block and argument", () => {
      let yielded: Form | null = null;
      const context: unknown[] = [];
      const form = Form.build({ title: "Built" }, (f) => {
        yielded = f;
        context.push(this);
        f.textField("Name", "name");
      });

      expect(form).toBeExactInstanceOf(Form);
      expect(yielded).toBe(form);
      expect(context[0]).toBe(this);
      expect(form.toHtml()).toBe(page(POST, NAME_FIELD + CONNECT, { title: "Built" }));
    });

    it("evaluates in the instance when called with a block and no argument", () => {
      const context: unknown[] = [];
      const form = Form.build({}, function (this: Form) {
        context.push(this);
        this.textField("Name", "name");
      });

      expect(context[0]).toBe(form);
      expect(form.toHtml()).toBe(page(POST, NAME_FIELD + CONNECT));
    });

    it("builds an OmniAuth::Form even when called on a subclass", () => {
      expect(class extends Form {}.build({}, () => {})).toBeExactInstanceOf(Form);
    });
  });

  describe("#initialize", () => {
    it("initializes the button and footer state", () => {
      const form = new describedClass();
      expect("_withCustomButton" in form).toBe(true);
      expect(form._withCustomButton).toBe(false);
      expect("_footer" in form).toBe(true);
      expect(form._footer).toBeNull();
    });

    it("renders the default page", () => {
      expect(new Form().toHtml()).toBe(page(POST, CONNECT));
    });

    it("renders the title, header info, method and url options", () => {
      const form = new Form({
        title: "Sign In",
        headerInfo: "<script></script>",
        method: "get",
        url: "/awesome",
      });

      expect(form.toHtml()).toBe(
        page("<form method='get' action='/awesome' noValidate='noValidate'>", CONNECT, {
          title: "Sign In",
          headerInfo: "<script></script>",
        }),
      );
    });

    it("falls back to the defaults for nil options", () => {
      const form = new Form({
        title: null,
        headerInfo: null,
        method: null,
      } as unknown as ConstructorParameters<typeof Form>[0]);

      expect(form.toHtml()).toBe(page(POST, CONNECT));
    });

    it("fills in the default options", () => {
      const options = { url: "/awesome" };

      expect(new Form(options).options).toBe(options);
      expect(options).toEqual({
        url: "/awesome",
        title: "Authentication Info Required",
        headerInfo: "",
        method: "post",
      });
    });
  });

  describe("#label_field", () => {
    it("adds a label and returns the form", () => {
      const form = new Form();

      expect(form.labelField("Name", "name")).toBe(form);
      expect(form.toHtml()).toBe(page(POST, "\n<label for='name'>Name:</label>" + CONNECT));
    });
  });

  describe("#input_field", () => {
    it("adds an input and returns the form", () => {
      const form = new Form();

      expect(form.inputField("email", "mail")).toBe(form);
      expect(form.toHtml()).toBe(
        page(POST, "\n<input type='email' id='mail' name='mail'/>" + CONNECT),
      );
    });
  });

  describe("#text_field", () => {
    it("adds a labeled text input and returns the form", () => {
      const form = new Form();

      expect(form.textField("Name", "name")).toBe(form);
      expect(form.toHtml()).toBe(page(POST, NAME_FIELD + CONNECT));
    });
  });

  describe("#password_field", () => {
    it("adds a labeled password input and returns the form", () => {
      const form = new Form();

      expect(form.passwordField("pass", "password")).toBe(form);
      expect(form.toHtml()).toBe(
        page(
          POST,
          "\n<label for='password'>pass:</label>\n<input type='password' id='password' name='password'/>" +
            CONNECT,
        ),
      );
    });
  });

  describe("#button", () => {
    it("replaces the default button", () => {
      const form = new Form();
      form.button("Sign In");

      expect(form.toHtml()).toBe(page(POST, "\n<button type='submit'>Sign In</button>"));
    });
  });

  describe("#html", () => {
    it("appends to the html body", () => {
      const form = Form.build({}, function (this: Form) {
        this._html = "<p></p>";
      });
      form.html("<h1></h1>");

      expect(form._html).toBe("<p></p><h1></h1>");
    });
  });

  describe("#fieldset", () => {
    it("creates a fieldset with options", () => {
      const form = new Form();
      const options = { style: "color: red", id: "fieldSetId" };

      expect(
        form.fieldset("legendary", options, function (this: Form) {
          this.textField("Name", "name");
        }),
      ).toBe(form);
      expect(form.toHtml()).toBe(
        page(
          POST,
          "\n<fieldset style='color: red' id='fieldSetId'>\n  <legend>legendary</legend>\n" +
            NAME_FIELD +
            "\n</fieldset>" +
            CONNECT,
        ),
      );
    });

    it("creates a fieldset without options", () => {
      const form = new Form();
      form.fieldset("legendary", undefined, () => {});

      expect(form.toHtml()).toBe(
        page(POST, "\n<fieldset>\n  <legend>legendary</legend>\n\n</fieldset>" + CONNECT),
      );
    });

    it("omits nil options", () => {
      const form = new Form();
      form.fieldset(
        "legendary",
        { style: null, id: null } as unknown as Parameters<Form["fieldset"]>[1],
        () => {},
      );

      expect(form.toHtml()).toBe(
        page(POST, "\n<fieldset>\n  <legend>legendary</legend>\n\n</fieldset>" + CONNECT),
      );
    });
  });

  describe("#header", () => {
    it("appends a header and returns the form", () => {
      const form = new Form();

      expect(form.header("Again", "info")).toBe(form);
      expect(form.toHtml()).toBe(
        head(POST) + page(POST, CONNECT, { title: "Again", headerInfo: "info" }),
      );
    });

    it("includes the form action when a url is set", () => {
      const form = new Form({ url: "/awesome", method: "get" });
      form.header("Again", "");

      const tag = "<form method='get' action='/awesome' noValidate='noValidate'>";
      expect(form.toHtml()).toBe(head(tag) + page(tag, CONNECT, { title: "Again" }));
    });

    it("omits the form action when the url is nil", () => {
      const form = new Form({ url: null } as unknown as ConstructorParameters<typeof Form>[0]);
      form.header("Again", "");

      expect(form.toHtml()).toBe(head(POST) + page(POST, CONNECT, { title: "Again" }));
    });
  });

  describe("#footer", () => {
    it("only adds the footer once and returns the form", () => {
      const form = new Form();

      expect(form.footer()).toBe(form);
      expect(form.footer()).toBe(form);
      expect(form.toHtml()).toBe(page(POST, CONNECT));
    });

    it("omits the default button when a custom button was added", () => {
      const form = new Form();
      form.button("Sign In");
      form.footer();

      expect(form._html).toBe(page(POST, "\n<button type='submit'>Sign In</button>"));
    });
  });

  describe("#to_html", () => {
    it("closes the form and returns the html", () => {
      const form = new Form();

      expect(form.toHtml()).toBe(page(POST, CONNECT));
      expect(form.toHtml()).toBe(form.toHtml());
    });
  });

  describe("#to_response", () => {
    it("returns a rack response containing the page", () => {
      const html = page(POST, CONNECT);
      const [status, headers, body] = new Form().toResponse();

      expect(status).toBe(200);
      expect(headers["content-type"]).toBe("text/html");
      expect([...(body as Iterable<string>)].join("")).toBe(html);
    });
  });
});
