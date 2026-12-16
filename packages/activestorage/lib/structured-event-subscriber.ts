import {
  NotificationEvent as Event,
  StructuredEventSubscriber as BaseStructuredEventSubscriber,
} from "@blazetrails/activesupport";
import { round } from "@blazetrails/ruby-compat/numeric";
import { ActiveStorage } from "./active-storage.js";

export class StructuredEventSubscriber extends BaseStructuredEventSubscriber {
  serviceUpload(event: Event): unknown {
    return this.emitEvent("active_storage.service_upload", undefined, {
      key: event.payload.key,
      checksum: event.payload.checksum,
      duration_ms: round(event.duration, 2),
    });
  }

  serviceDownload(event: Event): unknown {
    return this.emitEvent("active_storage.service_download", undefined, {
      key: event.payload.key,
      duration_ms: round(event.duration, 2),
    });
  }

  serviceStreamingDownload(event: Event): unknown {
    return this.emitEvent("active_storage.service_streaming_download", undefined, {
      key: event.payload.key,
      duration_ms: round(event.duration, 2),
    });
  }

  preview(event: Event): unknown {
    return this.emitEvent("active_storage.preview", undefined, {
      key: event.payload.key,
      duration_ms: round(event.duration, 2),
    });
  }

  serviceDelete(event: Event): unknown {
    return this.emitEvent("active_storage.service_delete", undefined, {
      key: event.payload.key,
      duration_ms: round(event.duration, 2),
    });
  }

  serviceDeletePrefixed(event: Event): unknown {
    return this.emitEvent("active_storage.service_delete_prefixed", undefined, {
      prefix: event.payload.prefix,
      duration_ms: round(event.duration, 2),
    });
  }

  serviceExist(event: Event): unknown {
    return this.emitDebugEvent("active_storage.service_exist", undefined, {
      key: event.payload.key,
      exist: event.payload.exist,
      duration_ms: round(event.duration, 2),
    });
  }

  static {
    this.debugOnly("service_exist");
  }

  serviceUrl(event: Event): unknown {
    return this.emitDebugEvent("active_storage.service_url", undefined, {
      key: event.payload.key,
      url: event.payload.url,
      duration_ms: round(event.duration, 2),
    });
  }

  static {
    this.debugOnly("service_url");
  }

  serviceMirror(event: Event): unknown {
    return this.emitDebugEvent("active_storage.service_mirror", undefined, {
      key: event.payload.key,
      checksum: event.payload.checksum,
      duration_ms: round(event.duration, 2),
    });
  }

  static {
    this.debugOnly("service_mirror");
  }
}

ActiveStorage.StructuredEventSubscriber = StructuredEventSubscriber;

StructuredEventSubscriber.attachTo("active_storage");
