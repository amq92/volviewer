from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
import traitlets
from matplotlib.colors import LinearSegmentedColormap

from volviewer import OrthoView


def _widget(**kwargs: object) -> OrthoView:
    return OrthoView(volume=np.zeros((1, 1, 1), dtype=np.float32), **kwargs)


def test_frontend_assets_are_resolved_relative_to_the_package() -> None:
    package_dir = Path(__import__("volviewer").__file__).parent
    assert str(OrthoView._esm) == (package_dir / "ortho_view.js").read_text(encoding="utf-8")
    assert str(OrthoView._css) == (package_dir / "ortho_view.css").read_text(encoding="utf-8")


def test_volume_is_required() -> None:
    with pytest.raises(TypeError, match="volume is required"):
        OrthoView()


def test_default_position_is_the_volume_midpoint() -> None:
    widget = OrthoView(volume=np.zeros((4, 5, 6), dtype=np.float32))

    assert widget.position == (3, 2, 2)


def test_explicit_position_overrides_the_volume_midpoint() -> None:
    widget = OrthoView(
        volume=np.zeros((4, 5, 6), dtype=np.float32), position=(1, 1, 1)
    )

    assert widget.position == (1, 1, 1)


@pytest.mark.parametrize("volume", [object(), np.zeros((2, 2)), np.zeros((0, 2, 2))])
def test_volume_must_be_a_nonempty_three_dimensional_array(volume: object) -> None:
    with pytest.raises(traitlets.TraitError, match="volume"):
        OrthoView(volume=volume)


def test_ortho_view_defaults() -> None:
    w = _widget()
    assert w.position == (0, 0, 0)
    assert w.vmin == 0.0
    assert w.vmax == 1.0
    assert w.cmap == "gray"
    assert w.invalid_color == "magenta"
    assert w.crosshair_color == (0.1, 0.9, 1.0, 1.0)
    assert w.crosshair_linewidth == 1.0
    assert w.crosshair_linestyle == "solid"
    assert w.crosshair_marker is None
    assert w.crosshair_markersize == 6.0
    assert w.pane_corner_radius == 8.0

    state = w.get_state()
    assert len(state["cmap"]) == 256
    assert state["cmap"][0] == [0.0, 0.0, 0.0]
    assert state["cmap"][-1] == [1.0, 1.0, 1.0]
    assert state["invalid_color"] == [1.0, 0.0, 1.0]
    assert state["crosshair_color"] == [0.1, 0.9, 1.0, 1.0]
    assert state["crosshair_linestyle"] == {
        "visible": True,
        "offset": 0.0,
        "dashes": [],
    }
    assert state["crosshair_marker"] is None
    assert state["crosshair_markersize"] == 6.0


BUILTIN_MARKERS = [
    ".", ",", "o", "v", "^", "<", ">", "1", "2", "3", "4", "8", "s",
    "p", "*", "h", "H", "+", "x", "D", "d", "|", "_", "P", "X",
]


@pytest.mark.parametrize("marker", BUILTIN_MARKERS)
def test_every_visible_builtin_marker_serializes(marker: str) -> None:
    widget = _widget(crosshair_marker=marker)

    assert widget.crosshair_marker == marker
    assert widget.get_state()["crosshair_marker"] == marker


@pytest.mark.parametrize("marker", [None, "None", "none", " ", ""])
def test_hidden_markers_serialize_as_null(marker: str | None) -> None:
    assert _widget(crosshair_marker=marker).get_state()["crosshair_marker"] is None


def test_marker_assignment_and_size_serialization() -> None:
    widget = _widget(crosshair_marker="o", crosshair_markersize=9.5)

    assert widget.get_state()["crosshair_marker"] == "o"
    assert widget.get_state()["crosshair_markersize"] == 9.5


@pytest.mark.parametrize("marker", ["not-a-marker", 1, (0, 0)])
def test_invalid_or_non_string_marker_is_rejected(marker: object) -> None:
    with pytest.raises(traitlets.TraitError, match="crosshair_marker"):
        _widget(crosshair_marker=marker)


@pytest.mark.parametrize("value", [-1.0, float("inf"), float("nan")])
def test_invalid_crosshair_markersize_is_rejected(value: float) -> None:
    with pytest.raises(traitlets.TraitError, match="crosshair_markersize"):
        _widget(crosshair_markersize=value)


def test_pane_corner_radius_assignment_and_serialization() -> None:
    widget = _widget(pane_corner_radius=0.0)

    assert widget.pane_corner_radius == 0.0
    assert widget.get_state()["pane_corner_radius"] == 0.0


@pytest.mark.parametrize("value", [-1.0, float("inf"), float("nan")])
def test_invalid_pane_corner_radius_is_rejected(value: float) -> None:
    with pytest.raises(traitlets.TraitError, match="pane_corner_radius"):
        _widget(pane_corner_radius=value)


def test_crosshair_style_assignment_and_serialization() -> None:
    w = _widget(
        crosshair_color=(0.2, 0.4, 0.6, 0.5),
        crosshair_linewidth=2.5,
        crosshair_linestyle=(2.0, (3.0, 4.0)),
    )

    state = w.get_state()
    assert state["crosshair_color"] == [0.2, 0.4, 0.6, 0.5]
    assert state["crosshair_linewidth"] == 2.5
    assert state["crosshair_linestyle"] == {
        "visible": True,
        "offset": 2.0,
        "dashes": [3.0, 4.0],
    }
    assert w.crosshair_linestyle == (2.0, (3.0, 4.0))


@pytest.mark.parametrize("value", ["none", "None", " ", ""])
def test_crosshair_none_styles_are_serialized_as_hidden(value: str) -> None:
    assert _widget(crosshair_linestyle=value).get_state()["crosshair_linestyle"] == {
        "visible": False,
        "offset": 0.0,
        "dashes": [],
    }


@pytest.mark.parametrize("value", [-1.0, float("inf"), float("nan")])
def test_invalid_crosshair_linewidth_is_rejected(value: float) -> None:
    with pytest.raises(traitlets.TraitError, match="crosshair_linewidth"):
        _widget(crosshair_linewidth=value)


def test_invalid_crosshair_color_and_linestyle_are_rejected() -> None:
    with pytest.raises(traitlets.TraitError, match="crosshair_color"):
        _widget(crosshair_color="not-a-color")
    with pytest.raises(traitlets.TraitError, match="crosshair_linestyle"):
        _widget(crosshair_linestyle="zigzag")


def test_custom_rgb_colormap_is_serialized_as_a_256_color_lut() -> None:
    w = _widget(cmap=np.array([[0.0, 0.25, 0.5], [1.0, 0.75, 0.0]]))

    serialized = w.get_state()["cmap"]

    assert len(serialized) == 256
    assert serialized[0] == [0.0, 0.25, 0.5]
    assert serialized[-1] == [1.0, 0.75, 0.0]


def test_unknown_colormap_name_is_rejected_on_assignment() -> None:
    w = _widget()

    with pytest.raises(traitlets.TraitError, match="Unknown Matplotlib colormap"):
        w.cmap = "not-a-colormap"


def test_matplotlib_colormap_object_is_supported() -> None:
    cmap = LinearSegmentedColormap.from_list(
        "blue-orange", [[0.0, 0.25, 0.5], [1.0, 0.5, 0.0]]
    )
    w = _widget(cmap=cmap)

    serialized = w.get_state()["cmap"]

    assert serialized[0] == [0.0, 0.25, 0.5]
    assert serialized[-1] == [1.0, 0.5, 0.0]


def test_malformed_custom_colormap_is_rejected_on_assignment() -> None:
    w = _widget()

    with pytest.raises(traitlets.TraitError, match="at least two RGB colors"):
        w.cmap = [[0.0, 0.5]]


def test_invalid_color_accepts_matplotlib_rgb_values() -> None:
    w = _widget(invalid_color=(0.25, 0.5, 0.75))

    assert w.get_state()["invalid_color"] == [0.25, 0.5, 0.75]


def test_invalid_matplotlib_color_is_rejected_on_assignment() -> None:
    w = _widget()

    with pytest.raises(traitlets.TraitError, match="Invalid Matplotlib color"):
        w.invalid_color = "not-a-color"


def test_selected_value_tracks_the_volume_sample_at_zyx() -> None:
    volume = np.arange(24, dtype=np.float32).reshape(2, 3, 4)
    w = OrthoView(volume=volume, position=(3, 2, 1))

    assert w.selected_value == 23.0

    w.position = (1, 1, 0)

    assert w.selected_value == 5.0


@pytest.mark.parametrize(
    ("dtype", "values"),
    [
        (np.uint8, [0, 42, 255]),
        (np.uint16, [0, 42, 65_535]),
        (np.uint32, [0, 42, 4_294_967_295]),
        (np.int8, [-128, 0, 127]),
        (np.int16, [-32_768, 0, 32_767]),
        (np.int32, [-2_147_483_648, 0, 2_147_483_647]),
    ],
)
def test_integer_selected_value_is_an_exact_python_integer(
    dtype: type[np.generic], values: list[int]
) -> None:
    volume = np.array([[values]], dtype=dtype)

    for x, expected in enumerate(values):
        w = OrthoView(volume=volume, position=(x, 0, 0))
        assert w.selected_value == expected
        assert type(w.selected_value) is int


@pytest.mark.parametrize("dtype", [np.float32, np.float64])
def test_floating_selected_value_is_a_native_python_float(
    dtype: type[np.floating],
) -> None:
    widget = OrthoView(volume=np.array([[[42]]], dtype=dtype))

    assert widget.selected_value == 42.0
    assert type(widget.selected_value) is float


@pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
def test_selected_value_preserves_nonfinite_samples(value: float) -> None:
    w = OrthoView(volume=np.array([[[value]]], dtype=np.float32))

    if np.isnan(value):
        assert np.isnan(w.selected_value)
    else:
        assert w.selected_value == value


def test_position_outside_an_existing_volume_is_rejected() -> None:
    w = OrthoView(volume=np.zeros((2, 3, 4), dtype=np.float32))

    with pytest.raises(traitlets.TraitError, match="position"):
        w.position = (4, 2, 1)


def test_replacement_volume_clamps_position_and_updates_selected_value() -> None:
    w = OrthoView(
        volume=np.zeros((4, 5, 6), dtype=np.float32),
        position=(5, 4, 3),
    )
    replacement = np.arange(8, dtype=np.float32).reshape(2, 2, 2)

    w.volume = replacement

    assert w.position == (1, 1, 1)
    assert w.selected_value == 7.0


def test_replacement_across_dtype_families_updates_typed_value_after_clamping() -> None:
    widget = OrthoView(
        volume=np.zeros((3, 3, 3), dtype=np.uint16),
        position=(2, 2, 2),
    )

    widget.volume = np.array([[[-1.25]]], dtype=np.float64)

    assert widget.position == (0, 0, 0)
    assert widget.selected_value == -1.25
    assert type(widget.selected_value) is float

    widget.volume = np.array([[[4_294_967_295]]], dtype=np.uint32)

    assert widget.selected_value == 4_294_967_295
    assert type(widget.selected_value) is int


@pytest.mark.parametrize(
    "volume",
    [
        np.zeros((1, 1, 1), dtype=np.bool_),
        np.zeros((1, 1, 1), dtype=np.complex64),
        np.zeros((1, 1, 1), dtype=object),
        np.zeros((1, 1, 1), dtype="U1"),
        np.zeros((1, 1, 1), dtype="datetime64[D]"),
        np.zeros((1, 1, 1), dtype=[("value", "i4")]),
        np.zeros((1, 1, 1), dtype=np.uint64),
        np.zeros((1, 1, 1), dtype=np.int64),
    ],
    ids=["bool", "complex", "object", "string", "datetime", "structured", "uint64", "int64"],
)
def test_unsupported_scalar_dtypes_are_rejected(volume: np.ndarray) -> None:
    with pytest.raises(traitlets.TraitError, match="unsupported volume dtype"):
        OrthoView(volume=volume)


def test_invalid_replacement_keeps_the_current_volume_and_selected_value() -> None:
    original = np.array([[[7]]], dtype=np.uint8)
    widget = OrthoView(volume=original)

    with pytest.raises(traitlets.TraitError, match="unsupported volume dtype"):
        widget.volume = np.array([[[9]]], dtype=np.int64)

    assert widget.volume is original
    assert widget.selected_value == 7
    assert type(widget.selected_value) is int


def test_selected_value_is_read_only_in_python_and_frontend_state() -> None:
    w = OrthoView(volume=np.array([[[3.5]]], dtype=np.float32))

    with pytest.raises(traitlets.TraitError):
        w.selected_value = 9.0
    w.set_state({"selected_value": 9.0})

    assert w.selected_value == 3.5


def test_position_update_from_frontend_is_visible_in_python() -> None:
    w = OrthoView(volume=np.zeros((7, 6, 5), dtype=np.float32))

    w.set_state({"position": [4, 5, 6]})

    assert w.position == (4, 5, 6)


def test_volume_can_be_supplied_to_constructor() -> None:
    volume = np.zeros((4, 5, 6), dtype=np.float32)

    w = OrthoView(volume=volume)

    assert w.volume is volume
    assert w._transport is None


def _request_volume(widget: OrthoView, frontend_id: str) -> None:
    widget.transport_request = json.dumps(
        {"type": "volume-request", "frontend_id": frontend_id}
    )


def _acknowledge(widget: OrthoView, message: dict[str, object]) -> None:
    widget.transport_ack = json.dumps(message)


def test_frontend_mount_replays_the_current_volume() -> None:
    w = OrthoView(volume=np.zeros((4, 5, 6), dtype=np.float32))

    assert w.transport_metadata == ""
    assert w._transport is None

    _request_volume(w, "frontend-a")

    assert w._transport is not None
    assert w._transport._transferring is True
    metadata = json.loads(w.transport_metadata)
    assert metadata["type"] == "metadata"
    assert metadata["frontend_id"] == "frontend-a"
    assert metadata["transfer_id"]
    assert metadata["shape"] == [4, 5, 6]
    assert metadata["dtype"] == "float32"


@pytest.mark.parametrize(
    ("dtype", "expected_name"),
    [
        (np.uint8, "uint8"),
        (np.uint16, "uint16"),
        (np.uint32, "uint32"),
        (np.int8, "int8"),
        (np.int16, "int16"),
        (np.int32, "int32"),
    ],
)
def test_integer_volume_transport_preserves_normalized_dtype_and_bytes(
    dtype: type[np.generic], expected_name: str
) -> None:
    values = [-2, 0, 2] if np.issubdtype(dtype, np.signedinteger) else [0, 1, 2]
    volume = np.array([[values]], dtype=dtype)
    w = OrthoView(volume=volume)

    _request_volume(w, "frontend-a")

    metadata = json.loads(w.transport_metadata)
    assert metadata["dtype"] == expected_name
    assert metadata["total_bytes"] == volume.nbytes
    assert w._transport is not None
    expected = np.ascontiguousarray(volume.astype(volume.dtype.newbyteorder("="), copy=False))
    assert bytes(w._transport._buffer) == expected.tobytes()


@pytest.mark.parametrize("dtype", [np.float32, np.float64])
def test_floating_volume_transport_preserves_dtype_and_bytes(
    dtype: type[np.floating],
) -> None:
    volume = np.array([[[0.125, 42.5]]], dtype=dtype)
    widget = OrthoView(volume=volume)

    _request_volume(widget, "frontend-a")

    metadata = json.loads(widget.transport_metadata)
    assert metadata["dtype"] == np.dtype(dtype).name
    assert metadata["total_bytes"] == volume.nbytes
    assert widget._transport is not None
    assert bytes(widget._transport._buffer) == volume.tobytes()


@pytest.mark.parametrize("dtype", [">u2", ">u4", ">i2", ">i4", ">f4", ">f8"])
def test_non_native_volume_transport_is_normalized(dtype: str) -> None:
    values = [-2, 0, 258] if "i" in dtype else [0, 1, 258]
    volume = np.array([[values]], dtype=dtype)
    w = OrthoView(volume=volume, position=(2, 0, 0))

    _request_volume(w, "frontend-a")

    metadata = json.loads(w.transport_metadata)
    expected = np.ascontiguousarray(volume.astype(volume.dtype.newbyteorder("=")))
    assert metadata["dtype"] == expected.dtype.name
    assert w.selected_value == 258
    expected_type = float if "f" in dtype else int
    assert type(w.selected_value) is expected_type
    assert w._transport is not None
    assert bytes(w._transport._buffer) == expected.tobytes()


def test_matching_acknowledgements_complete_a_replay() -> None:
    w = OrthoView(volume=np.zeros((4, 5, 6), dtype=np.float32))
    _request_volume(w, "frontend-a")
    metadata = json.loads(w.transport_metadata)
    identity = {
        "frontend_id": metadata["frontend_id"],
        "transfer_id": metadata["transfer_id"],
    }

    _acknowledge(w, {"type": "metadata-ack", **identity})
    assert w._transport is not None
    assert w._transport._current_chunk == 1

    _acknowledge(w, {"type": "ack", "chunk_id": 0, **identity})
    assert w._transport._transferring is False


def test_new_mount_supersedes_transfer_and_stale_ack_is_ignored() -> None:
    w = OrthoView(volume=np.zeros((4, 5, 6), dtype=np.float32))
    _request_volume(w, "frontend-a")
    old_metadata = json.loads(w.transport_metadata)

    _request_volume(w, "frontend-b")
    new_metadata = json.loads(w.transport_metadata)

    assert new_metadata["frontend_id"] == "frontend-b"
    assert new_metadata["transfer_id"] != old_metadata["transfer_id"]
    assert w._transport is not None
    assert w._transport._current_chunk == 0

    _acknowledge(
        w,
        {
            "type": "metadata-ack",
            "frontend_id": "frontend-a",
            "transfer_id": old_metadata["transfer_id"],
        },
    )

    assert w._transport._current_chunk == 0


def test_replacement_volume_supersedes_an_active_transfer() -> None:
    w = OrthoView(volume=np.zeros((4, 5, 6), dtype=np.float32))
    _request_volume(w, "frontend-a")
    old_transfer_id = json.loads(w.transport_metadata)["transfer_id"]

    w.volume = np.ones((2, 3, 4), dtype=np.float32)
    metadata = json.loads(w.transport_metadata)

    assert metadata["transfer_id"] != old_transfer_id
    assert metadata["shape"] == [2, 3, 4]
    assert w.volume_ready is False


def test_volume_ready_trait_initial_false() -> None:
    w = _widget()
    assert w.volume_ready is False

    volume = np.zeros((32, 32, 32), dtype=np.float32)
    w.volume = volume
    assert w.volume_ready is False
