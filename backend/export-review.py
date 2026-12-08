"""Export the five-player identity critic and belief head from a local Ink training checkout."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("training_project", type=Path)
    args = cli.parse_args()
    project = args.training_project.resolve()
    sys.path.insert(0, str(project / "py"))
    from model import InkTransformerNet

    path = project / "checkpoints/v2/ppo_best.pt"
    ckpt = torch.load(path, map_location="cpu", weights_only=True)
    vocab = ckpt["vocab"]
    frozen = json.loads((Path(__file__).resolve().parents[1] / "game/practice/trained-vocab.json").read_text("utf8"))
    assert vocab == frozen["vocab"], "Review encoder/checkpoint vocabulary mismatch"
    net = InkTransformerNet(vocab, **ckpt["arch"])
    net.load_state_dict(ckpt["model"])
    net.eval()

    class Review(torch.nn.Module):
        def __init__(self, trained):
            super().__init__()
            self.trained = trained

        def forward(self, global_feats, seat_ints, seat_floats, hand_ints, event_ints, omni_seat_floats):
            opt_i = torch.zeros((1, 32, 7), dtype=torch.long)
            opt_f = torch.ones((1, 32, 4))
            _, logits, global_h, seat_h = self.trained.encode_actor(
                global_feats, seat_ints, seat_floats, hand_ints, event_ints, opt_i, opt_f
            )
            value = self.trained.forward_critic(global_h, seat_h, seat_floats, omni_seat_floats)
            return value, torch.softmax(logits, dim=-1)

    wrapper = Review(net).eval()
    torch.manual_seed(463)
    inputs = (torch.rand(1,40), torch.zeros(1,8,9,dtype=torch.long), torch.rand(1,8,16),
              torch.zeros(1,16,4,dtype=torch.long), torch.zeros(1,48,6,dtype=torch.long), torch.rand(1,8,12))
    names = ["global_feats","seat_ints","seat_floats","hand_ints","event_ints","omni_seat_floats"]
    out = Path(__file__).resolve().parent / "browser/practice-assets/review-v2.onnx"
    torch.onnx.export(wrapper, inputs, str(out), input_names=names, output_names=["value", "beliefs"],
                      opset_version=17, dynamo=False)
    with torch.no_grad():
        expected = wrapper(*inputs)
    actual = ort.InferenceSession(str(out), providers=["CPUExecutionProvider"]).run(None, {
        k: v.numpy() for k, v in zip(names,inputs)
    })
    delta = max(float(np.max(np.abs(a-e.numpy()))) for a,e in zip(actual,expected))
    if delta > 1e-4:
        raise ValueError(f"ONNX parity error {delta}")
    print(f"Checkpoint SHA256 {hashlib.sha256(path.read_bytes()).hexdigest()}, max difference {delta:.8f}")


if __name__ == "__main__":
    main()
