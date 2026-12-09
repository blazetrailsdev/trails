await json.cacheBang(user, async () => {
  await json.call(user, "id", "name", "role");

  await json.avatar_url(freshUserAvatarUrl(user));
});
