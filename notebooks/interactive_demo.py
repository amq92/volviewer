# /// script
# requires-python = ">=3.13"
# dependencies = [
#     "marimo",
#     "numpy>=2.5.2",
#     "volviewer @ git+https://github.com/amq92/volviewer.git",
# ]
# ///

import marimo

__generated_with = "0.23.16"
app = marimo.App(width="columns")


@app.cell(column=0)
def _(ui_position, ui_x, ui_y, ui_z, widget):
    if ui_position.value:
        widget.position = [ui_x.value, ui_y.value, ui_z.value]
    # widget.position
    return


@app.cell(hide_code=True)
def _(
    mo,
    ui_cmap,
    ui_crosshair_color,
    ui_crosshair_linewidth,
    ui_crosshair_marker,
    ui_crosshair_markersize,
    ui_crosshair_style,
    ui_invalid_color,
    ui_pane_corner_radius,
    ui_position,
    ui_vals,
    ui_x,
    ui_y,
    ui_z,
):
    mo.vstack(
        [
            mo.hstack(
                [
                    mo.vstack([ui_position, ui_x, ui_y, ui_z]),
                    mo.vstack(
                        [
                            ui_vals,
                            ui_cmap,
                            ui_invalid_color,
                            ui_crosshair_color,
                            ui_crosshair_linewidth,
                            ui_crosshair_style,
                            ui_crosshair_marker,
                            ui_crosshair_markersize,
                            ui_pane_corner_radius,
                        ]
                    ),
                ]
            ),
        ]
    )
    return


@app.cell
def _(widget):
    widget
    return


@app.cell(column=1)
def _():
    import marimo as mo
    import numpy as np

    return mo, np


@app.cell
def _(np):
    # Smooth asymmetric structures make click and scroll navigation easy to track.
    depth, height, width = 64, 128, 192
    _z, _y, _x = np.ogrid[
        -1 : 1 : complex(0, depth),
        -1 : 1 : complex(0, height),
        -1 : 1 : complex(0, width),
    ]

    _body_radius = np.sqrt(
        (_x / 0.82) ** 2 + (_y / 0.68) ** 2 + (_z / 0.9) ** 2
    )
    _body = np.exp(-3.5 * _body_radius**2)
    _shell = np.exp(-(((_body_radius - 0.68) / 0.055) ** 2))

    _tube_x = 0.38 * np.sin(1.6 * np.pi * (_z + 0.15))
    _tube_y = 0.30 * np.cos(1.3 * np.pi * (_z - 0.1))
    _tube = np.exp(-((_x - _tube_x) ** 2 + (_y - _tube_y) ** 2) / 0.012)

    _blob_a = np.exp(
        -(
            ((_x + 0.32) / 0.22) ** 2
            + ((_y - 0.18) / 0.30) ** 2
            + ((_z + 0.28) / 0.24) ** 2
        )
    )
    _blob_b = np.exp(
        -(
            ((_x - 0.28) / 0.16) ** 2
            + ((_y + 0.30) / 0.20) ** 2
            + ((_z - 0.25) / 0.34) ** 2
        )
    )
    _texture = 0.5 + 0.5 * np.sin(11 * _x + 4 * _z) * np.cos(9 * _y - 3 * _z)

    volume = (
        0.08 * _body
        + 0.34 * _shell
        + 0.42 * _tube
        + 0.55 * _blob_a
        + 0.70 * _blob_b
        + 0.12 * _body * _texture
    ).astype(np.float32)
    volume -= volume.min()
    volume /= volume.max()

    volume *= 65535

    volume = volume.astype(np.uint16)
    return (volume,)


@app.cell
def _(volume):
    from volviewer import OrthoView

    viewer = OrthoView(
        volume=volume,
        vmin=0.0,
        vmax=255.0,
    )
    return (viewer,)


@app.cell
def _(mo, viewer):
    widget = mo.ui.anywidget(viewer)
    return (widget,)


@app.cell(column=2)
def _(
    ui_cmap,
    ui_crosshair_color,
    ui_crosshair_linewidth,
    ui_crosshair_marker,
    ui_crosshair_markersize,
    ui_crosshair_style,
    ui_invalid_color,
    ui_pane_corner_radius,
    ui_vals,
    widget,
):
    widget.vmin, widget.vmax = ui_vals.value
    widget.cmap = ui_cmap.value
    widget.invalid_color = ui_invalid_color.value
    widget.crosshair_color = ui_crosshair_color.value
    widget.crosshair_linewidth = ui_crosshair_linewidth.value
    widget.crosshair_linestyle = ui_crosshair_style.value
    widget.crosshair_marker = ui_crosshair_marker.value
    widget.crosshair_markersize = ui_crosshair_markersize.value
    widget.pane_corner_radius = ui_pane_corner_radius.value
    return


@app.cell
def _(mo):
    ui_position = mo.ui.checkbox(
        value=False,
        label="Slider control",
    )
    return (ui_position,)


@app.cell
def _(mo, ui_position, volume):
    ui_z = mo.ui.slider(
        0,
        volume.shape[0] - 1,
        value=volume.shape[0] // 2,
        label="Z",
        show_value=True,
        disabled=not ui_position.value,
    )
    ui_y = mo.ui.slider(
        0,
        volume.shape[1] - 1,
        value=volume.shape[1] // 2,
        label="Y",
        show_value=True,
        disabled=not ui_position.value,
    )
    ui_x = mo.ui.slider(
        0,
        volume.shape[2] - 1,
        value=volume.shape[2] // 2,
        label="X",
        show_value=True,
        disabled=not ui_position.value,
    )
    return ui_x, ui_y, ui_z


@app.cell
def _(mo, np, volume):
    ui_vals = mo.ui.range_slider(
        np.nanmin(volume),
        np.nanmax(volume),
        step=0.01,
        label="Limits",
        show_value=True,
    )
    ui_cmap = mo.ui.dropdown(
        [
            "gray",
            "viridis",
            "viridis_r",
            "magma",
            "plasma",
            "inferno",
            "Spectral",
            "Reds",
        ],
        value="gray",
        label="Colormap",
    )
    ui_invalid_color = mo.ui.dropdown(
        ["magenta", "cyan", "red", "black", "yellow", "white"],
        value="magenta",
        label="Invalid color",
    )
    ui_crosshair_color = mo.ui.dropdown(
        ["cyan", "yellow", "red", (1.0, 0.5, 0.0, 0.45)],
        value="cyan",
        label="Crosshair color",
    )
    ui_crosshair_linewidth = mo.ui.slider(
        0.0, 5.0, step=0.25, value=1.0, label="Crosshair width (pt)"
    )
    ui_crosshair_style = mo.ui.dropdown(
        ["solid", "dashed", "dashdot", "dotted", (2.0, (5.0, 3.0)), "none"],
        value="solid",
        label="Crosshair style",
    )
    ui_crosshair_marker = mo.ui.dropdown(
        {
            "None": None,
            "Circle (filled)": "o",
            "Plus (unfilled)": "+",
            "Vertical tick": "|",
            "Caret down": "1",
        },
        value=None,
        label="Center marker",
    )
    ui_crosshair_markersize = mo.ui.slider(
        0.0, 20.0, step=0.5, value=6.0, label="Marker size (pt)"
    )
    ui_pane_corner_radius = mo.ui.slider(
        0.0, 24.0, step=1.0, value=8.0, label="Pane corner radius (px)"
    )
    return (
        ui_cmap,
        ui_crosshair_color,
        ui_crosshair_linewidth,
        ui_crosshair_marker,
        ui_crosshair_markersize,
        ui_crosshair_style,
        ui_invalid_color,
        ui_pane_corner_radius,
        ui_vals,
    )


if __name__ == "__main__":
    app.run()
