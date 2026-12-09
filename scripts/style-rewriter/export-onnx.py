"""Export the private portfolio style checkpoint for the website's Node server."""

import argparse
import shutil
import tempfile
from pathlib import Path

import torch
from torch import nn

from message_pretraining.pretrain import END_TOKEN, START_TOKEN
from message_pretraining.train_seq2seq import load_checkpoint, load_tokenizer


class Encoder(nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, source_ids):
        valid = torch.ones_like(source_ids, dtype=torch.bool)
        return self.model.encode(source_ids, valid)


class Decoder(nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, decoder_ids, encoded):
        valid = torch.ones_like(encoded[:, :, 0], dtype=torch.bool)
        return self.model.decode(decoder_ids, encoded, valid)[:, -1, :]


def export_graph(module, inputs, input_names, output_name, dynamic_shapes, path):
    torch.onnx.export(
        module,
        inputs,
        path,
        input_names=input_names,
        output_names=[output_name],
        dynamic_shapes=dynamic_shapes,
        opset_version=18,
        dynamo=True,
        external_data=False,
    )


def export_model(checkpoint, tokenizer, output):
    load_tokenizer(tokenizer)
    model, _ = load_checkpoint(checkpoint)
    encoder = Encoder(model).eval()
    decoder = Decoder(model).eval()
    source_length = torch.export.Dim("source_tokens", min=2, max=model.context_length)
    decoded_length = torch.export.Dim("decoded_tokens", min=1, max=128)
    example_source = torch.tensor([[START_TOKEN, 17, 13, 99, 3, END_TOKEN]])
    example_prefix = torch.tensor([[START_TOKEN, 18, 19, 47]])
    with torch.no_grad():
        example_encoded = encoder(example_source)

    with tempfile.TemporaryDirectory(dir=output.parent) as staging:
        temporary = Path(staging)
        export_graph(
            encoder, (example_source,), ["source_ids"], "encoded", ({1: source_length},),
            temporary / "encoder.onnx",
        )
        export_graph(
            decoder, (example_prefix, example_encoded), ["decoder_ids", "encoded"], "logits",
            ({1: decoded_length}, {1: source_length}), temporary / "decoder.onnx",
        )
        shutil.copyfile(tokenizer, temporary / "tokenizer.json")
        output.mkdir(mode=0o700)
        for artifact in temporary.iterdir():
            artifact.chmod(0o600)
            artifact.rename(output / artifact.name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--tokenizer", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    output = args.output.resolve()
    repository = Path(__file__).resolve().parents[2]
    if output.is_relative_to(repository):
        parser.error("Choose a private output directory outside the website repository.")
    if output.exists() or not output.parent.is_dir():
        parser.error("Choose a new directory inside an existing private parent folder.")
    torch.set_num_threads(1)
    export_model(args.checkpoint, args.tokenizer, output)


if __name__ == "__main__":
    main()
