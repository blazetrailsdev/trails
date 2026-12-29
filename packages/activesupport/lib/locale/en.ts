import { ActiveSupport } from "../namespaces.js";

export const en: Record<string, unknown> = {
  date: {
    formats: {
      default: "%Y-%m-%d",
      short: "%b %d",
      long: "%B %d, %Y",
    },

    day_names: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
    abbr_day_names: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],

    month_names: [
      null,
      "January",
      "February",
      "March",
      "April",
      "May",
      "June",
      "July",
      "August",
      "September",
      "October",
      "November",
      "December",
    ],
    abbr_month_names: [
      null,
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ],
    order: [Symbol.for("year"), Symbol.for("month"), Symbol.for("day")],
  },

  time: {
    formats: {
      default: "%a, %d %b %Y %H:%M:%S %z",
      short: "%d %b %H:%M",
      long: "%B %d, %Y %H:%M",
    },
    am: "am",
    pm: "pm",
  },

  support: {
    array: {
      words_connector: ", ",
      two_words_connector: " and ",
      last_word_connector: ", and ",
    },
  },

  number: {
    format: {
      separator: ".",
      delimiter: ",",
      precision: 3,
      round_mode: "default",
      significant: false,
      strip_insignificant_zeros: false,
    },

    currency: {
      format: {
        format: "%u%n",
        negative_format: "-%u%n",
        unit: "$",
        separator: ".",
        delimiter: ",",
        precision: 2,
        significant: false,
        strip_insignificant_zeros: false,
      },
    },

    percentage: {
      format: {
        delimiter: "",
        format: "%n%",
      },
    },

    precision: {
      format: {
        delimiter: "",
      },
    },

    human: {
      format: {
        delimiter: "",
        precision: 3,
        significant: true,
        strip_insignificant_zeros: true,
      },
      storage_units: {
        format: "%n %u",
        units: {
          byte: {
            one: "Byte",
            other: "Bytes",
          },
          kb: "KB",
          mb: "MB",
          gb: "GB",
          tb: "TB",
          pb: "PB",
          eb: "EB",
          zb: "ZB",
        },
      },
      decimal_units: {
        format: "%n %u",
        units: {
          unit: "",
          thousand: "Thousand",
          million: "Million",
          billion: "Billion",
          trillion: "Trillion",
          quadrillion: "Quadrillion",
        },
      },
    },

    nth: {
      ordinals: (_key: unknown, options: { number?: unknown }) => {
        const number = Number(options.number);
        switch (number) {
          case 1:
            return "st";
          case 2:
            return "nd";
          case 3:
            return "rd";
          case 4:
          case 5:
          case 6:
          case 7:
          case 8:
          case 9:
          case 10:
          case 11:
          case 12:
          case 13:
            return "th";
        }
        let numModulo = Math.abs(Math.trunc(number)) % 100;
        if (numModulo > 13) numModulo %= 10;
        switch (numModulo) {
          case 1:
            return "st";
          case 2:
            return "nd";
          case 3:
            return "rd";
          default:
            return "th";
        }
      },

      ordinalized: (_key: unknown, options: { number?: unknown }) =>
        `${options.number}${ActiveSupport.Inflector.ordinal(Number(options.number))}`,
    },
  },
};
