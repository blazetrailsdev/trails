import { Controller } from "@hotwired/stimulus";

export default class extends Controller {
  static targets = ["log"];

  log(event) {
    const span = document.createElement("div");
    span.textContent = event.type;
    span.dataset.event = event.type;
    this.logTarget.appendChild(span);
  }
}
