import { FixedThreadPool, OpenSSL, ThreadPoolExecutor } from "@blazetrails/ruby-compat";
import { RejectedExecutionError } from "@blazetrails/ruby-compat/thread-pool-executor";
import { Trails } from "@blazetrails/trailties";
import { ExpiredSubscription } from "@blazetrails/web-push";
import { Membership } from "../../app/models/membership.ts";
import type { Subscription } from "../../app/models/push/subscription.ts";
import { Connections } from "./connections.ts";
import type { Notification } from "./notification.ts";

type Payload = { title: string; body: string; path: string };
type SubscriptionBatches = {
  findInBatches(options: object, block: (batch: Subscription[]) => Promise<void>): Promise<unknown>;
};

/** Delivers web pushes on a thread pool, without the Trails executor. */
export class Pool {
  readonly deliveryPool: ThreadPoolExecutor;
  readonly invalidationPool: FixedThreadPool;
  readonly connection: Connections;
  readonly invalidSubscriptionHandler: ((subscriptionId: unknown) => unknown) | null;

  constructor({
    invalidSubscriptionHandler,
  }: {
    invalidSubscriptionHandler: ((id: unknown) => unknown) | null;
  }) {
    this.deliveryPool = new ThreadPoolExecutor({ minThreads: 0, maxThreads: 50, maxQueue: 10000 });
    this.invalidationPool = new FixedThreadPool(1);
    this.connection = new Connections();
    this.invalidSubscriptionHandler = invalidSubscriptionHandler;
  }

  async queue(payload: Payload, subscriptions: SubscriptionBatches): Promise<void> {
    await subscriptions.findInBatches({}, async (batch) => {
      const unreadCounts = await Membership.unread()
        .where({ user_id: batch.map((subscription) => subscription.user_id) })
        .group("user_id")
        .count();

      for (const subscription of batch) {
        await this.deliverLater(payload, subscription, {
          badge: unreadCounts.get(subscription.user_id) ?? 0,
        });
      }
    });
  }

  async shutdown(): Promise<void> {
    this.connection.shutdown();
    await this.shutdownPool(this.deliveryPool);
    await this.shutdownPool(this.invalidationPool);
  }

  private async deliverLater(
    payload: Payload,
    subscription: Subscription,
    { badge }: { badge: number },
  ): Promise<void> {
    const notification = await subscription.notification({ ...payload, badge });
    const subscriptionId = subscription.id;

    try {
      this.deliveryPool.post(async () => {
        try {
          await this.deliver(notification, subscriptionId);
        } catch (e) {
          Trails.logger?.error(
            `Error in WebPush::Pool.deliver: ${(e as Error).constructor.name} ${(e as Error).message}`,
          );
        }
      });
    } catch (e) {
      if (!(e instanceof RejectedExecutionError)) throw e;
    }
  }

  private async deliver(notification: Notification, id: unknown): Promise<void> {
    try {
      await notification.deliver({ connection: this.connection });
    } catch (ex) {
      if (!(ex instanceof ExpiredSubscription || ex instanceof OpenSSL.SSL.SSLError)) throw ex;
      if (this.invalidSubscriptionHandler) this.invalidateSubscriptionLater(id);
    }
  }

  private invalidateSubscriptionLater(id: unknown): void {
    this.invalidationPool.post(async () => {
      try {
        await this.invalidSubscriptionHandler!(id);
      } catch (e) {
        Trails.logger?.error(
          `Error in WebPush::Pool.invalid_subscription_handler: ${(e as Error).constructor.name} ${(e as Error).message}`,
        );
      }
    });
  }

  /** @missingRailsCall kill — PERMANENT */
  private async shutdownPool(pool: ThreadPoolExecutor): Promise<void> {
    pool.shutdown();
    await pool.waitForTermination(1);
  }
}
