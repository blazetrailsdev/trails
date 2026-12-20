import { Response } from "@blazetrails/rack";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { rtest } from "@blazetrails/ruby-compat/object";
import { OmniAuth } from "./omniauth.js";

type Options = {
  title?: string | false | null;
  headerInfo?: string | false | null;
  method?: string | false | null;
  url?: string | null;
  [k: string]: unknown;
};
type FieldsetOptions = { style?: string | null; id?: string | null };

export class Form {
  static readonly DEFAULT_CSS: string = `body {
  background: #ccc;
  font-family: "Lucida Grande", "Lucida Sans", Helvetica, Arial, sans-serif;
}

h1 {
  text-align: center;
  margin: 30px auto 0px;
  font-size: 18px;
  padding: 10px 10px 15px;
  background: #555;
  color: white;
  width: 320px;
  border: 10px solid #444;
  border-bottom: 0;
  -moz-border-radius-topleft: 10px;
  -moz-border-radius-topright: 10px;
  -webkit-border-top-left-radius: 10px;
  -webkit-border-top-right-radius: 10px;
  border-top-left-radius: 10px;
  border-top-right-radius: 10px;
}

h1, form {
  -moz-box-shadow: 2px 2px 7px rgba(0,0,0,0.3);
  -webkit-box-shadow: 2px 2px 7px rgba(0,0,0,0.3);
}

form {
  background: white;
  border: 10px solid #eee;
  border-top: 0;
  padding: 20px;
  margin: 0px auto 40px;
  width: 300px;
  -moz-border-radius-bottomleft: 10px;
  -moz-border-radius-bottomright: 10px;
  -webkit-border-bottom-left-radius: 10px;
  -webkit-border-bottom-right-radius: 10px;
  border-bottom-left-radius: 10px;
  border-bottom-right-radius: 10px;
}

label {
  display: block;
  font-weight: bold;
  margin-bottom: 5px;
}

input {
  font-size: 18px;
  padding: 4px 8px;
  display: block;
  margin-bottom: 10px;
  width: 280px;
}

input#identifier, input#openid_url {
  background: url(https://openid.net/images/login-bg.gif) no-repeat;
  background-position: 0 50%;
  padding-left: 18px;
}

button {
  font-size: 22px;
  padding: 4px 8px;
  display: block;
  margin: 20px auto 0;
}

fieldset {
  border: 1px solid #ccc;
  border-left: 0;
  border-right: 0;
  padding: 10px 0;
}

fieldset input {
  width: 260px;
  font-size: 16px;
}
`;

  options!: Options;

  /** @internal */
  _html: string;
  /** @internal */
  _withCustomButton: boolean;
  /** @internal */
  _footer: boolean | null;

  constructor(options: Options = {}) {
    if (!rtest(options.title)) options.title = "Authentication Info Required";
    if (!rtest(options.headerInfo)) options.headerInfo = "";
    if (!rtest(options.method)) options.method = "post";
    this.options = options;

    this._html = "";
    this._withCustomButton = false;
    this._footer = null;
    this.header(fetch<string>(options, "title"), fetch<string>(options, "headerInfo"));
  }

  static build(options: Options = {}, block: (form: Form) => void): Form {
    const form = new Form(options);
    if (block.length > 0) {
      block(form);
    } else {
      block.call(form, form);
    }
    return form;
  }

  labelField(text: string, target: string): this {
    this._html += `\n<label for='${target}'>${text}:</label>`;
    return this;
  }

  inputField(type: string, name: string): this {
    this._html += `\n<input type='${type}' id='${name}' name='${name}'/>`;
    return this;
  }

  textField(label: string, name: string): this {
    this.labelField(label, name);
    return this.inputField("text", name);
  }

  passwordField(label: string, name: string): this {
    this.labelField(label, name);
    return this.inputField("password", name);
  }

  button(text: string): string {
    this._withCustomButton = true;
    return (this._html += `\n<button type='submit'>${text}</button>`);
  }

  html(html: string): string {
    return (this._html += html);
  }

  fieldset(
    legend: string,
    options: FieldsetOptions = {},
    block: (this: Form, form: Form) => void,
  ): this {
    this._html += `\n<fieldset${options.style != null ? ` style='${fetch<string>(options, "style")}'` : ""}${options.id != null ? ` id='${fetch<string>(options, "id")}'` : ""}>\n  <legend>${legend}</legend>\n`;
    block.call(this, this);
    this._html += "\n</fieldset>";
    return this;
  }

  header(title: string, headerInfo: string): this {
    this._html += `      <!DOCTYPE html>
      <html>
      <head>
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
        <title>${title}</title>
        ${this.css()}
        ${headerInfo}
      </head>
      <body>
      <h1>${title}</h1>
      <form method='${fetch<string>(this.options, "method")}' ${this.options.url != null ? `action='${fetch<string>(this.options, "url")}' ` : ""}noValidate='noValidate'>
`;
    return this;
  }

  footer(): this {
    if (this._footer) return this;

    if (!this._withCustomButton) this._html += "\n<button type='submit'>Connect</button>";
    this._html += `      </form>
      </body>
      </html>
`;
    this._footer = true;
    return this;
  }

  toHtml(): string {
    this.footer();
    return this._html;
  }

  toResponse(): ReturnType<Response["finish"]> {
    this.footer();
    return new Response(this._html, 200, { "content-type": "text/html" }).finish();
  }

  /** @internal */
  protected css(): string {
    return `\n<style type='text/css'>${OmniAuth.config().formCss}</style>`;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Form, null, "OmniAuth::Form"]]);
