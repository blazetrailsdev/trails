# Dates

## A Ruby `::Date` value is a `Temporal.PlainDate` (`Date.parse`, `Date.today`, `to_date`)

Ruby has one `::Date` value. Every builder of the class answers it
(`vendor/date/v3.4.1/ext/date/date_core.c`), and so does every `to_date`. In
trails that value is `Temporal.PlainDate`, the platform's own calendar date.

- `Date.parse`, `Date.today`, `Date.civil`, `Date.jd`, `Date.strptime` and the
  other builders of `@blazetrails/date`'s `Date` answer a `Temporal.PlainDate`,
  and so do `Date#toDate`, `DateTime#toDate`, `Time#toDate`,
  `TimeWithZone#toDate` and `String#to_date`'s port. ActiveSupport's Date core
  extensions take one as their receiver.
- `new Date(...)` is the port's calendar arithmetic, with `jd`, `cweek` and the
  reform date. `toDate()` turns it into the value.
- `DateTime` is not affected: `DateTime.parse` and its siblings answer a
  `DateTime`. A `Temporal.PlainDateTime` or `Temporal.ZonedDateTime` is still
  accepted as a `::DateTime` value, so `Extensions.writeDatetime`
  (`packages/activesupport/lib/message-pack/extensions.ts`) converts one before
  it reads `jd`.

A `Temporal.PlainDate` is ISO 8601 only. It has no Julian days before the reform
of 1582, and its years end at -271821 and 275760. Those dates pack to other
msgpack bytes than Ruby's (`packages/msgpack/parity/boundaries.ts`).

Answering the port's own `Date` was considered and rejected: from some builders
only, it leaves two `::Date` values side by side, and from all of them it changes
the receiver of every Date core extension. Ruled by the operator on 2026-12-28.
The receipts at these sites are `PERMANENT`, and there is no story to change what
a builder or a `to_date` answers.
