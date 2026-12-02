import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { Process } from "@blazetrails/ruby-compat/process";

export interface AdapterServer {
  logger: unknown;
  config: { cable: Record<string, unknown> };
}

export class Base {
  readonly logger: unknown;
  readonly server: AdapterServer;

  constructor(server: AdapterServer) {
    this.server = server;
    this.logger = this.server.logger;
  }

  async broadcast(_channel: string, _payload: unknown): Promise<unknown> {
    throw new NotImplementedError();
  }

  async subscribe(
    _channel: string,
    _messageCallback: (message: unknown) => unknown,
    _successCallback: (() => unknown) | null = null,
  ): Promise<unknown> {
    throw new NotImplementedError();
  }

  async unsubscribe(
    _channel: string,
    _messageCallback: (message: unknown) => unknown,
  ): Promise<unknown> {
    throw new NotImplementedError();
  }

  async shutdown(): Promise<unknown> {
    throw new NotImplementedError();
  }

  identifier(): unknown {
    const cable = this.server.config.cable;
    return cable.id != null && cable.id !== false
      ? cable.id
      : (cable.id = `ActionCable-PID-${Process.pid}`);
  }
}
