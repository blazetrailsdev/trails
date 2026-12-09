await json.cacheBang(message, async () => {
  await json.call(message, "id");

  await json.created_at(message.created_at.utc());

  await json.body(async () => {
    await json.plain_text(await message.plainTextBody());
    await json.html(await (await message.body).toString());
  });

  await json.creator(await message.creator, { partial: "users/user", as: "user" });

  await json.room(async () => {
    await json.id(message.room_id);
  });

  await json.url(roomMessageUrl(await message.room, message));
});
