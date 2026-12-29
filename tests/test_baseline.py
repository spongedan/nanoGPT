"""Offline checks against the original nanoGPT entry points."""
import pickle
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import torch

from model import GPT, GPTConfig


class Baseline(unittest.TestCase):
    def test_character_files(self):
        # prepare.py writes next to itself. Keep real training data untouched.
        script = Path(__file__).resolve().parents[1] / "data/shakespeare_char/prepare.py"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            text = "Hello World!\nHello again.\n"
            (root / "input.txt").write_text(text)
            subprocess.run([sys.executable, shutil.copy(script, root)], check=True,
                           stdout=subprocess.DEVNULL)
            meta = pickle.loads((root / "meta.pkl").read_bytes())
            chars = sorted(set(text))
            self.assertEqual(meta["vocab_size"], len(chars))
            self.assertEqual(meta["stoi"], {c: i for i, c in enumerate(chars)})
            cut = int(len(text) * .9)
            for name, expected in [("train", text[:cut]), ("val", text[cut:])]:
                ids = np.fromfile(root / f"{name}.bin", dtype=np.uint16)
                self.assertEqual("".join(meta["itos"][i] for i in ids), expected)

    def test_causal_training_and_generation(self):
        torch.manual_seed(42)
        model = GPT(GPTConfig(vocab_size=8, block_size=4, n_layer=1, n_head=2, n_embd=8))
        tokens = torch.tensor([[1, 2, 3, 4, 5]])
        x, y = tokens[:, :-1], tokens[:, 1:]
        logits, loss = model(x, y)
        self.assertEqual(logits.shape, (1, 4, 8))
        changed = x.clone()
        changed[0, -1] = 6
        torch.testing.assert_close(model(changed, y)[0][:, :-1], logits[:, :-1])
        torch.testing.assert_close(model(x)[0], logits[:, -1:])
        self.assertTrue(torch.isfinite(loss))
        opt = torch.optim.AdamW(model.parameters(), lr=.001)
        before = model.transformer.wte.weight.detach().clone()
        loss.backward()
        opt.step()
        self.assertFalse(torch.equal(before, model.transformer.wte.weight))
        model.eval()
        generated = model.generate(x, 3, top_k=1)
        self.assertEqual(generated.shape, (1, 7))
        torch.testing.assert_close(generated[:, :4], x)
        self.assertEqual(generated[0, 4], model(x)[0].argmax())


if __name__ == "__main__":
    unittest.main()
