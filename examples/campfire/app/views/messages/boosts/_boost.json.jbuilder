await json.cacheBang(boost, async () => {
  await json.call(boost, "id", "content");

  await json.created_at(boost.created_at.utc());

  await json.booster(await boost.booster, { partial: "users/user", as: "user" });

  await json.message(async () => {
    await json.id(boost.message_id);
    await json.url(roomMessageUrl(await (await boost.message).room, await boost.message));
  });
});
