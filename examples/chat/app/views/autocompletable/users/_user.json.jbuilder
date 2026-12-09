await json.name(h(user.name));
await json.value(user.id);
await json.avatar_url(freshUserAvatarUrl(user));
await json.sgid(user.attachableSgid());
