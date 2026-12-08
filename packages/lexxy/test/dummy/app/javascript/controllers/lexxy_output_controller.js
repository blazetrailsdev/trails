import { Controller } from "@hotwired/stimulus";
import Prism from "prismjs";
import * as prettier from "prettier/standalone";
import * as htmlParser from "prettier/plugins/html";

export default class extends Controller {
  static targets = ["editor", "outputHtml", "outputText"];

  connect() {
    this.refresh();
  }

  async refresh() {
    const code = this.editorTarget.value.trim();
    let formattedCode = await prettier.format(code, {
      parser: "html",
      plugins: [htmlParser],
      printWidth: 80,
      tabWidth: 2,
      useTabs: false,
    });

    const escaped = document.createElement("textarea");
    escaped.innerText = this.editorTarget.toString().trim();
    this.outputTextTarget.innerHTML = escaped.innerHTML;
    escaped.remove();

    formattedCode = formattedCode.replace(/<br\s*\/>/g, "<br/>");
    const highlightedCode = Prism.highlight(formattedCode, Prism.languages.html, "html");

    this.outputHtmlTarget.innerHTML = `<code class="language-html">${highlightedCode}</code>`;
  }
}
