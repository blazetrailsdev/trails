# Recording `passkey.json`

`passkey.rb` adds a passkey through the gem's own controllers on Rails, then prints the rows it
saved and a sign-in that the gem accepted. Run it in a checkout of devise-webauthn v0.6.0, because
it boots that checkout's `spec/internal` app:

```sh
echo 'gem "webauthn", "3.5.2"' >> Gemfile
bundle install
RAILS_ENV=test bundle exec ruby path/to/passkey.rb > passkey.json
```

The script stops on any other webauthn version. The gem's lockfile has 3.4.1, whose fake client
marks a key as backed up but not eligible for backup. webauthn 3.5.2, the version trails ports,
refuses that sign-in.
