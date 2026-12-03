import type { Relation } from "@blazetrails/activerecord";
import { stripThenable } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import { Membership } from "../membership.ts";
import type { Message } from "../message.ts";
import { Subscription } from "../push/subscription.ts";
import type { Room } from "../room.ts";
import { User } from "../user.ts";

export interface Payload {
  title: string | null;
  body: string;
  path: string;
}

type SubscriptionScope = Omit<Relation<Subscription>, "then"> | Relation<Subscription>;

interface WebPushPool {
  queue(payload: Payload, subscriptions: SubscriptionScope): unknown;
}

export class MessagePusher {
  readonly room: Room;
  readonly message: Message;

  constructor({ room, message }: { room: Room; message: Message }) {
    this.room = room;
    this.message = message;
  }

  async push(): Promise<Payload> {
    const payload = await this.buildPayload();
    await this.pushToUsersInvolvedInEverything(payload);
    await this.pushToUsersInvolvedInMentions(payload);
    return payload;
  }

  private async buildPayload(): Promise<Payload> {
    if (this.room.isDirect()) {
      return await this.buildDirectPayload();
    } else {
      return await this.buildSharedPayload();
    }
  }

  private async buildDirectPayload(): Promise<Payload> {
    return {
      title: (await this.message.creator).name,
      body: await this.message.plainTextBody(),
      path: (
        Trails.application.routes().urlHelpers() as unknown as { roomPath(r: Room): string }
      ).roomPath(this.room),
    };
  }

  private async buildSharedPayload(): Promise<Payload> {
    return {
      title: this.room.name,
      body: `${(await this.message.creator).name}: ${await this.message.plainTextBody()}`,
      path: (
        Trails.application.routes().urlHelpers() as unknown as { roomPath(r: Room): string }
      ).roomPath(this.room),
    };
  }

  private async pushToUsersInvolvedInEverything(payload: Payload): Promise<void> {
    await this.enqueuePayloadForDelivery(
      payload,
      await this.pushSubscriptionsForUsersInvolvedInEverything(),
    );
  }

  private async pushToUsersInvolvedInMentions(payload: Payload): Promise<void> {
    await this.enqueuePayloadForDelivery(
      payload,
      await this.pushSubscriptionsForMentionableUsers(await this.message.mentionees()),
    );
  }

  private async pushSubscriptionsForUsersInvolvedInEverything(): Promise<
    Omit<Relation<Subscription>, "then">
  > {
    return stripThenable(
      (await this.relevantSubscriptions()).merge(
        (
          Membership as unknown as { involvedInEverything(): Relation<Membership> }
        ).involvedInEverything(),
      ) as Relation<Subscription>,
    );
  }

  private async pushSubscriptionsForMentionableUsers(
    mentionees: Omit<Relation<User, boolean>, "then">,
  ): Promise<Omit<Relation<Subscription>, "then">> {
    return stripThenable(
      (await this.relevantSubscriptions())
        .merge(
          (
            Membership as unknown as { involvedInMentions(): Relation<Membership> }
          ).involvedInMentions(),
        )
        .where({ user_id: await mentionees.ids() }),
    );
  }

  private async relevantSubscriptions(): Promise<Omit<Relation<Subscription>, "then">> {
    const creator = await this.message.creator;
    return stripThenable(
      Subscription.joins({ user: ":memberships" })
        .merge(User.active())
        .merge(
          Membership.visible()
            .disconnected()
            .where({ room: this.room })
            .where()
            .not({ user: creator }),
        ) as Relation<Subscription>,
    );
  }

  private async enqueuePayloadForDelivery(
    payload: Payload,
    subscriptions: SubscriptionScope,
  ): Promise<void> {
    await (Trails.configuration!.x as unknown as { webPushPool: WebPushPool }).webPushPool.queue(
      payload,
      subscriptions,
    );
  }
}
