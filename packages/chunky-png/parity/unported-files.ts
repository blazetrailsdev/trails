import type { UnportedFile } from "../../parity/lib/unported-files/types.js";

const NOT_NEEDED =
  "rqrcode's PNG export (`rqrcode/export/png.rb`) is the only consumer: it builds an " +
  "Image, sets pixels, resizes and encodes. This chunky_png feature is not reached from it.";

const DECODES =
  "Builds its fixture or its expectation by decoding a PNG (`Canvas.from_file` / " +
  "`Datastream.from_blob`, spec_helper's `reference_canvas`); PNG decoding is unported.";

const UNPORTED_SOURCE: [string, string][] = [
  ["canvas/data_url_exporting.rb", "canvas/data_url_exporting_spec.rb"],
  ["canvas/data_url_importing.rb", "canvas/data_url_importing_spec.rb"],
  ["canvas/drawing.rb", "canvas/drawing_spec.rb"],
  ["canvas/masking.rb", "canvas/masking_spec.rb"],
  ["canvas/operations.rb", "canvas/operations_spec.rb"],
  ["canvas/png_decoding.rb", "canvas/png_decoding_spec.rb"],
  ["canvas/stream_exporting.rb", "canvas/stream_exporting_spec.rb"],
  ["canvas/stream_importing.rb", "canvas/stream_importing_spec.rb"],
  ["/dimension.rb", "/dimension_spec.rb"],
  ["/point.rb", "/point_spec.rb"],
  ["/vector.rb", "/vector_spec.rb"],
  ["/rmagick.rb", "/rmagick_spec.rb"],
];

export const CHUNKY_PNG_UNPORTED_FILES: UnportedFile[] = [
  ...UNPORTED_SOURCE.map(([pattern, testFile]) => ({
    package: "chunky-png",
    pattern,
    testFile,
    reason: NOT_NEEDED,
  })),
  { package: "chunky-png", testFile: "/datastream_spec.rb", reason: DECODES },
  { package: "chunky-png", testFile: "/image_spec.rb", reason: DECODES },
  {
    testFile: "canvas_spec.rb",
    className: "#dimension",
    tests: ["should return the dimensions as a Dimension instance"],
    reason: NOT_NEEDED,
  },
  {
    testFile: "canvas_spec.rb",
    className: "#area",
    tests: ["should return the dimensions as two-item array"],
    reason: NOT_NEEDED,
  },
  {
    testFile: "canvas_spec.rb",
    className: "#include?",
    tests: ["should accept strings, arrays, hashes and points as well"],
    reason: NOT_NEEDED,
  },
  {
    testFile: "canvas_spec.rb",
    className: "#row",
    tests: [
      "should give an out of bounds exception when y-coordinate is out of bounds",
      "should return the correct pixels",
    ],
    reason: DECODES,
  },
  {
    testFile: "canvas_spec.rb",
    className: "#column",
    tests: [
      "should give an out of bounds exception when x-coordinate is out of bounds",
      "should return the correct pixels",
    ],
    reason: DECODES,
  },
  {
    testFile: "canvas_spec.rb",
    className: "#replace_canvas",
    tests: ["should change the dimension of the canvas"],
    reason: NOT_NEEDED,
  },
  {
    testFile: "canvas_spec.rb",
    className: "#inspect",
    tests: ["should give a string description of the canvas"],
    reason: NOT_NEEDED,
  },
  ...(
    [
      [
        "#from_hsv",
        [
          "should load colors correctly from an HSV triple",
          "should optionally accept a fourth param for alpha",
        ],
      ],
      [
        "#from_hsl",
        [
          "should load colors correctly from an HSL triple",
          "should optionally accept a fourth param for alpha",
        ],
      ],
      ["#grayscale_teint", ["should calculate the correct grayscale teint"]],
      [
        "#to_grayscale",
        ["should use the grayscale teint for r, g and b", "should preserve the alpha channel"],
      ],
      [
        "#to_hex",
        [
          "should represent colors correcly using hex notation",
          "should represent colors correcly using hex notation without alpha channel",
        ],
      ],
      [
        "#to_hsv",
        [
          "should return a [hue, saturation, value] array",
          "should optionally include the alpha channel",
        ],
      ],
      [
        "#to_hsl",
        [
          "should return a [hue, saturation, lightness] array",
          "should optionally include the alpha channel in the returned array",
        ],
      ],
      [
        "#compose",
        [
          "should use the foregorund color as is when the background color is fully transparent",
          "should use the foregorund color as is when an opaque color is given as foreground color",
          "should use the background color as is when a fully transparent pixel is given as foreground color",
          "should compose pixels correctly with both algorithms",
        ],
      ],
      [
        "#decompose_alpha",
        [
          "should decompose the alpha channel correctly",
          "should return fully transparent if the background channel matches the resulting color",
          "should return fully opaque if the background channel matches the mask color",
          "should return fully opaque if the resulting color matches the mask color",
        ],
      ],
      [
        "#blend",
        [
          "should blend colors correctly",
          "should not matter what color is used as foreground, and what as background",
        ],
      ],
    ] as [string, string[]][]
  ).map(([className, tests]) => ({
    testFile: "color_spec.rb",
    className,
    tests,
    reason: NOT_NEEDED,
  })),
  {
    testFile: "canvas/adam7_interlacing_spec.rb",
    className: "#adam7_merge_pass",
    tests: ["should merge the submatrices correctly"],
    reason: DECODES,
  },
  {
    testFile: "canvas/adam7_interlacing_spec.rb",
    className: "#adam7_extract_pass",
    tests: ["should extract pass  correctly"],
    reason: DECODES,
  },
  {
    testFile: "canvas/png_encoding_spec.rb",
    className: "determining encoding options",
    tests: [
      "should encode an image with color mode indexed correctly",
      "should encode an image with color mode grayscale correctly",
      "should encode an image with color mode grayscale_alpha correctly",
      "should encode an image with color mode truecolor correctly",
      "should encode an image with color mode truecolor_alpha correctly",
      "should encode an image with 2 colors using 1-bit indexed color mode",
      "should encode an image with 4 colors using 2-bit indexed color mode",
      "should encode an image with 16 colors using 4-bit indexed color mode",
      "should encode an image with 256 colors using 8-bit indexed color mode",
      "should use a higher bit depth than necessary if requested",
      "should encode an image with interlacing correctly",
      "should save an image using the normal routine correctly",
      "should save an image using the :fast_rgba routine correctly",
      "should save an image using the :good_compression routine correctly",
      "should save an image using the :best_compression routine correctly",
      "should save an image with black and white only if requested",
    ],
    reason: DECODES,
  },
  {
    testFile: "canvas/resampling_spec.rb",
    className: "#resample_nearest_neighbor",
    tests: [
      "should upscale both axis of the image",
      "should downscale both axis of the image",
      "should downscale the x-axis and upscale the y-axis of the image",
      "should not return itself",
      "should not change the original image's dimensions",
    ],
    reason: DECODES,
  },
  {
    testFile: "canvas/resampling_spec.rb",
    className: "#resample_nearest_neighbor!",
    tests: [
      "should upscale both axis of the image",
      "should downscale both axis of the image",
      "should downscale the x-axis and upscale the y-axis of the image",
      "should return itself",
      "should change the original image's dimensions",
    ],
    reason: DECODES,
  },
  ...["#resample_bilinear", "#resample_bilinear!"].map((className) => ({
    testFile: "canvas/resampling_spec.rb",
    className,
    tests: [
      "should downscale from 2x2 to 1x1 correctly",
      "should upscale from 2x2 to 4x4 correctly",
      "should upscale both axis of the image",
      "should downscale both axis of the image",
      "should downscale the x-axis and upscale the y-axis of the image",
      "should not return itself",
      "should not change the original image's dimensions",
      "should return itself",
      "should change the original image's dimensions",
    ],
    reason: NOT_NEEDED,
  })),
];
