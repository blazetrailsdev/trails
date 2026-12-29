import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../lib/aasm.js";
import { Example } from "../support/example.js";

export class SimpleMultipleExample extends Example {
  static {
    include(this, AASM);

    this.aasm("move", (aasm) => {
      aasm.state("standing", { initial: true });
      aasm.state("walking");
      aasm.state("running");

      aasm.event("walk", (event) => {
        event.transitions({ from: "standing", to: "walking" });
      });
      aasm.event("run", (event) => {
        event.transitions({ from: ["standing", "walking"], to: "running" });
      });
      aasm.event("hold", (event) => {
        event.transitions({ from: ["walking", "running"], to: "standing" });
      });
    });
  }

  static {
    this.aasm("work", (aasm) => {
      aasm.state("sleeping", { initial: true });
      aasm.state("processing");

      aasm.event("start", (event) => {
        event.transitions({ from: "sleeping", to: "processing" });
      });
      aasm.event("stop", (event) => {
        event.transitions({ from: "processing", to: "sleeping" });
      });
    });
  }

  static {
    this.aasm("question", (aasm) => {
      aasm.state("answered", { initial: true });
      aasm.state("asked");

      aasm.event("ask", { bindingEvent: "start" }, (event) => {
        event.transitions({ from: "answered", to: "asked" });
      });
      aasm.event("answer", { bindingEvent: "stop" }, (event) => {
        event.transitions({ from: "asked", to: "answered" });
      });
    });
  }
}
