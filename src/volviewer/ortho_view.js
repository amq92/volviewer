const PLANE_AXES = {
  xy: { horizontal: 0, vertical: 1, orthogonal: 2 },
  yz: { horizontal: 2, vertical: 1, orthogonal: 0 },
  xz: { horizontal: 0, vertical: 2, orthogonal: 1 },
};

function axisSize(shape, axis) {
  return shape[2 - axis];
}

export function createOrthoLayout(canvasWidth, shape, gap, captionHeight = 0) {
  const [depth, height, width] = shape;
  const voxelScale = Math.max(0, (canvasWidth - gap) / (width + depth));
  const scaledWidth = Math.max(1, Math.round(width * voxelScale));
  const scaledHeight = Math.max(1, Math.round(height * voxelScale));
  const scaledDepth = Math.max(1, canvasWidth - gap - scaledWidth);
  const secondRowY = scaledHeight + captionHeight + gap;
  const layoutHeight = secondRowY + scaledDepth + captionHeight;
  const xyViewport = { x: 0, y: 0, width: scaledWidth, height: scaledHeight };
  const yzViewport = {
    x: scaledWidth + gap,
    y: 0,
    width: scaledDepth,
    height: scaledHeight,
  };
  const xzViewport = {
    x: 0,
    y: secondRowY,
    width: scaledWidth,
    height: scaledDepth,
  };

  return {
    width: canvasWidth,
    height: layoutHeight,
    shape,
    status: {
      x: scaledWidth + gap,
      y: secondRowY,
      width: scaledDepth,
      height: scaledDepth + captionHeight,
    },
    planes: {
      xy: {
        pane: { ...xyViewport, height: scaledHeight + captionHeight },
        viewport: xyViewport,
      },
      yz: {
        pane: { ...yzViewport, height: scaledHeight + captionHeight },
        viewport: yzViewport,
      },
      xz: {
        pane: { ...xzViewport, height: scaledDepth + captionHeight },
        viewport: xzViewport,
      },
    },
  };
}

function containsPoint(region, point) {
  return (
    point.x >= region.x &&
    point.x <= region.x + region.width &&
    point.y >= region.y &&
    point.y <= region.y + region.height
  );
}

export function findPlaneAtPoint(layout, point, regionName) {
  for (const [planeName, plane] of Object.entries(layout.planes)) {
    if (containsPoint(plane[regionName], point)) return planeName;
  }
  return null;
}

export function mapClickToPosition(layout, planeName, point, position) {
  const axes = PLANE_AXES[planeName];
  if (!axes) throw new Error(`Unsupported plane "${planeName}".`);

  const { viewport } = layout.planes[planeName];
  if (!containsPoint(viewport, point)) return null;

  const horizontalSize = axisSize(layout.shape, axes.horizontal);
  const verticalSize = axisSize(layout.shape, axes.vertical);
  const horizontal = Math.min(
    Math.floor(((point.x - viewport.x) / viewport.width) * horizontalSize),
    horizontalSize - 1,
  );
  const vertical = Math.min(
    Math.floor(((point.y - viewport.y) / viewport.height) * verticalSize),
    verticalSize - 1,
  );
  const next = [...position];
  next[axes.horizontal] = horizontal;
  next[axes.vertical] = vertical;
  return next;
}

export function applyWheelDelta(
  position,
  planeName,
  shape,
  remainder,
  delta,
  threshold = 100,
) {
  const axes = PLANE_AXES[planeName];
  if (!axes) throw new Error(`Unsupported plane "${planeName}".`);

  const total = remainder + delta;
  const requestedSteps = Math.trunc(total / threshold);
  if (requestedSteps === 0) {
    return { position: [...position], remainder: total, changed: false };
  }

  const next = [...position];
  const orthogonalSize = axisSize(shape, axes.orthogonal);
  next[axes.orthogonal] = Math.min(
    Math.max(next[axes.orthogonal] + requestedSteps, 0),
    orthogonalSize - 1,
  );
  const appliedSteps =
    next[axes.orthogonal] - position[axes.orthogonal];
  return {
    position: next,
    remainder:
      appliedSteps === requestedSteps ? total - requestedSteps * threshold : 0,
    changed: appliedSteps !== 0,
  };
}

export function pointsToDevicePixels(points, devicePixelRatio) {
  return points * (96 / 72) * devicePixelRatio;
}

export function normalizeCrosshairStyle(style, devicePixelRatio) {
  if (!style.visible) return { visible: false, offset: 0, dashes: [] };
  return {
    visible: true,
    offset: pointsToDevicePixels(style.offset, devicePixelRatio),
    dashes: style.dashes.map((dash) =>
      pointsToDevicePixels(dash, devicePixelRatio),
    ),
  };
}

const MARKER_SPECS = {
  ".": [1, true], ",": [1, true], o: [1, true],
  v: [2, true], "^": [3, true], "<": [4, true], ">": [5, true],
  "1": [2, false], "2": [3, false], "3": [4, false], "4": [5, false],
  "8": [6, true], s: [7, true], p: [8, true], "*": [9, true],
  h: [6, true], H: [6, true], "+": [10, false], x: [11, false],
  D: [12, true], d: [12, true], "|": [13, false], _: [14, false],
  P: [10, true], X: [11, true],
};

export function selectCrosshairMarker(marker, sizePoints, devicePixelRatio) {
  if (marker == null || !(marker in MARKER_SPECS)) {
    return { visible: false, shape: 0, filled: false, size: 0 };
  }
  const [shape, filled] = MARKER_SPECS[marker];
  return {
    visible: sizePoints > 0,
    shape,
    filled,
    size: pointsToDevicePixels(sizePoints, devicePixelRatio),
  };
}

export function selectedValueAt(values, shape, position) {
  if (!ArrayBuffer.isView(values) || !Array.isArray(shape)) return undefined;
  const [depth, height, width] = shape;
  const [x, y, z] = position;
  if (
    ![x, y, z].every(Number.isInteger) ||
    x < 0 || x >= width || y < 0 || y >= height || z < 0 || z >= depth
  ) return undefined;
  return values[(z * height + y) * width + x];
}

const VOLUME_ARRAYS = {
  float32: Float32Array,
  float64: Float64Array,
  uint8: Uint8Array,
  uint16: Uint16Array,
  uint32: Uint32Array,
  int8: Int8Array,
  int16: Int16Array,
  int32: Int32Array,
};

function isSupportedVolumeDtype(dtype) {
  return typeof dtype === "string" && Object.hasOwn(VOLUME_ARRAYS, dtype);
}

function isIntegerVolumeDtype(dtype) {
  return isSupportedVolumeDtype(dtype) && dtype !== "float32" && dtype !== "float64";
}

export function decodeVolumeSamples(buffer, metadata) {
  const ArrayType = isSupportedVolumeDtype(metadata.dtype)
    ? VOLUME_ARRAYS[metadata.dtype]
    : undefined;
  if (!ArrayType) {
    throw new Error(`Unsupported volume dtype "${metadata.dtype}".`);
  }
  if (
    !Array.isArray(metadata.shape) ||
    metadata.shape.length !== 3 ||
    metadata.shape.some((size) => !Number.isInteger(size) || size <= 0)
  ) {
    throw new Error("Volume shape must contain three positive dimensions.");
  }
  const sampleCount = metadata.shape.reduce((product, size) => product * size, 1);
  const expectedBytes = sampleCount * ArrayType.BYTES_PER_ELEMENT;
  if (buffer.byteLength !== expectedBytes) {
    throw new Error(
      `Volume buffer has ${buffer.byteLength} bytes; expected ${expectedBytes}.`,
    );
  }
  return new ArrayType(buffer.slice(0));
}

export function prepareIntegerTextureData(values, vmin, vmax) {
  const textureData = new Float32Array(values.length);
  const width = Math.max(vmax - vmin, Number.MIN_VALUE);
  for (let index = 0; index < values.length; index += 1) {
    textureData[index] = Math.min(1, Math.max(0, (values[index] - vmin) / width));
  }
  return textureData;
}

export function prepareVolumeTextureData(values) {
  const validity = new Uint8Array(values.length);
  for (let index = 0; index < values.length; index += 1) {
    if (Number.isFinite(values[index])) {
      validity[index] = 255;
    } else {
      values[index] = 0;
    }
  }
  return validity;
}

const VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec2 aPosition;
out vec2 vTexturePosition;

void main() {
  vTexturePosition = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

function createSliceFragmentShader(texturePosition) {
  return `#version 300 es
precision highp float;
precision highp sampler3D;

uniform sampler3D uVolume;
uniform sampler3D uValidity;
uniform sampler2D uColormap;
uniform float uSlice;
uniform float uWindowMin;
uniform float uWindowMax;
uniform vec3 uInvalidColor;
uniform vec2 uCrosshair;
uniform vec2 uCrosshairWidth;
uniform vec4 uCrosshairColor;
uniform bool uCrosshairVisible;
uniform bool uMarkerVisible;
uniform int uMarkerShape;
uniform bool uMarkerFilled;
uniform float uMarkerSize;
uniform vec2 uViewportSize;
uniform float uCornerRadius;
uniform vec2 uDashOrigin;
uniform float uDashOffset;
uniform float uDashPeriod;
uniform int uDashCount;
uniform float uDashes[64];

in vec2 vTexturePosition;
out vec4 outColor;

void main() {
  vec2 panePosition = vTexturePosition * uViewportSize;
  vec2 cornerDistance = min(panePosition, uViewportSize - panePosition);
  if (
    uCornerRadius > 0.0 &&
    cornerDistance.x < uCornerRadius &&
    cornerDistance.y < uCornerRadius &&
    length(cornerDistance - vec2(uCornerRadius)) > uCornerRadius
  ) discard;

  vec3 texturePosition = ${texturePosition};
  float value = texture(uVolume, texturePosition).r;
  float validity = texture(uValidity, texturePosition).r;
  float width = max(uWindowMax - uWindowMin, 1e-20);
  float intensity = clamp((value - uWindowMin) / width, 0.0, 1.0);
  vec3 color = validity < 0.5
    ? uInvalidColor
    : texture(uColormap, vec2(intensity, 0.5)).rgb;
  outColor = vec4(color, 1.0);
  vec2 crosshairDistance = abs(vTexturePosition - uCrosshair);
  bool vertical = crosshairDistance.x <= uCrosshairWidth.x;
  bool horizontal = crosshairDistance.y <= uCrosshairWidth.y;
  float along = vertical
    ? gl_FragCoord.y - uDashOrigin.y
    : gl_FragCoord.x - uDashOrigin.x;
  bool dashOn = uDashCount == 0;
  if (!dashOn) {
    float cursor = mod(along + uDashOffset, uDashPeriod);
    for (int index = 0; index < 64; index++) {
      if (index >= uDashCount) break;
      if (cursor <= uDashes[index]) {
        dashOn = index % 2 == 0;
        break;
      }
      cursor -= uDashes[index];
    }
  }
  if (uCrosshairVisible && (vertical || horizontal) && dashOn) {
    outColor = mix(outColor, vec4(uCrosshairColor.rgb, 1.0), uCrosshairColor.a);
  }

  if (uMarkerVisible) {
    vec2 markerPosition = (vTexturePosition - uCrosshair) * uViewportSize;
    vec2 p = markerPosition / max(uMarkerSize * 0.5, 0.5);
    float ax = abs(p.x);
    float ay = abs(p.y);
    float distance = 2.0;
    if (uMarkerShape == 1) distance = length(p) - 1.0;
    if (uMarkerShape >= 2 && uMarkerShape <= 5) {
      vec2 q = p;
      if (uMarkerShape == 2) q.y = -q.y;
      if (uMarkerShape == 4) q = vec2(-p.y, p.x);
      if (uMarkerShape == 5) q = vec2(p.y, -p.x);
      distance = max(abs(q.x) * 0.86 + q.y * 0.5, -q.y) - 0.72;
    }
    if (uMarkerShape == 6) distance = max(max(ax, ay), (ax + ay) * 0.72) - 1.0;
    if (uMarkerShape == 7) distance = max(ax, ay) - 1.0;
    if (uMarkerShape == 8) distance = max(length(p) - 1.0, -p.y - 0.82);
    if (uMarkerShape == 9) {
      float angle = atan(p.y, p.x);
      float radius = mix(0.45, 1.0, step(0.5, mod(angle * 5.0 / 3.14159265, 2.0)));
      distance = length(p) - radius;
    }
    if (uMarkerShape == 10) distance = min(max(ax - 0.2, ay - 1.0), max(ax - 1.0, ay - 0.2));
    if (uMarkerShape == 11) distance = min(abs(p.x - p.y), abs(p.x + p.y)) - 0.16;
    if (uMarkerShape == 12) distance = ax + ay - 1.0;
    if (uMarkerShape == 13) distance = max(ax - 0.14, ay - 1.0);
    if (uMarkerShape == 14) distance = max(ax - 1.0, ay - 0.14);
    float edge = max(2.0 / max(uMarkerSize, 1.0), 0.08);
    bool markerOn = uMarkerFilled ? distance <= 0.0 : abs(distance) <= edge;
    if (markerOn) {
      outColor = mix(outColor, vec4(uCrosshairColor.rgb, 1.0), uCrosshairColor.a);
    }
  }
}
`;
}

const PLACEHOLDER_FRAGMENT_SHADER = `#version 300 es
precision highp float;

uniform vec2 uViewportSize;
uniform float uCornerRadius;

in vec2 vTexturePosition;
out vec4 outColor;

void main() {
  vec2 panePosition = vTexturePosition * uViewportSize;
  vec2 cornerDistance = min(panePosition, uViewportSize - panePosition);
  if (
    uCornerRadius > 0.0 &&
    cornerDistance.x < uCornerRadius &&
    cornerDistance.y < uCornerRadius &&
    length(cornerDistance - vec2(uCornerRadius)) > uCornerRadius
  ) discard;
  outColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`;

const XY_FRAGMENT_SHADER = createSliceFragmentShader(
  "vec3(vTexturePosition.x, 1.0 - vTexturePosition.y, uSlice)",
);
const YZ_FRAGMENT_SHADER = createSliceFragmentShader(
  "vec3(uSlice, 1.0 - vTexturePosition.y, vTexturePosition.x)",
);
const XZ_FRAGMENT_SHADER = createSliceFragmentShader(
  "vec3(vTexturePosition.x, uSlice, 1.0 - vTexturePosition.y)",
);

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Unable to allocate a WebGL shader.");

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Unknown shader compilation error.";
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl, fragmentSource) {
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  const program = gl.createProgram();
  if (!program) throw new Error("Unable to allocate a WebGL program.");

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || "Unknown program link error.";
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function createSliceProgram(gl, fragmentSource) {
  const program = createProgram(gl, fragmentSource);
  return {
    program,
    uniforms: {
      volume: gl.getUniformLocation(program, "uVolume"),
      validity: gl.getUniformLocation(program, "uValidity"),
      colormap: gl.getUniformLocation(program, "uColormap"),
      slice: gl.getUniformLocation(program, "uSlice"),
      windowMin: gl.getUniformLocation(program, "uWindowMin"),
      windowMax: gl.getUniformLocation(program, "uWindowMax"),
      invalidColor: gl.getUniformLocation(program, "uInvalidColor"),
      crosshair: gl.getUniformLocation(program, "uCrosshair"),
      crosshairWidth: gl.getUniformLocation(program, "uCrosshairWidth"),
      crosshairColor: gl.getUniformLocation(program, "uCrosshairColor"),
      crosshairVisible: gl.getUniformLocation(program, "uCrosshairVisible"),
      markerVisible: gl.getUniformLocation(program, "uMarkerVisible"),
      markerShape: gl.getUniformLocation(program, "uMarkerShape"),
      markerFilled: gl.getUniformLocation(program, "uMarkerFilled"),
      markerSize: gl.getUniformLocation(program, "uMarkerSize"),
      viewportSize: gl.getUniformLocation(program, "uViewportSize"),
      cornerRadius: gl.getUniformLocation(program, "uCornerRadius"),
      dashOrigin: gl.getUniformLocation(program, "uDashOrigin"),
      dashOffset: gl.getUniformLocation(program, "uDashOffset"),
      dashPeriod: gl.getUniformLocation(program, "uDashPeriod"),
      dashCount: gl.getUniformLocation(program, "uDashCount"),
      dashes: gl.getUniformLocation(program, "uDashes"),
    },
  };
}

function createSliceRenderer(canvas, applyLayout) {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) throw new Error("WebGL2 is required to render volume slices.");

  const xyProgram = createSliceProgram(gl, XY_FRAGMENT_SHADER);
  const yzProgram = createSliceProgram(gl, YZ_FRAGMENT_SHADER);
  const xzProgram = createSliceProgram(gl, XZ_FRAGMENT_SHADER);
  const placeholderProgram = createProgram(gl, PLACEHOLDER_FRAGMENT_SHADER);
  const placeholderUniforms = {
    viewportSize: gl.getUniformLocation(placeholderProgram, "uViewportSize"),
    cornerRadius: gl.getUniformLocation(placeholderProgram, "uCornerRadius"),
  };

  const vertexArray = gl.createVertexArray();
  const vertexBuffer = gl.createBuffer();
  const volumeTexture = gl.createTexture();
  const validityTexture = gl.createTexture();
  const colormapTexture = gl.createTexture();
  if (
    !vertexArray ||
    !vertexBuffer ||
    !volumeTexture ||
    !validityTexture ||
    !colormapTexture
  ) {
    throw new Error("Unable to allocate WebGL rendering resources.");
  }

  gl.bindVertexArray(vertexArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  let volumeShape = null;
  let volumeSamples = null;
  let volumeDtype = null;
  let pendingVolumeShape = null;
  let displayState = {
    position: [0, 0, 0],
    vmin: 0,
    vmax: 1,
    cmap: null,
    invalidColor: [1, 0, 1],
    crosshairColor: [0.1, 0.9, 1, 1],
    crosshairLinewidth: 1,
    crosshairLinestyle: { visible: true, offset: 0, dashes: [] },
    crosshairMarker: null,
    crosshairMarkersize: 6,
    paneCornerRadius: 8,
  };
  let animationFrame = null;
  let layout = null;

  function uploadColormap(colors) {
    if (
      !Array.isArray(colors) ||
      colors.length !== 256 ||
      colors.some(
        (color) =>
          !Array.isArray(color) ||
          color.length !== 3 ||
          color.some((component) => !Number.isFinite(component)),
      )
    ) {
      throw new Error("Colormap must contain 256 finite RGB colors.");
    }

    const pixels = new Uint8Array(
      colors.flatMap((color) =>
        color.map((component) =>
          Math.round(Math.min(1, Math.max(0, component)) * 255),
        ),
      ),
    );
    gl.bindTexture(gl.TEXTURE_2D, colormapTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB8,
      256,
      1,
      0,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      pixels,
    );
  }

  function resizeDrawingBuffer() {
    const scale = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  }

  function drawPlane(sliceProgram, viewport, slice, crosshair, vmin, vmax) {
    const viewportY = canvas.height - viewport.y - viewport.height;
    gl.viewport(viewport.x, viewportY, viewport.width, viewport.height);
    gl.scissor(viewport.x, viewportY, viewport.width, viewport.height);
    gl.useProgram(sliceProgram.program);
    gl.bindVertexArray(vertexArray);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_3D, volumeTexture);
    gl.uniform1i(sliceProgram.uniforms.volume, 0);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, validityTexture);
    gl.uniform1i(sliceProgram.uniforms.validity, 2);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, colormapTexture);
    gl.uniform1i(sliceProgram.uniforms.colormap, 1);
    gl.uniform1f(sliceProgram.uniforms.slice, slice);
    gl.uniform1f(sliceProgram.uniforms.windowMin, vmin);
    gl.uniform1f(sliceProgram.uniforms.windowMax, vmax);
    gl.uniform3fv(sliceProgram.uniforms.invalidColor, displayState.invalidColor);
    gl.uniform2fv(sliceProgram.uniforms.crosshair, crosshair);
    const pixelRatio = canvas.width / Math.max(canvas.clientWidth, 1);
    const linewidth = pointsToDevicePixels(
      displayState.crosshairLinewidth,
      pixelRatio,
    );
    gl.uniform2f(
      sliceProgram.uniforms.crosshairWidth,
      linewidth / (2 * Math.max(viewport.width, 1)),
      linewidth / (2 * Math.max(viewport.height, 1)),
    );
    gl.uniform4fv(
      sliceProgram.uniforms.crosshairColor,
      displayState.crosshairColor,
    );
    const lineStyle = normalizeCrosshairStyle(
      displayState.crosshairLinestyle,
      pixelRatio,
    );
    const dashes = lineStyle.dashes;
    gl.uniform1i(sliceProgram.uniforms.crosshairVisible, lineStyle.visible);
    const marker = selectCrosshairMarker(
      displayState.crosshairMarker,
      displayState.crosshairMarkersize,
      pixelRatio,
    );
    gl.uniform1i(sliceProgram.uniforms.markerVisible, marker.visible);
    gl.uniform1i(sliceProgram.uniforms.markerShape, marker.shape);
    gl.uniform1i(sliceProgram.uniforms.markerFilled, marker.filled);
    gl.uniform1f(sliceProgram.uniforms.markerSize, marker.size);
    gl.uniform2f(
      sliceProgram.uniforms.viewportSize,
      viewport.width,
      viewport.height,
    );
    gl.uniform1f(
      sliceProgram.uniforms.cornerRadius,
      displayState.paneCornerRadius * pixelRatio,
    );
    gl.uniform2f(
      sliceProgram.uniforms.dashOrigin,
      viewport.x,
      canvas.height - viewport.y - viewport.height,
    );
    gl.uniform1f(sliceProgram.uniforms.dashOffset, lineStyle.offset);
    gl.uniform1f(
      sliceProgram.uniforms.dashPeriod,
      dashes.reduce((total, dash) => total + dash, 0),
    );
    gl.uniform1i(sliceProgram.uniforms.dashCount, dashes.length);
    if (dashes.length > 0) {
      gl.uniform1fv(sliceProgram.uniforms.dashes, dashes);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw() {
    animationFrame = null;
    resizeDrawingBuffer();

    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const shape = volumeShape ?? pendingVolumeShape;
    if (!shape) return;

    const scale = canvas.width / Math.max(canvas.clientWidth, 1);
    const gap = Math.round(8 * scale);
    const captionHeight = Math.round(40 * scale);
    layout = createOrthoLayout(canvas.width, shape, gap, captionHeight);
    const cssScale = canvas.clientWidth / Math.max(canvas.width, 1);
    const cssHeight = layout.height * cssScale;
    if (Math.abs(canvas.clientHeight - cssHeight) > 0.5) {
      applyLayout(layout, cssScale);
      requestDraw();
      return;
    }
    applyLayout(layout, cssScale);
    if (!volumeShape) {
      const pixelRatio = canvas.width / Math.max(canvas.clientWidth, 1);
      gl.enable(gl.SCISSOR_TEST);
      gl.useProgram(placeholderProgram);
      gl.bindVertexArray(vertexArray);
      for (const plane of Object.values(layout.planes)) {
        const { viewport } = plane;
        gl.viewport(
          viewport.x,
          canvas.height - viewport.y - viewport.height,
          viewport.width,
          viewport.height,
        );
        gl.scissor(
          viewport.x,
          canvas.height - viewport.y - viewport.height,
          viewport.width,
          viewport.height,
        );
        gl.uniform2f(
          placeholderUniforms.viewportSize,
          viewport.width,
          viewport.height,
        );
        gl.uniform1f(
          placeholderUniforms.cornerRadius,
          displayState.paneCornerRadius * pixelRatio,
        );
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(null);
      return;
    }

    const [depth, height, width] = volumeShape;
    const xyViewport = layout.planes.xy.viewport;
    const yzViewport = layout.planes.yz.viewport;
    const xzViewport = layout.planes.xz.viewport;
    const [x, y, z] = displayState.position.map(Number);
    const renderVmin = isIntegerVolumeDtype(volumeDtype) ? 0 : displayState.vmin;
    const renderVmax = isIntegerVolumeDtype(volumeDtype) ? 1 : displayState.vmax;
    const xTexture = (x + 0.5) / width;
    const yTexture = (y + 0.5) / height;
    const zTexture = (z + 0.5) / depth;

    gl.enable(gl.SCISSOR_TEST);
    drawPlane(
      xyProgram,
      xyViewport,
      zTexture,
      [xTexture, 1 - yTexture],
      renderVmin,
      renderVmax,
    );
    drawPlane(
      yzProgram,
      yzViewport,
      xTexture,
      [zTexture, 1 - yTexture],
      renderVmin,
      renderVmax,
    );
    drawPlane(
      xzProgram,
      xzViewport,
      yTexture,
      [xTexture, 1 - zTexture],
      renderVmin,
      renderVmax,
    );
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
  }

  function requestDraw() {
    if (animationFrame === null) {
      animationFrame = window.requestAnimationFrame(draw);
    }
  }

  function uploadVolume(buffer, metadata) {
    const decodedSamples = decodeVolumeSamples(buffer, metadata);
    const [depth, height, width] = metadata.shape;
    const maxSize = gl.getParameter(gl.MAX_3D_TEXTURE_SIZE);
    if (Math.max(depth, height, width) > maxSize) {
      throw new Error(`Volume dimensions exceed the GPU limit of ${maxSize}.`);
    }

    volumeSamples = decodedSamples;
    const integerVolume = isIntegerVolumeDtype(metadata.dtype);
    const volumeData = integerVolume
      ? prepareIntegerTextureData(decodedSamples, displayState.vmin, displayState.vmax)
      : new Float32Array(decodedSamples);
    const validityData = prepareVolumeTextureData(volumeData);

    gl.bindTexture(gl.TEXTURE_3D, volumeTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.R32F,
      width,
      height,
      depth,
      0,
      gl.RED,
      gl.FLOAT,
      volumeData,
    );

    gl.bindTexture(gl.TEXTURE_3D, validityTexture);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.R8,
      width,
      height,
      depth,
      0,
      gl.RED,
      gl.UNSIGNED_BYTE,
      validityData,
    );

    const error = gl.getError();
    if (error !== gl.NO_ERROR) {
      throw new Error(`WebGL volume upload failed with error 0x${error.toString(16)}.`);
    }

    volumeShape = [...metadata.shape];
    volumeDtype = metadata.dtype;
    pendingVolumeShape = null;
    requestDraw();
  }

  const resizeObserver = new ResizeObserver(requestDraw);
  resizeObserver.observe(canvas);

  return {
    getLayout() {
      return layout;
    },
    getSelectedValue(position) {
      return selectedValueAt(volumeSamples, volumeShape, position);
    },
    hasIntegerVolume() {
      return isIntegerVolumeDtype(volumeDtype);
    },
    uploadVolume,
    updateDisplay(nextState) {
      if (nextState.cmap !== displayState.cmap) {
        uploadColormap(nextState.cmap);
      }
      const windowChanged = nextState.vmin !== displayState.vmin || nextState.vmax !== displayState.vmax;
      displayState = nextState;
      if (windowChanged && isIntegerVolumeDtype(volumeDtype) && volumeShape) {
        const [depth, height, width] = volumeShape;
        const volumeData = prepareIntegerTextureData(
          volumeSamples,
          displayState.vmin,
          displayState.vmax,
        );
        gl.bindTexture(gl.TEXTURE_3D, volumeTexture);
        gl.texImage3D(
          gl.TEXTURE_3D,
          0,
          gl.R32F,
          width,
          height,
          depth,
          0,
          gl.RED,
          gl.FLOAT,
          volumeData,
        );
      }
      requestDraw();
    },
    prepareVolume(shape) {
      pendingVolumeShape = [...shape];
      volumeShape = null;
      requestDraw();
    },
    clearVolume() {
      pendingVolumeShape = null;
      volumeShape = null;
      layout = null;
      requestDraw();
    },
    dispose() {
      resizeObserver.disconnect();
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      gl.deleteTexture(volumeTexture);
      gl.deleteTexture(validityTexture);
      gl.deleteTexture(colormapTexture);
      gl.deleteBuffer(vertexBuffer);
      gl.deleteVertexArray(vertexArray);
      gl.deleteProgram(xyProgram.program);
      gl.deleteProgram(yzProgram.program);
      gl.deleteProgram(xzProgram.program);
      gl.deleteProgram(placeholderProgram);
    },
  };
}

export function resolveSelectedValue(sampledValue, backendValue, decodingFailed) {
  if (decodingFailed) return "invalid";
  return sampledValue ?? backendValue;
}

export function formatSelectedValue(value, exactInteger = false) {
  if (typeof value !== "number") return "invalid";
  if (Number.isNaN(value)) return "NaN";
  if (value === Number.POSITIVE_INFINITY) return "+Infinity";
  if (value === Number.NEGATIVE_INFINITY) return "-Infinity";
  if (value === 0) return "0";
  if (exactInteger && Number.isInteger(value)) return value.toString(10);

  const magnitude = Math.abs(value);
  const scientific = magnitude < 1e-3 || magnitude >= 1e4;
  const formatted = scientific
    ? value.toExponential(5)
    : value.toPrecision(6);
  const [coefficient, exponent] = formatted.split("e");
  const compact = coefficient.replace(/(\.\d*?[1-9])0+$|\.0+$/, "$1");
  return exponent === undefined
    ? compact
    : `${compact}e${Number(exponent) >= 0 ? "+" : ""}${Number(exponent)}`;
}

export function formatPaneCaption(planeName, position, selectedValue, exactInteger = false) {
  const sliceAxes = { XY: "z", YZ: "x", XZ: "y" };
  const sliceAxis = sliceAxes[planeName];
  return {
    plane: planeName,
    coordinates: ["x", "y", "z"].map((axis, index) => ({
      axis,
      value: position[index],
      emphasized: axis === sliceAxis,
    })),
    selectedValue: formatSelectedValue(selectedValue, exactInteger),
  };
}

export function createTransferStatusElement() {
  const element = document.createElement("div");
  element.className = "volviewer-ortho__transfer-status";
  element.setAttribute("role", "status");
  element.setAttribute("aria-live", "polite");
  const message = document.createElement("span");
  const progress = document.createElement("progress");
  progress.setAttribute("aria-label", "Volume loading progress");
  let hasError = false;

  function showMessage(text) {
    element.replaceChildren(message);
    message.textContent = text;
  }

  return {
    element,
    showNoVolume() {
      hasError = false;
      showMessage("No volume selected");
    },
    showLoading(receivedBytes, totalBytes) {
      hasError = false;
      if (!element.contains(progress)) element.replaceChildren(message, progress);
      message.textContent = "Loading volume";
      if (
        Number.isFinite(receivedBytes) &&
        Number.isFinite(totalBytes) &&
        totalBytes > 0
      ) {
        progress.max = totalBytes;
        progress.value = Math.min(Math.max(receivedBytes, 0), totalBytes);
      } else {
        progress.removeAttribute("value");
      }
    },
    showReady() {
      if (!hasError) element.replaceChildren();
    },
    showError(text) {
      hasError = true;
      showMessage(text);
    },
  };
}

function pane(labelText) {
  const paneElement = document.createElement("div");
  paneElement.className = "volviewer-ortho__pane";

  const caption = document.createElement("div");
  caption.className = "volviewer-ortho__pane-caption";
  const geometryRow = document.createElement("div");
  geometryRow.className = "volviewer-ortho__pane-caption-row";
  const label = document.createElement("span");
  label.className = "volviewer-ortho__pane-name";
  label.textContent = labelText;
  const coordinates = document.createElement("span");
  coordinates.className = "volviewer-ortho__pane-caption-row";
  const valueRow = document.createElement("div");
  valueRow.className = "volviewer-ortho__pane-caption-row";
  const value = document.createElement("span");
  value.className = "volviewer-ortho__pane-value";
  valueRow.append("Value: ", value);
  geometryRow.append(label, coordinates);
  caption.append(geometryRow, valueRow);
  paneElement.appendChild(caption);

  return { pane: paneElement, coordinates, value };
}

function asByteView(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new TypeError("Volume chunk is not binary data.");
}

export class VolumeTransferReceiver {
  constructor(frontendId) {
    this.frontendId = frontendId;
    this.current = null;
  }

  begin(metadata) {
    if (metadata.frontend_id !== this.frontendId) return null;
    this.current = null;
    if (
      typeof metadata.transfer_id !== "string" ||
      !metadata.transfer_id ||
      !isSupportedVolumeDtype(metadata.dtype) ||
      !Number.isInteger(metadata.total_bytes) ||
      metadata.total_bytes <= 0 ||
      !Number.isInteger(metadata.chunk_size) ||
      metadata.chunk_size <= 0 ||
      !Number.isInteger(metadata.total_chunks) ||
      metadata.total_chunks <= 0
    ) {
      throw new Error("Invalid volume metadata.");
    }

    this.current = {
      metadata,
      buffer: new ArrayBuffer(metadata.total_bytes),
      receivedChunks: new Set(),
      receivedBytes: 0,
    };
    return this.#response("metadata-ack", metadata);
  }

  acceptChunk(message, data) {
    if (!this.#matches(message)) return null;

    const chunkId = message.chunk_id;
    const chunkView = asByteView(data);
    const { buffer, metadata } = this.current;
    const offset = chunkId * metadata.chunk_size;
    if (
      !Number.isInteger(chunkId) ||
      chunkId < 0 ||
      chunkId >= metadata.total_chunks ||
      offset + chunkView.byteLength > buffer.byteLength
    ) {
      throw new Error(`Invalid volume chunk ${chunkId}.`);
    }

    new Uint8Array(buffer).set(chunkView, offset);
    if (!this.current.receivedChunks.has(chunkId)) {
      this.current.receivedChunks.add(chunkId);
      this.current.receivedBytes += chunkView.byteLength;
    }
    return { ...this.#response("ack", metadata), chunk_id: chunkId };
  }

  complete(message) {
    if (!this.#matches(message)) return null;
    const completed = this.current;
    this.current = null;
    return completed;
  }

  progress() {
    if (!this.current) return null;
    return {
      receivedBytes: this.current.receivedBytes,
      totalBytes: this.current.metadata.total_bytes,
    };
  }

  #matches(message) {
    return (
      this.current !== null &&
      message.frontend_id === this.frontendId &&
      message.transfer_id === this.current.metadata.transfer_id
    );
  }

  #response(type, metadata) {
    return {
      type,
      frontend_id: this.frontendId,
      transfer_id: metadata.transfer_id,
    };
  }
}

export default {
  render({ model, el }) {
    const root = document.createElement("div");
    root.className = "volviewer-ortho";

    const grid = document.createElement("div");
    grid.className = "volviewer-ortho__grid";

    const canvas = document.createElement("canvas");
    canvas.className = "volviewer-ortho__canvas";
    canvas.setAttribute("aria-label", "Orthogonal volume slices");
    grid.appendChild(canvas);

    const xy = pane("XY");
    const yz = pane("YZ");
    const xz = pane("XZ");
    grid.appendChild(xy.pane);
    grid.appendChild(yz.pane);
    grid.appendChild(xz.pane);
    const transferStatus = createTransferStatusElement();
    grid.appendChild(transferStatus.element);

    root.appendChild(grid);
    el.appendChild(root);

    const frontendId =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    model.set("volume_ready", false);
    model.set(
      "transport_request",
      JSON.stringify({ type: "volume-request", frontend_id: frontendId }),
    );
    model.save_changes();
    transferStatus.showLoading();

    function setRegion(element, region, scale) {
      element.style.left = `${region.x * scale}px`;
      element.style.top = `${region.y * scale}px`;
      element.style.width = `${region.width * scale}px`;
      element.style.height = `${region.height * scale}px`;
    }

    function applyLayout(layout, scale) {
      grid.style.height = `${layout.height * scale}px`;
      setRegion(xy.pane, layout.planes.xy.pane, scale);
      setRegion(yz.pane, layout.planes.yz.pane, scale);
      setRegion(xz.pane, layout.planes.xz.pane, scale);
      setRegion(transferStatus.element, layout.status, scale);
    }

    let renderer;
    try {
      renderer = createSliceRenderer(canvas, applyLayout);
    } catch (error) {
      transferStatus.showError(`Renderer error: ${error.message}`);
      model.set(
        "transport_ack",
        JSON.stringify({
          type: "error",
          frontend_id: frontendId,
          transfer_id: "",
          detail: `renderer: ${error.message}`,
        }),
      );
      model.save_changes();
      return;
    }

    const transferReceiver = new VolumeTransferReceiver(frontendId);
    let dragPlane = null;
    let dragPointerId = null;
    let positionSaveFrame = null;
    let wheelPlane = null;
    let wheelRemainder = 0;
    let volumeDecodingFailed = false;

    function readPosition() {
      const position = model.get("position");
      if (Array.isArray(position)) return position;
      if (position && typeof position[Symbol.iterator] === "function") {
        return Array.from(position);
      }
      return null;
    }

    function eventCanvasPoint(event) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * canvas.width,
        y: ((event.clientY - rect.top) / rect.height) * canvas.height,
      };
    }

    function flushPositionSave() {
      if (positionSaveFrame !== null) {
        window.cancelAnimationFrame(positionSaveFrame);
        positionSaveFrame = null;
      }
      model.save_changes();
    }

    function setPosition(position, deferSave = false) {
      model.set("position", position);
      if (!deferSave) {
        flushPositionSave();
      } else if (positionSaveFrame === null) {
        positionSaveFrame = window.requestAnimationFrame(() => {
          positionSaveFrame = null;
          model.save_changes();
        });
      }
    }

    function updatePositionFromPointer(event, plane, deferSave) {
      const layout = renderer.getLayout();
      const position = readPosition();
      if (!layout || !position) return;

      const point = eventCanvasPoint(event);
      const nextPosition = mapClickToPosition(layout, plane, point, position);
      if (nextPosition) setPosition(nextPosition, deferSave);
    }

    function handlePointerDown(event) {
      if (event.button !== 0 || !event.isPrimary) return;

      const layout = renderer.getLayout();
      if (!layout) return;

      const plane = findPlaneAtPoint(
        layout,
        eventCanvasPoint(event),
        "viewport",
      );
      if (!plane) return;

      dragPlane = plane;
      dragPointerId = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      updatePositionFromPointer(event, plane, true);
    }

    function handlePointerMove(event) {
      if (event.pointerId !== dragPointerId || !dragPlane) return;
      updatePositionFromPointer(event, dragPlane, true);
    }

    function finishPointerDrag(event) {
      if (event.pointerId !== dragPointerId) return;
      if (canvas.hasPointerCapture(event.pointerId)) {
        canvas.releasePointerCapture(event.pointerId);
      }
      dragPlane = null;
      dragPointerId = null;
      flushPositionSave();
    }

    function handleWheel(event) {
      const layout = renderer.getLayout();
      const position = readPosition();
      if (!layout || !position) return;

      const plane = findPlaneAtPoint(layout, eventCanvasPoint(event), "pane");
      if (!plane) return;

      event.preventDefault();
      if (plane !== wheelPlane) wheelRemainder = 0;

      const delta =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? event.deltaY * 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? event.deltaY * canvas.clientHeight
            : event.deltaY;
      const result = applyWheelDelta(
        position,
        plane,
        layout.shape,
        wheelRemainder,
        delta,
      );
      wheelPlane = plane;
      wheelRemainder = result.remainder;
      if (result.changed) {
        setPosition(result.position);
        wheelPlane = plane;
        wheelRemainder = result.remainder;
      }
    }

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", finishPointerDrag);
    canvas.addEventListener("pointercancel", finishPointerDrag);
    canvas.addEventListener("wheel", handleWheel, { passive: false });

    function reportTransportError(message, envelope) {
      volumeDecodingFailed = true;
      syncDisplayFromModel();
      model.set("volume_ready", false);
      model.set(
        "transport_ack",
        JSON.stringify({
          type: "error",
          frontend_id: frontendId,
          transfer_id: envelope?.transfer_id ?? "",
          detail: message,
        }),
      );
      model.save_changes();
      transferStatus.showError(message);
    }

    function handleTransportMessage(message) {
      if (message.type === "metadata") {
        if (message.frontend_id !== frontendId) return;
        volumeDecodingFailed = false;
        renderer.prepareVolume(message.shape);
        transferStatus.showLoading(0, message.total_bytes);
        let acknowledgement;
        try {
          acknowledgement = transferReceiver.begin(message);
        } catch (error) {
          reportTransportError(`volume allocation failed: ${error.message}`, message);
          return;
        }
        if (!acknowledgement) return;

        model.set("volume_ready", false);
        model.set("transport_ack", JSON.stringify(acknowledgement));
        model.save_changes();
        return;
      }

      if (message.type === "transfer-complete") {
        const completed = transferReceiver.complete(message);
        if (!completed) return;
        try {
          renderer.uploadVolume(completed.buffer, {
            shape: completed.metadata.shape,
            dtype: completed.metadata.dtype,
          });
          model.set("volume_ready", true);
          model.save_changes();
          transferStatus.showReady();
        } catch (error) {
          reportTransportError(error.message, message);
        }
      }
    }

    function handleCustomMessage(message, buffers) {
      if (!buffers || buffers.length === 0) {
        handleTransportMessage(message);
        return;
      }
      let acknowledgement;
      try {
        acknowledgement = transferReceiver.acceptChunk(message, buffers[0]);
      } catch (error) {
        reportTransportError(error.message, message);
        return;
      }
      if (!acknowledgement) return;

      const progress = transferReceiver.progress();
      if (progress) {
        transferStatus.showLoading(progress.receivedBytes, progress.totalBytes);
      }
      model.set("transport_ack", JSON.stringify(acknowledgement));
      model.save_changes();
    }

    function syncDisplayFromModel() {
      const xyz = readPosition();

      if (xyz && xyz.length === 3) {
        wheelPlane = null;
        wheelRemainder = 0;
        const sampledValue = renderer.getSelectedValue(xyz);
        const selectedValue = resolveSelectedValue(
          sampledValue,
          model.get("selected_value"),
          volumeDecodingFailed,
        );
        for (const [name, paneView] of [["XY", xy], ["YZ", yz], ["XZ", xz]]) {
          const formatted = formatPaneCaption(
            name,
            xyz,
            selectedValue,
            renderer.hasIntegerVolume(),
          );
          paneView.coordinates.replaceChildren(
            ...formatted.coordinates.map(({ axis, value, emphasized }) => {
              const coordinate = document.createElement("span");
              coordinate.className = "volviewer-ortho__pane-coordinate";
              if (emphasized) coordinate.classList.add("volviewer-ortho__pane-slice-axis");
              coordinate.textContent = `${axis}=${value}`;
              return coordinate;
            }),
          );
          paneView.value.textContent = formatted.selectedValue;
        }
        root.style.setProperty(
          "--volviewer-pane-radius",
          `${Number(model.get("pane_corner_radius"))}px`,
        );
        renderer.updateDisplay({
          position: xyz,
          vmin: Number(model.get("vmin")),
          vmax: Number(model.get("vmax")),
          cmap: model.get("cmap"),
          invalidColor: model.get("invalid_color"),
          crosshairColor: model.get("crosshair_color"),
          crosshairLinewidth: Number(model.get("crosshair_linewidth")),
          crosshairLinestyle: model.get("crosshair_linestyle"),
          crosshairMarker: model.get("crosshair_marker"),
          crosshairMarkersize: Number(model.get("crosshair_markersize")),
          paneCornerRadius: Number(model.get("pane_corner_radius")),
        });
      }
    }

    function syncStatusFromModel() {
      if (model.get("volume_ready")) {
        transferStatus.showReady();
        return;
      }
      const progress = model.get("transport_progress");
      if (progress === "No volume") {
        transferStatus.showNoVolume();
      } else if (/error/i.test(progress ?? "")) {
        transferStatus.showError(progress);
      }
    }

    function syncMetadataFromModel() {
      const metadataString = model.get("transport_metadata");
      if (!metadataString) return;

      try {
        const metadata = JSON.parse(metadataString);
        if (metadata.type === "metadata") handleTransportMessage(metadata);
      } catch (error) {
        reportTransportError(`metadata parse failed: ${error.message}`);
      }
    }

    model.on("msg:custom", handleCustomMessage);
    model.on("change:position", syncDisplayFromModel);
    model.on("change:selected_value", syncDisplayFromModel);
    model.on("change:vmin", syncDisplayFromModel);
    model.on("change:vmax", syncDisplayFromModel);
    model.on("change:cmap", syncDisplayFromModel);
    model.on("change:invalid_color", syncDisplayFromModel);
    model.on("change:crosshair_color", syncDisplayFromModel);
    model.on("change:crosshair_linewidth", syncDisplayFromModel);
    model.on("change:crosshair_linestyle", syncDisplayFromModel);
    model.on("change:crosshair_marker", syncDisplayFromModel);
    model.on("change:crosshair_markersize", syncDisplayFromModel);
    model.on("change:pane_corner_radius", syncDisplayFromModel);
    model.on("change:transport_progress", syncStatusFromModel);
    model.on("change:volume_ready", syncStatusFromModel);
    model.on("change:transport_metadata", syncMetadataFromModel);
    syncDisplayFromModel();
    syncStatusFromModel();
    syncMetadataFromModel();

    return () => {
      model.off("msg:custom", handleCustomMessage);
      model.off("change:position", syncDisplayFromModel);
      model.off("change:selected_value", syncDisplayFromModel);
      model.off("change:vmin", syncDisplayFromModel);
      model.off("change:vmax", syncDisplayFromModel);
      model.off("change:cmap", syncDisplayFromModel);
      model.off("change:invalid_color", syncDisplayFromModel);
      model.off("change:crosshair_color", syncDisplayFromModel);
      model.off("change:crosshair_linewidth", syncDisplayFromModel);
      model.off("change:crosshair_linestyle", syncDisplayFromModel);
      model.off("change:crosshair_marker", syncDisplayFromModel);
      model.off("change:crosshair_markersize", syncDisplayFromModel);
      model.off("change:transport_progress", syncStatusFromModel);
      model.off("change:volume_ready", syncStatusFromModel);
      model.off("change:transport_metadata", syncMetadataFromModel);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerup", finishPointerDrag);
      canvas.removeEventListener("pointercancel", finishPointerDrag);
      canvas.removeEventListener("wheel", handleWheel);
      if (positionSaveFrame !== null) {
        window.cancelAnimationFrame(positionSaveFrame);
      }
      renderer.dispose();
    };
  },
};
