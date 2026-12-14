"""Chunked binary transport for volume data."""

from __future__ import annotations

import json
import math
import uuid
from dataclasses import dataclass
from typing import Any

import numpy as np
from anywidget import AnyWidget

CHUNK_SIZE = 1_048_576  # 1 MB


@dataclass
class VolumeMetadata:
    """Metadata describing a volume transfer."""

    frontend_id: str
    transfer_id: str
    shape: tuple[int, int, int]
    dtype: str
    total_bytes: int
    chunk_size: int
    total_chunks: int


class VolumeTransport:
    """Handles chunked binary transport of volume data from Python
    to frontend."""

    def __init__(self, widget: Any):
        self.widget = widget
        self._buffer: bytearray | None = None
        self._metadata: VolumeMetadata | None = None
        self._current_chunk = 0
        self._transferring = False

    def _send_metadata(self, volume: np.ndarray, frontend_id: str, transfer_id: str) -> None:
        """Send metadata handshake to frontend via traitlet."""
        total_bytes = volume.nbytes
        total_chunks = math.ceil(total_bytes / CHUNK_SIZE)

        self._metadata = VolumeMetadata(
            frontend_id=frontend_id,
            transfer_id=transfer_id,
            shape=volume.shape,
            dtype=str(volume.dtype),
            total_bytes=total_bytes,
            chunk_size=CHUNK_SIZE,
            total_chunks=total_chunks,
        )

        message = {
            "type": "metadata",
            "frontend_id": frontend_id,
            "transfer_id": transfer_id,
            "shape": list(volume.shape),
            "dtype": str(volume.dtype),
            "total_bytes": total_bytes,
            "chunk_size": CHUNK_SIZE,
            "total_chunks": total_chunks,
        }

        self.widget.transport_metadata = json.dumps(message)

    def _send_chunk(self, chunk_id: int, data: bytes) -> None:
        """Send a single binary chunk."""
        if self._metadata is None:
            return
        message = {
            "type": "chunk",
            "frontend_id": self._metadata.frontend_id,
            "transfer_id": self._metadata.transfer_id,
            "chunk_id": chunk_id,
        }
        self.widget.send(message, buffers=[data])

    def _send_transfer_complete(self) -> None:
        """Signal transfer completion."""
        if self._metadata is None:
            return
        message = {
            "type": "transfer-complete",
            "frontend_id": self._metadata.frontend_id,
            "transfer_id": self._metadata.transfer_id,
        }
        self.widget.send(message)

    def handle_message(self, message: dict[str, Any]) -> None:
        """Handle a structured acknowledgement from the active frontend."""
        if not self._matches_active_transfer(message):
            return

        msg_type = message.get("type")
        if msg_type == "metadata-ack":
            self._on_metadata_ack()
        elif msg_type == "ack":
            self._on_chunk_ack(message.get("chunk_id"))
        elif msg_type == "error":
            detail = str(message.get("detail", "unknown frontend transport error"))
            self.cancel()
            self.widget.volume_ready = False
            self.widget.transport_progress = f"Error: {detail}"

    def handle_ack_traitlet(self, ack_val: str) -> None:
        """Parse and handle an acknowledgement synced through a traitlet."""
        try:
            message = json.loads(ack_val)
        except json.JSONDecodeError as error:
            self.widget.volume_ready = False
            self.widget.transport_progress = f"Transport protocol error: {error.msg}"
            return
        if not isinstance(message, dict):
            self.widget.volume_ready = False
            self.widget.transport_progress = "Transport protocol error: ACK must be an object"
            return
        self.handle_message(message)

    def _matches_active_transfer(self, message: dict[str, Any]) -> bool:
        return (
            self._metadata is not None
            and message.get("frontend_id") == self._metadata.frontend_id
            and message.get("transfer_id") == self._metadata.transfer_id
        )

    def _on_metadata_ack(self) -> None:
        """Called when frontend acknowledges metadata."""
        if self._metadata is None:
            return
        self._current_chunk = 0
        self._send_next_chunk()

    def _on_chunk_ack(self, chunk_id: int | None) -> None:
        """Called when frontend acknowledges a chunk."""
        if chunk_id is None:
            return
        # chunk_id should match the chunk we just sent
        # (which is _current_chunk - 1)
        if chunk_id == self._current_chunk - 1:
            self._send_next_chunk()

    def _send_next_chunk(self) -> None:
        """Send the next chunk or complete the transfer."""
        if self._metadata is None or self._buffer is None:
            return

        if self._current_chunk >= self._metadata.total_chunks:
            self._send_transfer_complete()
            self._transferring = False
            self._buffer = None
            self.widget.transport_progress = "Complete"
            return

        start = self._current_chunk * self._metadata.chunk_size
        end = min(start + self._metadata.chunk_size, self._metadata.total_bytes)
        chunk_data = bytes(self._buffer[start:end])
        self._send_chunk(self._current_chunk, chunk_data)

        self._current_chunk += 1
        curr = self._current_chunk
        total = self._metadata.total_chunks
        self.widget.transport_progress = f"Sending {curr}/{total}"

    def start_transfer(self, volume: np.ndarray, frontend_id: str) -> None:
        """Start a latest-wins transfer to the active frontend."""
        native_dtype = volume.dtype.newbyteorder("=")
        volume = np.ascontiguousarray(volume.astype(native_dtype, copy=False))
        self._buffer = bytearray(volume.tobytes())
        self._current_chunk = 0
        self._transferring = True
        transfer_id = uuid.uuid4().hex
        self._send_metadata(volume, frontend_id, transfer_id)
        self.widget.transport_progress = "Loading current volume"

    def cancel(self) -> None:
        """Invalidate the active transfer and release its staging buffer."""
        self._buffer = None
        self._metadata = None
        self._current_chunk = 0
        self._transferring = False


def create_volume_transport(widget: AnyWidget) -> VolumeTransport:
    """Factory function to create a VolumeTransport for a widget."""
    return VolumeTransport(widget)
