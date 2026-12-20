puts({
  rooms: Turbo::StreamsChannel.signed_stream_name("rooms"),
  roomMessages: Turbo::StreamsChannel.signed_stream_name([ Room.find(1), :messages ]),
  userRooms: User.order(:id).map { |user| Turbo::StreamsChannel.signed_stream_name([ user, :rooms ]) }
}.to_json)
