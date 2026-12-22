import { UNSAFE_ATTRIBUTES_FOR_SERIALIZATION } from "@blazetrails/devise/models/authenticatable";

const list = [
  "invitation_token",
  "invitation_created_at",
  "invitation_sent_at",
  "invitation_accepted_at",
  "invitation_limit",
  "invited_by_type",
  "invited_by_id",
  "invitations_count",
];

UNSAFE_ATTRIBUTES_FOR_SERIALIZATION.push(...list);
