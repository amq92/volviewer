<h1 align="center"><img src="https://raw.githubusercontent.com/amq92/volviewer/main/assets/logo.svg" alt="volviewer" width="355"></h1>

<div align="center">Inspect 3D volumes in your notebook with GPU-accelerated rendering.
<br/>
No export or separate viewer needed.
</div>

## Install

Requires Python 3.13 or newer. Once the first release is on PyPI, add the package with `uv`:

```bash
uv add volviewer
```

Or install it using `pip`:

```bash
python -m pip install volviewer
```

Until then, install from GitHub:

```bash
uv add "volviewer @ git+https://github.com/amq92/volviewer.git"
```

## Try it in Marimo

Open a new notebook with `uv run marimo edit viewer.py`. Put each code block below in a separate cell.

Create a sample volume. NumPy arrays use `(z, y, x)` order:

```python
import numpy as np

z, y, x = np.ogrid[-1:1:32j, -1:1:64j, -1:1:96j]
volume = np.exp(-4 * (x**2 + y**2 + z**2)).astype(np.float32)
```

Display the viewer. Click or drag to select a voxel; scroll over a view to change its slice.

```python
import marimo as mo
from volviewer import OrthoView

viewer = mo.ui.anywidget(OrthoView(volume=volume, cmap="viridis"))
viewer
```

You can also set the selected position from Python. Coordinates use `(x, y, z)` order:

```python
viewer.position = (48, 32, 16)
```

Read the selected voxel value:

```python
value = viewer.selected_value  # 0.9944023489952087
value
```

## Demo notebook

The [interactive demo](https://github.com/amq92/volviewer/blob/main/notebooks/interactive_demo.py) shows how to explore a volume and adjust the viewer without recreating it.

Run it to try the workflow before using your own data.

From the repository root, open the demo in a sandbox:

```bash
uv run marimo edit notebooks/interactive_demo.py --sandbox
```

## Parameters and attributes

You can change writable attributes on an existing viewer.

To control a setting with a Marimo slider or dropdown, update the viewer in another cell. Marimo runs that cell again when you change the control.

Replacing `volume` transfers the new array to the browser and updates the existing widget.

| Name | Purpose | Default | Access |
|---|---|---|---|
| `volume` | 3D NumPy array to display, shaped `(z, y, x)` | — | Required; writable |
| `position` | Selected voxel, ordered `(x, y, z)` | Volume midpoint | Writable |
| `vmin`, `vmax` | Display range | `0.0`, `1.0` | Writable |
| `cmap` | Matplotlib colormap name, colormap object, or RGB array | `"gray"` | Writable |
| `invalid_color` | Color for NaN and infinite samples | `"magenta"` | Writable |
| `crosshair_color` | Crosshair and marker color | `(0.1, 0.9, 1.0, 1.0)` | Writable |
| `crosshair_linewidth` | Crosshair width, in points | `1.0` | Writable |
| `crosshair_linestyle` | Matplotlib line style or custom dash tuple | `"solid"` | Writable |
| `crosshair_marker` | Built-in Matplotlib marker | `None` | Writable |
| `crosshair_markersize` | Marker size, in points | `6.0` | Writable |
| `pane_corner_radius` | Image corner radius, in CSS pixels | `8.0` | Writable |
| `selected_value` | Value of the selected voxel | — | Read-only |
