"""Ortho view widget."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, cast

import anywidget
import matplotlib
import numpy as np
import traitlets
from matplotlib.colors import Colormap, LinearSegmentedColormap, to_rgb, to_rgba
from matplotlib.lines import Line2D
from matplotlib.markers import MarkerStyle

_BUILTIN_MARKER_TOKENS = frozenset(
    marker for marker in MarkerStyle.markers if isinstance(marker, str)
)
_HIDDEN_MARKER_TOKENS = frozenset({"None", "none", " ", ""})

from ._transport import VolumeTransport, create_volume_transport

_SUPPORTED_VOLUME_DTYPES = frozenset(
    np.dtype(dtype)
    for dtype in (
        np.uint8,
        np.uint16,
        np.uint32,
        np.int8,
        np.int16,
        np.int32,
        np.float32,
        np.float64,
    )
)


def _as_colormap(value: Any) -> Colormap:
    if isinstance(value, str):
        try:
            return matplotlib.colormaps[value]
        except KeyError as error:
            raise ValueError(f'Unknown Matplotlib colormap "{value}".') from error
    if isinstance(value, Colormap):
        return value

    colors = np.asarray(value, dtype=float)
    if colors.ndim != 2 or colors.shape[0] < 2 or colors.shape[1] != 3:
        raise ValueError("Custom colormaps must contain at least two RGB colors.")
    if not np.all(np.isfinite(colors)) or np.any((colors < 0.0) | (colors > 1.0)):
        raise ValueError("Custom colormap RGB values must be finite and between 0 and 1.")
    return LinearSegmentedColormap.from_list("custom", colors)


def _serialize_cmap(value: Any, widget: OrthoView) -> list[list[float]]:
    del widget
    colormap = _as_colormap(value)
    return colormap(np.linspace(0.0, 1.0, 256))[:, :3].tolist()


def _serialize_color(value: Any, widget: OrthoView) -> list[float]:
    del widget
    return list(to_rgb(value))


def _serialize_rgba(value: Any, widget: OrthoView) -> list[float]:
    del widget
    return list(to_rgba(value))


def _line_style(value: Any) -> tuple[bool, float, tuple[float, ...]]:
    try:
        line = Line2D([], [], linestyle=value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"Invalid crosshair_linestyle: {error}") from error
    visible = line.get_linestyle() != "None"
    line_with_pattern: Any = line
    offset, dashes = line_with_pattern._unscaled_dash_pattern
    return visible, float(offset), tuple(float(dash) for dash in dashes or ())


def _serialize_line_style(value: Any, widget: OrthoView) -> dict[str, Any]:
    del widget
    visible, offset, dashes = _line_style(value)
    return {"visible": visible, "offset": offset, "dashes": list(dashes)}


def _marker_token(value: Any) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or value not in _BUILTIN_MARKER_TOKENS:
        raise ValueError("crosshair_marker must be a built-in Matplotlib marker string or None.")
    try:
        MarkerStyle(value)
    except (TypeError, ValueError) as error:
        raise ValueError(f"Invalid crosshair_marker: {error}") from error
    return None if value in _HIDDEN_MARKER_TOKENS else value


def _serialize_marker(value: Any, widget: OrthoView) -> str | None:
    del widget
    return _marker_token(value)


class OrthoView(anywidget.AnyWidget):
    """Show linked orthogonal slices of a three-dimensional volume.

    Parameters
    ----------
    volume
        Required three-dimensional NumPy array with shape ``(z, y, x)`` and
        dtype ``float32``, ``float64``, ``uint8``, ``uint16``, ``uint32``,
        ``int8``, ``int16``, or ``int32``. Nonfinite values use ``invalid_color``.
    position
        The selected voxel as an ``(x, y, z)`` tuple of integers. By default,
        each coordinate is centered in its volume dimension using floor division.
    vmin
        The scalar value that maps to the low end of the colormap. The default
        is ``0.0``.
    vmax
        The scalar value that maps to the high end of the colormap. The default
        is ``1.0``.
    cmap
        A Matplotlib colormap name, a Matplotlib ``Colormap``, or an array of
        RGB values with shape ``(N, 3)``. RGB values must be in ``[0, 1]``.
        The default is ``"gray"``.
    invalid_color
        A Matplotlib-compatible color for NaN and infinite samples. The default
        is ``"magenta"``.
    crosshair_color
        A Matplotlib-compatible crosshair color, including optional alpha. The
        default is ``(0.1, 0.9, 1.0, 1.0)``.
    crosshair_linewidth
        Crosshair width in points. The default is ``1.0``. Browser rendering
        converts points using 96 CSS pixels per inch and the device-pixel ratio.
    crosshair_linestyle
        A Matplotlib built-in line style or ``(offset, dash_sequence)`` tuple,
        with dash values in points. The default is ``"solid"``; ``"none"``
        hides the crosshair lines.
    crosshair_marker
        A built-in Matplotlib marker string. The default is ``None``, which
        hides the marker independently of the crosshair lines. Arbitrary
        Matplotlib ``Path`` markers are not supported.
    crosshair_markersize
        Marker size in points. The default is ``6.0``. Browser rendering
        converts points using 96 CSS pixels per inch and the device-pixel ratio.
    pane_corner_radius
        Radius of the three image-pane corners in CSS pixels. The default is
        ``8.0``; use ``0.0`` for square corners. Plane names and full voxel
        coordinates always appear in captions below the images.
    selected_value
        Read-only scalar sample at ``volume[z, y, x]`` for the selected voxel.

    Examples
    --------
    >>> import numpy as np
    >>> from volviewer import OrthoView
    >>> volume = np.zeros((32, 64, 96), dtype=np.float32)
    >>> view = OrthoView(
    ...     volume=volume,
    ...     position=(48, 32, 16),
    ...     vmin=0.0,
    ...     vmax=1.0,
    ...     cmap="viridis",
    ...     invalid_color="#ff00ff",
    ...     crosshair_color=(1.0, 0.8, 0.0, 0.7),
    ...     crosshair_linewidth=1.5,
    ...     crosshair_linestyle="dashed",
    ...     pane_corner_radius=8.0,
    ... )
    """

    _esm = Path(__file__).with_name("ortho_view.js")
    _css = Path(__file__).with_name("ortho_view.css")

    position = traitlets.Tuple(
        traitlets.Int(), traitlets.Int(), traitlets.Int(), default_value=(0, 0, 0)
    ).tag(sync=True)

    vmin = traitlets.Float(default_value=0.0).tag(sync=True)
    vmax = traitlets.Float(default_value=1.0).tag(sync=True)
    cmap = traitlets.Any(default_value="gray").tag(sync=True, to_json=_serialize_cmap)
    invalid_color = traitlets.Any(default_value="magenta").tag(sync=True, to_json=_serialize_color)
    crosshair_color = traitlets.Any(default_value=(0.1, 0.9, 1.0, 1.0)).tag(
        sync=True, to_json=_serialize_rgba
    )
    crosshair_linewidth = traitlets.Float(default_value=1.0).tag(sync=True)
    crosshair_linestyle = traitlets.Any(default_value="solid").tag(
        sync=True, to_json=_serialize_line_style
    )
    crosshair_marker = traitlets.Any(default_value=None, allow_none=True).tag(
        sync=True, to_json=_serialize_marker
    )
    crosshair_markersize = traitlets.Float(default_value=6.0).tag(sync=True)
    pane_corner_radius = traitlets.Float(default_value=8.0).tag(sync=True)
    selected_value = traitlets.Any(
        default_value=None, allow_none=True, read_only=True
    ).tag(sync=True)

    volume = traitlets.Instance(np.ndarray, allow_none=False)

    # Transport metadata for handshake
    transport_request = traitlets.Unicode(default_value="").tag(sync=True)
    transport_metadata = traitlets.Unicode(default_value="").tag(sync=True)
    transport_ack = traitlets.Unicode(default_value="").tag(sync=True)
    transport_progress = traitlets.Unicode(default_value="Idle").tag(sync=True)
    volume_ready = traitlets.Bool(default_value=False).tag(sync=True)

    def __init__(self, **kwargs):
        if "volume" not in kwargs or kwargs["volume"] is None:
            raise TypeError("volume is required")
        volume = kwargs["volume"]
        if not isinstance(volume, np.ndarray):
            raise traitlets.TraitError("volume must be a NumPy array")
        if volume.ndim != 3 or any(size == 0 for size in volume.shape):
            raise traitlets.TraitError("volume must have three non-empty dimensions")
        if "position" not in kwargs:
            kwargs["position"] = tuple(size // 2 for size in volume.shape[::-1])
        self._transport: VolumeTransport | None = None
        self._active_frontend_id: str | None = None
        super().__init__(**kwargs)
        self._update_selected_value()

    def _set_selected_value(self, value: Any) -> None:
        old_value = self.selected_value
        self._trait_values["selected_value"] = value
        self._notify_trait("selected_value", old_value, value)

    def set_state(self, sync_data: dict[str, Any]) -> None:
        """Apply frontend state without accepting the derived selected value."""
        super().set_state(
            {key: value for key, value in sync_data.items() if key != "selected_value"}
        )

    def _update_selected_value(self) -> None:
        volume = cast(np.ndarray | None, self.volume)
        if volume is None:
            self._set_selected_value(None)
            return
        x, y, z = self.position
        sample = volume[z, y, x]
        value = int(sample) if np.issubdtype(volume.dtype, np.integer) else float(sample)
        self._set_selected_value(value)

    @traitlets.validate("volume")
    def _validate_volume(self, proposal):
        volume = proposal["value"]
        if volume.ndim != 3 or any(size == 0 for size in volume.shape):
            raise traitlets.TraitError("volume must have three non-empty dimensions")
        if volume.dtype.newbyteorder("=") not in _SUPPORTED_VOLUME_DTYPES:
            supported = ", ".join(sorted(dtype.name for dtype in _SUPPORTED_VOLUME_DTYPES))
            raise traitlets.TraitError(
                f"unsupported volume dtype {volume.dtype}; expected one of: {supported}"
            )
        return volume

    @traitlets.validate("position")
    def _validate_position(self, proposal):
        position = proposal["value"]
        volume = cast(np.ndarray | None, self.volume)
        if volume is not None:
            limits = volume.shape[::-1]
            if any(coordinate < 0 or coordinate >= limit for coordinate, limit in zip(position, limits)):
                raise traitlets.TraitError(
                    f"position {position} is outside volume bounds {tuple(limits)}."
                )
        return position

    @traitlets.observe("position")
    def _on_position_change(self, change):
        del change
        self._update_selected_value()

    @traitlets.validate("cmap")
    def _validate_cmap(self, proposal):
        value = proposal["value"]
        try:
            _as_colormap(value)
        except (TypeError, ValueError) as error:
            raise traitlets.TraitError(str(error)) from error
        return value

    @traitlets.validate("invalid_color")
    def _validate_invalid_color(self, proposal):
        value = proposal["value"]
        try:
            to_rgb(value)
        except (TypeError, ValueError) as error:
            raise traitlets.TraitError(f"Invalid Matplotlib color: {error}") from error
        return value

    @traitlets.validate("crosshair_color")
    def _validate_crosshair_color(self, proposal):
        value = proposal["value"]
        try:
            to_rgba(value)
        except (TypeError, ValueError) as error:
            raise traitlets.TraitError(f"Invalid crosshair_color: {error}") from error
        return value

    @traitlets.validate("crosshair_linewidth")
    def _validate_crosshair_linewidth(self, proposal):
        value = proposal["value"]
        if not np.isfinite(value) or value < 0:
            raise traitlets.TraitError("crosshair_linewidth must be finite and nonnegative.")
        return value

    @traitlets.validate("crosshair_linestyle")
    def _validate_crosshair_linestyle(self, proposal):
        value = proposal["value"]
        try:
            _line_style(value)
        except ValueError as error:
            raise traitlets.TraitError(str(error)) from error
        return value

    @traitlets.validate("crosshair_marker")
    def _validate_crosshair_marker(self, proposal):
        value = proposal["value"]
        try:
            _marker_token(value)
        except ValueError as error:
            raise traitlets.TraitError(str(error)) from error
        return value

    @traitlets.validate("crosshair_markersize")
    def _validate_crosshair_markersize(self, proposal):
        value = proposal["value"]
        if not np.isfinite(value) or value < 0:
            raise traitlets.TraitError("crosshair_markersize must be finite and nonnegative.")
        return value

    @traitlets.validate("pane_corner_radius")
    def _validate_pane_corner_radius(self, proposal):
        value = proposal["value"]
        if not np.isfinite(value) or value < 0:
            raise traitlets.TraitError("pane_corner_radius must be finite and nonnegative.")
        return value

    @traitlets.observe("transport_ack")
    def _on_transport_ack(self, change):
        """Handle ACKs coming from the frontend via traitlets."""
        ack_val = change["new"]
        if not ack_val or not self._transport:
            return

        self._transport.handle_ack_traitlet(ack_val)

    @traitlets.observe("transport_request")
    def _on_transport_request(self, change):
        """Replay the current volume when a frontend renderer mounts."""
        request_value = change["new"]
        if not request_value:
            return
        try:
            request = json.loads(request_value)
        except json.JSONDecodeError as error:
            self.volume_ready = False
            self.transport_progress = f"Transport protocol error: {error.msg}"
            return
        if (
            not isinstance(request, dict)
            or request.get("type") != "volume-request"
            or not isinstance(request.get("frontend_id"), str)
            or not request["frontend_id"]
        ):
            self.volume_ready = False
            self.transport_progress = "Transport protocol error: invalid volume request"
            return
        frontend_id = request["frontend_id"]
        self._active_frontend_id = frontend_id
        self.volume_ready = False
        self._replay_volume(frontend_id)

    @traitlets.observe("volume")
    def _on_volume_change(self, change):
        """Clamp selection, update its sample, and transfer replacement volumes."""
        volume = change["new"]
        if volume is None:
            self._update_selected_value()
        else:
            limits = volume.shape[::-1]
            clamped = tuple(
                min(max(coordinate, 0), limit - 1)
                for coordinate, limit in zip(self.position, limits)
            )
            if clamped != self.position:
                self.position = clamped
            else:
                self._update_selected_value()
        self.volume_ready = False
        if self._active_frontend_id is not None:
            self._replay_volume(self._active_frontend_id, volume)

    def _replay_volume(self, frontend_id: str, volume: Any = None) -> None:
        """Replay a volume to the active frontend, superseding older work."""
        if volume is None:
            volume = self.volume
        if volume is None:
            if self._transport is not None:
                self._transport.cancel()
            self.transport_metadata = ""
            self.transport_progress = "No volume"
            return
        if self._transport is None:
            self._transport = create_volume_transport(self)
        self._transport.start_transfer(volume, frontend_id)

    def handle_custom_msg(self, content: Any, buffers: list[bytes]) -> None:
        """Handle custom messages from frontend (ACKs, etc.)."""
        if self._transport is not None:
            self._transport.handle_message(content)
        # Forward to AnyWidget if needed
        super().handle_custom_msg(content, buffers)  # type: ignore
