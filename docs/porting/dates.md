# Dates

## A Ruby `::Date` value is a `Temporal.PlainDate` (`Date.parse`, `Date.today`, `to_date`)

Ruby has one `::Date` value. Every builder of the class answers it
(`vendor/date/v3.5.1/ext/date/date_core.c`), and so does every `to_date`. In
trails that value is `Temporal.PlainDate`, the platform's own calendar date.

- `Date.parse`, `Date.today`, `Date.civil`, `Date.jd`, `Date.strptime` and the
  other builders of `@blazetrails/date`'s `Date` answer a `Temporal.PlainDate`,
  and so do `Date#toDate`, `DateTime#toDate`, `Time#toDate`,
  `TimeWithZone#toDate` and `String#to_date`'s port. ActiveSupport's Date core
  extensions take one as their receiver, and are also installed on the port's
  `Date`.
- `Date.current`, `Date.yesterday` and `Date.tomorrow` are an exception that is
  not ruled on: they still answer the port's own `Date`. They converge in
  `date-current-answers-the-plain-date-value`.
- `new Date(...)` is the port's calendar arithmetic, with `jd`, `cweek` and the
  reform date. `toDate()` turns it into the value.
- `DateTime` is not affected: `DateTime.parse` and its siblings answer a
  `DateTime`. A `Temporal.PlainDateTime` or `Temporal.ZonedDateTime` is still
  accepted as a `::DateTime` value, so `Extensions.writeDatetime`
  (`packages/activesupport/lib/message-pack/extensions.ts`) converts one before
  it reads `jd`.

A `Temporal.PlainDate` is ISO 8601 only. It has no Julian calendar, and its
years end at -271821 and 275760. So trails differs from Ruby in two ways on
some dates (`packages/msgpack/parity/boundaries.ts`):

- **No value.** A year outside that range, or a day only the Julian calendar has
  (1500-02-29), raises `DateError` ("invalid date"). Ruby builds both.
- **Another absolute day.** Almost any other day before the reform of 1582 keeps the
  year, month and day Ruby spells, but those name a different absolute day in
  ISO 8601. Its weekday and ISO week differ from Ruby's, and so do its msgpack
  bytes, which hold the Julian day number.

A subclass is lost on every date. Ruby's builders allocate the receiver's class,
so `DateSubclass.today` is a `DateSubclass`; in trails it is a
`Temporal.PlainDate`. Rails' assertions on `DateSubclass.today`
(`activesupport/test/time_travel_test.rb:465`) cannot be ported.

Answering the port's own `Date` was considered and rejected: from some builders
only, it leaves two `::Date` values side by side, and from all of them it changes
the receiver of every Date core extension. Ruled by the operator on 2026-12-28.
The receipts at these sites are `PERMANENT`, and no story changes what a builder or
a `to_date` answers.
