# @blazetrails/tzinfo

A port of the [tzinfo](https://github.com/tzinfo/tzinfo) 2.x gem. `Timezone.get`
and `Timezone.allIdentifiers` read `DataSource.get()`, which is the
`RubyDataSource` over the zone definitions generated from
[tzinfo-data](https://github.com/tzinfo/tzinfo-data) and shipped in this package.

`@blazetrails/tzinfo/data/all` loads every definition at once, for a runtime that
cannot require one on first use. The browser entry imports it.

tzinfo's zoneinfo reader is not ported: `DataSource.set("zoneinfo")` raises.
