import assert from "node:assert/strict";
import test from "node:test";

import {
  applyWheelDelta,
  createOrthoLayout,
  decodeVolumeSamples,
  formatPaneCaption,
  findPlaneAtPoint,
  mapClickToPosition,
  normalizeCrosshairStyle,
  pointsToDevicePixels,
  selectCrosshairMarker,
  prepareIntegerTextureData,
  prepareVolumeTextureData,
  resolveSelectedValue,
  selectedValueAt,
  VolumeTransferReceiver,
} from "../src/volviewer/ortho_view.js";

test("crosshair point values use CSS 96-dpi and device-pixel scaling", () => {
  assert.equal(pointsToDevicePixels(1, 1), 4 / 3);
  assert.equal(pointsToDevicePixels(2.25, 2), 6);
});

test("crosshair dash values are normalized to device pixels", () => {
  assert.deepEqual(
    normalizeCrosshairStyle(
      { visible: true, offset: 1.5, dashes: [3, 2] },
      2,
    ),
    { visible: true, offset: 4, dashes: [8, 16 / 3] },
  );
});

test("hidden crosshair styles remain hidden without dash values", () => {
  assert.deepEqual(
    normalizeCrosshairStyle({ visible: false, offset: 0, dashes: [] }, 2),
    { visible: false, offset: 0, dashes: [] },
  );
});

test("marker selection converts size points and classifies filled markers", () => {
  assert.deepEqual(selectCrosshairMarker("o", 6, 2), {
    visible: true,
    shape: 1,
    filled: true,
    size: 16,
  });
  assert.deepEqual(selectCrosshairMarker("+", 3, 1), {
    visible: true,
    shape: 10,
    filled: false,
    size: 4,
  });
});

test("marker visibility is independent from line visibility", () => {
  const line = normalizeCrosshairStyle({ visible: false, offset: 0, dashes: [] }, 1);
  const marker = selectCrosshairMarker("^", 6, 1);

  assert.equal(line.visible, false);
  assert.equal(marker.visible, true);
  assert.equal(selectCrosshairMarker(null, 6, 1).visible, false);
  assert.equal(selectCrosshairMarker("o", 0, 1).visible, false);
});

test("volume texture preparation preserves explicit finite validity", () => {
  const values = new Float32Array([0.25, Number.NaN, Number.POSITIVE_INFINITY, -1]);

  const validity = prepareVolumeTextureData(values);

  assert.deepEqual([...values], [0.25, 0, 0, -1]);
  assert.deepEqual([...validity], [255, 0, 0, 255]);
});

test("integer texture preparation preserves narrow high-range window differences", () => {
  const values = new Uint32Array([4_294_967_293, 4_294_967_294, 4_294_967_295]);

  assert.deepEqual(
    [...prepareIntegerTextureData(values, 4_294_967_293, 4_294_967_295)],
    [0, 0.5, 1],
  );
});

test("selected values are sampled at z-y-x volume indices", () => {
  const values = new Float32Array(Array.from({ length: 24 }, (_, index) => index));

  assert.equal(selectedValueAt(values, [2, 3, 4], [3, 2, 1]), 23);
  assert.equal(selectedValueAt(values, [2, 3, 4], [4, 2, 1]), undefined);
});

test("integer volumes decode and sample exact extrema", () => {
  const cases = [
    ["uint8", Uint8Array, [0, 255]],
    ["uint16", Uint16Array, [0, 65_535]],
    ["uint32", Uint32Array, [0, 4_294_967_295]],
    ["int8", Int8Array, [-128, 127]],
    ["int16", Int16Array, [-32_768, 32_767]],
    ["int32", Int32Array, [-2_147_483_648, 2_147_483_647]],
  ];

  for (const [dtype, ArrayType, extrema] of cases) {
    const values = decodeVolumeSamples(new ArrayType(extrema).buffer, {
      shape: [1, 1, 2],
      dtype,
    });
    assert.ok(values instanceof ArrayType);
    assert.equal(selectedValueAt(values, [1, 1, 2], [0, 0, 0]), extrema[0]);
    assert.equal(selectedValueAt(values, [1, 1, 2], [1, 0, 0]), extrema[1]);
  }
});

test("float64 volumes decode without changing inspection precision", () => {
  const source = new Float64Array([Math.PI, 10000]);
  const values = decodeVolumeSamples(source.buffer, { shape: [1, 1, 2], dtype: "float64" });

  assert.ok(values instanceof Float64Array);
  assert.equal(selectedValueAt(values, [1, 1, 2], [0, 0, 0]), Math.PI);
  assert.equal(selectedValueAt(values, [1, 1, 2], [1, 0, 0]), 10000);
});

test("volume decoding validates uint8 byte length", () => {
  assert.throws(
    () => decodeVolumeSamples(new Uint8Array([0, 255]).buffer, {
      shape: [1, 1, 3],
      dtype: "uint8",
    }),
    /2 bytes; expected 3/,
  );
});

test("pane captions label coordinates and identify each plane's slice axis", () => {
  const cases = [
    ["XY", "z"],
    ["YZ", "x"],
    ["XZ", "y"],
  ];

  for (const [plane, sliceAxis] of cases) {
    assert.deepEqual(formatPaneCaption(plane, [1, 2, 3], 42, true), {
      plane,
      coordinates: [
        { axis: "x", value: 1, emphasized: sliceAxis === "x" },
        { axis: "y", value: 2, emphasized: sliceAxis === "y" },
        { axis: "z", value: 3, emphasized: sliceAxis === "z" },
      ],
      selectedValue: "42",
    });
  }
});

test("integer pane captions preserve every dtype's extrema in base-10 notation", () => {
  const extrema = [
    [0, "0"], [255, "255"],
    [0, "0"], [65_535, "65535"],
    [0, "0"], [4_294_967_295, "4294967295"],
    [-128, "-128"], [127, "127"],
    [-32_768, "-32768"], [32_767, "32767"],
    [-2_147_483_648, "-2147483648"], [2_147_483_647, "2147483647"],
  ];
  for (const plane of ["XY", "YZ", "XZ"]) {
    for (const [value, expected] of extrema) {
      assert.equal(
        formatPaneCaption(plane, [2, 0, 0], value, true).selectedValue,
        expected,
      );
    }
  }
});

test("volume decoding rejects malformed dtype metadata", () => {
  for (const dtype of [">u4", ["uint8"], null, 8, "toString", "constructor"]) {
    assert.throws(
      () => decodeVolumeSamples(new Uint8Array(4).buffer, {
        shape: [1, 1, 1],
        dtype,
      }),
      /Unsupported volume dtype/,
    );
  }
});

test("failed volume decoding overrides the backend value as invalid", () => {
  assert.equal(resolveSelectedValue(undefined, 4.5, true), "invalid");
  assert.equal(resolveSelectedValue(undefined, 4.5, false), 4.5);
  assert.equal(resolveSelectedValue(7.5, 4.5, false), 7.5);
});

test("floating captions use compact fixed notation with six significant digits", () => {
  assert.equal(formatPaneCaption("XY", [1, 2, 3], 1.23456789).selectedValue, "1.23457");
  assert.equal(formatPaneCaption("XY", [1, 2, 3], 1.23).selectedValue, "1.23");
  assert.equal(formatPaneCaption("XY", [1, 2, 3], 42.0).selectedValue, "42");
});

test("floating caption notation changes at the specified magnitude boundaries", () => {
  const cases = [
    [0.0009999, "9.999e-4"],
    [0.001, "0.001"],
    [0.001001, "0.001001"],
    [9999.99, "9999.99"],
    [10000, "1e+4"],
    [10001, "1.0001e+4"],
  ];

  for (const [value, expected] of cases) {
    assert.equal(formatPaneCaption("YZ", [1, 2, 3], value).selectedValue, expected);
  }
});

test("pane captions name nonfinite and invalid selected values", () => {
  assert.equal(formatPaneCaption("XY", [1, 2, 3], Number.NaN).selectedValue, "NaN");
  assert.equal(formatPaneCaption("YZ", [1, 2, 3], Infinity).selectedValue, "+Infinity");
  assert.equal(formatPaneCaption("XZ", [1, 2, 3], -Infinity).selectedValue, "-Infinity");
  assert.equal(formatPaneCaption("XZ", [1, 2, 3], "broken").selectedValue, "invalid");
});

test("available width establishes one scale and the fitted widget height", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8, 40);

  assert.equal(layout.width, 408);
  assert.equal(layout.height, 328);
  assert.deepEqual(layout.planes.xy.viewport, {
    x: 0,
    y: 0,
    width: 320,
    height: 160,
  });
  assert.deepEqual(layout.planes.yz.viewport, {
    x: 328,
    y: 0,
    width: 80,
    height: 160,
  });
  assert.deepEqual(layout.planes.xz.viewport, {
    x: 0,
    y: 208,
    width: 320,
    height: 80,
  });
});

test("shared axes have equal spans at one global voxel scale", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);
  const { xy, yz, xz } = layout.planes;

  assert.equal(xy.viewport.height, yz.viewport.height);
  assert.equal(xy.viewport.width, xz.viewport.width);
  assert.equal(xz.viewport.height, yz.viewport.width);
});

test("strongly unequal dimensions respond to available width", () => {
  const wide = createOrthoLayout(666, [71, 168, 258], 8, 40);
  const narrow = createOrthoLayout(337, [71, 168, 258], 8, 40);

  assert.deepEqual(wide.planes.xy.viewport, {
    x: 0, y: 0, width: 516, height: 336,
  });
  assert.deepEqual(wide.planes.yz.viewport, {
    x: 524, y: 0, width: 142, height: 336,
  });
  assert.equal(wide.height, 566);
  assert.deepEqual(narrow.planes.xy.viewport, {
    x: 0, y: 0, width: 258, height: 168,
  });
  assert.deepEqual(narrow.planes.yz.viewport, {
    x: 266, y: 0, width: 71, height: 168,
  });
  assert.equal(narrow.height, 327);
});

test("XY click maps the computed image to X/Y and preserves Z", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);

  assert.deepEqual(
    mapClickToPosition(layout, "xy", { x: 240, y: 40 }, [10, 20, 30]),
    [150, 25, 30],
  );
});

test("YZ click maps the computed image to Y/Z and preserves X", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);

  assert.deepEqual(
    mapClickToPosition(layout, "yz", { x: 344, y: 128 }, [10, 20, 30]),
    [10, 80, 10],
  );
});

test("XZ click maps the computed image to X/Z and preserves Y", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);

  assert.deepEqual(
    mapClickToPosition(layout, "xz", { x: 160, y: 208 }, [10, 20, 30]),
    [100, 20, 25],
  );
});

test("clicks in pane gaps are ignored", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);

  assert.equal(
    findPlaneAtPoint(layout, { x: 324, y: 80 }, "viewport"),
    null,
  );
});

test("the bottom-right image edge maps to the final voxel", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);

  assert.deepEqual(
    mapClickToPosition(layout, "xy", { x: 320, y: 160 }, [10, 20, 30]),
    [199, 99, 30],
  );
});

test("wheel distance accumulates before advancing an XY slice", () => {
  const first = applyWheelDelta([10, 20, 30], "xy", [50, 100, 200], 0, 60);
  const second = applyWheelDelta(
    first.position,
    "xy",
    [50, 100, 200],
    first.remainder,
    60,
  );

  assert.deepEqual(first, {
    position: [10, 20, 30],
    remainder: 60,
    changed: false,
  });
  assert.deepEqual(second, {
    position: [10, 20, 31],
    remainder: 20,
    changed: true,
  });
});

test("wheel navigation changes each plane's orthogonal axis", () => {
  assert.deepEqual(
    applyWheelDelta([10, 20, 30], "yz", [50, 100, 200], 0, 200).position,
    [12, 20, 30],
  );
  assert.deepEqual(
    applyWheelDelta([10, 20, 30], "xz", [50, 100, 200], 0, -100).position,
    [10, 19, 30],
  );
});

test("wheel navigation discards excess distance at volume bounds", () => {
  const atBound = applyWheelDelta([198, 20, 30], "yz", [50, 100, 200], 0, 200);
  const reversed = applyWheelDelta(
    atBound.position,
    "yz",
    [50, 100, 200],
    atBound.remainder,
    -100,
  );

  assert.deepEqual(atBound, {
    position: [199, 20, 30],
    remainder: 0,
    changed: true,
  });
  assert.deepEqual(reversed.position, [198, 20, 30]);
});

test("hit testing follows computed image rectangles", () => {
  const layout = createOrthoLayout(408, [50, 100, 200], 8);

  assert.equal(findPlaneAtPoint(layout, { x: 100, y: 25 }, "viewport"), "xy");
  assert.equal(findPlaneAtPoint(layout, { x: 324, y: 100 }, "pane"), null);
  assert.equal(findPlaneAtPoint(layout, { x: 350, y: 100 }, "pane"), "yz");
  assert.equal(findPlaneAtPoint(layout, { x: 300, y: 240 }, "pane"), "xz");
  assert.equal(findPlaneAtPoint(layout, { x: 350, y: 250 }, "pane"), null);
});

test("new metadata replaces incomplete transfer and stale traffic is ignored", () => {
  const receiver = new VolumeTransferReceiver("frontend-a");
  const first = {
    type: "metadata",
    frontend_id: "frontend-a",
    transfer_id: "transfer-1",
    shape: [1, 1, 2],
    dtype: "float32",
    total_bytes: 8,
    chunk_size: 8,
    total_chunks: 1,
  };
  const second = { ...first, transfer_id: "transfer-2" };

  assert.deepEqual(receiver.begin(first), {
    type: "metadata-ack",
    frontend_id: "frontend-a",
    transfer_id: "transfer-1",
  });
  assert.deepEqual(receiver.begin(second), {
    type: "metadata-ack",
    frontend_id: "frontend-a",
    transfer_id: "transfer-2",
  });
  assert.equal(
    receiver.acceptChunk(
      { type: "chunk", frontend_id: "frontend-a", transfer_id: "transfer-1", chunk_id: 0 },
      new Uint8Array(8),
    ),
    null,
  );
  assert.equal(
    receiver.complete({
      type: "transfer-complete",
      frontend_id: "frontend-a",
      transfer_id: "transfer-1",
    }),
    null,
  );

  assert.deepEqual(
    receiver.acceptChunk(
      { type: "chunk", frontend_id: "frontend-a", transfer_id: "transfer-2", chunk_id: 0 },
      new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
    ),
    {
      type: "ack",
      frontend_id: "frontend-a",
      transfer_id: "transfer-2",
      chunk_id: 0,
    },
  );
  const completed = receiver.complete({
    type: "transfer-complete",
    frontend_id: "frontend-a",
    transfer_id: "transfer-2",
  });
  assert.deepEqual([...new Uint8Array(completed.buffer)], [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(completed.metadata, second);
});

test("receiver rejects malformed dtype metadata before allocation", () => {
  const receiver = new VolumeTransferReceiver("frontend-a");

  assert.throws(
    () => receiver.begin({
      type: "metadata",
      frontend_id: "frontend-a",
      transfer_id: "transfer-1",
      shape: [1, 1, 1],
      dtype: ["uint8"],
      total_bytes: 1,
      chunk_size: 1,
      total_chunks: 1,
    }),
    /Invalid volume metadata/,
  );
  assert.equal(receiver.current, null);
});

test("invalid newer metadata still invalidates the previous transfer", () => {
  const receiver = new VolumeTransferReceiver("frontend-a");
  const first = {
    type: "metadata",
    frontend_id: "frontend-a",
    transfer_id: "transfer-1",
    shape: [1, 1, 2],
    dtype: "float32",
    total_bytes: 8,
    chunk_size: 8,
    total_chunks: 1,
  };
  receiver.begin(first);

  assert.throws(
    () => receiver.begin({ ...first, transfer_id: "transfer-2", total_bytes: 0 }),
    /Invalid volume metadata/,
  );
  assert.equal(
    receiver.complete({
      type: "transfer-complete",
      frontend_id: "frontend-a",
      transfer_id: "transfer-1",
    }),
    null,
  );
});
