import { defineConstants } from "@blazetrails/ruby-compat/classpath";
import * as m0 from "./base.js";
import * as m1 from "./callbacks.js";
import * as m2 from "./collector.js";
import * as m3 from "./delivery-methods.js";
import * as m4 from "./form-builder.js";
import * as m5 from "./gem-version.js";
import * as m6 from "./inline-preview-interceptor.js";
import * as m7 from "./log-subscriber.js";
import * as m8 from "./mail-delivery-job.js";
import * as m9 from "./mail-helper.js";
import * as m10 from "./message-delivery.js";
import * as m11 from "./parameterized.js";
import * as m12 from "./preview.js";
import * as m13 from "./queued-delivery.js";
import * as m14 from "./rescuable.js";
import * as m15 from "./structured-event-subscriber.js";

defineConstants([
  [() => m0, "Base", "ActionMailer::Base"],
  [() => m0, "Base.LateAttachmentsProxy", "ActionMailer::Base::LateAttachmentsProxy"],
  [() => m0, "NullMail", "ActionMailer::Base::NullMail"],
  [() => m1, "Callbacks", "ActionMailer::Callbacks"],
  [() => m1, "ClassMethods", "ActionMailer::Callbacks::ClassMethods"],
  [() => m2, "Collector", "ActionMailer::Collector"],
  [() => m3, "DeliveryMethods", "ActionMailer::DeliveryMethods"],
  [() => m3, "ClassMethods", "ActionMailer::DeliveryMethods::ClassMethods"],
  [() => m4, "FormBuilder", "ActionMailer::FormBuilder"],
  [() => m4, "ClassMethods", "ActionMailer::FormBuilder::ClassMethods"],
  [() => m6, "InlinePreviewInterceptor", "ActionMailer::InlinePreviewInterceptor"],
  [() => m7, "LogSubscriber", "ActionMailer::LogSubscriber"],
  [() => m8, "MailDeliveryJob", "ActionMailer::MailDeliveryJob"],
  [() => m9, "MailHelper", "ActionMailer::MailHelper"],
  [() => m10, "MessageDelivery", "ActionMailer::MessageDelivery"],
  [() => m11, "Parameterized", "ActionMailer::Parameterized"],
  [() => m11, "ClassMethods", "ActionMailer::Parameterized::ClassMethods"],
  [() => m11, "Mailer", "ActionMailer::Parameterized::Mailer"],
  [() => m11, "MessageDelivery", "ActionMailer::Parameterized::MessageDelivery"],
  [() => m12, "Preview", "ActionMailer::Preview"],
  [() => m12, "Previews", "ActionMailer::Previews"],
  [() => m12, "ClassMethods", "ActionMailer::Previews::ClassMethods"],
  [() => m13, "QueuedDelivery", "ActionMailer::QueuedDelivery"],
  [() => m14, "Rescuable", "ActionMailer::Rescuable"],
  [() => m15, "StructuredEventSubscriber", "ActionMailer::StructuredEventSubscriber"],
  [() => m5, "VERSION", "ActionMailer::VERSION"],
]);
