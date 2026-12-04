# /// script
# requires-python = ">=3.11"
# dependencies = ["torch"]
# ///
"""Extract only the float32 model tensors from the reviewed epoch-12 checkpoint."""

import argparse
import hashlib
import sys
from array import array
from pathlib import Path

import torch


CHECKPOINT_SHA256 = "8ce52892b9e6186f8734fec7569c4e76a36654facecb4300b8e594c7a1098852"


def tensor_layout():
    yield "token_embedding.weight", (1003, 128)
    for layer in range(4):
        prefix = f"blocks.{layer}."
        yield prefix + "attention_norm.weight", (128,)
        yield prefix + "attention.qkv.weight", (384, 128)
        yield prefix + "attention.output.weight", (128, 128)
        yield prefix + "feed_forward_norm.weight", (128,)
        yield prefix + "feed_forward.0.weight", (256, 128)
        yield prefix + "feed_forward.2.weight", (128, 256)
    yield "output_norm.weight", (128,)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkpoint", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    with args.checkpoint.open("rb") as checkpoint:
        if hashlib.file_digest(checkpoint, "sha256").hexdigest() != CHECKPOINT_SHA256:
            parser.error("Expected the reviewed epoch-12 checkpoint.")
        checkpoint.seek(0)
        tensors = torch.load(checkpoint, map_location="cpu", weights_only=True)["model_state_dict"]

    values = array("f")
    for name, shape in tensor_layout():
        tensor = tensors[name]
        if tuple(tensor.shape) != shape or not torch.isfinite(tensor).all():
            raise ValueError(f"Unexpected values or shape for tensor {name}")
        values.extend(tensor.to(torch.float32).reshape(-1).tolist())
    if values.itemsize != 4 or len(values) != 653_824:
        raise ValueError("Unexpected model weight count or float size.")
    if sys.byteorder != "little":
        values.byteswap()

    with args.output.open("xb") as output:
        values.tofile(output)


if __name__ == "__main__":
    main()
