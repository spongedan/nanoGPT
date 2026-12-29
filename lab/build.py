"""Build a self-contained lesson from nanoGPT, without starting a web service."""
import base64
import json
import tiktoken
from pathlib import Path

import numpy as np
import torch

from model import GPT, GPTConfig

ROOT = Path(__file__).resolve().parents[1]
LAB = ROOT / "lab"


def snapshot(model, x, y):
    """Observe one forward pass and check reconstructed attention against PyTorch."""
    tr = model.transformer
    block = tr.h[0]
    values = {}

    def capture(key):
        def save(module, args, output):
            values[key] = output.detach()
        return save

    modules = dict(token=tr.wte, position=tr.wpe, start=tr.drop,
                   qkv=block.attn.c_attn, attention=block.attn,
                   mlp=block.mlp, end=block)
    hooks = [module.register_forward_hook(capture(k)) for k, module in modules.items()]
    try:
        logits, loss = model(x, y)
    finally:
        for hook in hooks:
            hook.remove()

    with torch.no_grad():
        b, t, c = values["start"].shape
        h = model.config.n_head
        q, k, v = [z.view(b, t, h, c // h).transpose(1, 2)
                   for z in values.pop("qkv").chunk(3, dim=-1)]
        scores = (q @ k.transpose(-2, -1)) / (c // h) ** .5
        mask = torch.ones(t, t, dtype=torch.bool).triu(1)
        weights = scores.masked_fill(mask, -torch.inf).softmax(-1)
        joined = (weights @ v).transpose(1, 2).reshape(b, t, c)
        torch.testing.assert_close(block.attn.c_proj(joined), values["attention"])
        torch.testing.assert_close(values["start"] + values["attention"] + values["mlp"],
                                   values["end"])
        values.update(weights=weights, logits=logits.detach())
    return {**{k: z.tolist() for k, z in values.items()}, "loss": loss.item()}, loss


def collect(data):
    text = (data / "input.txt").read_text()
    chars = sorted(set(text))
    ids = np.fromfile(data / "train.bin", dtype=np.uint16)
    width = 8
    windows = torch.tensor(np.stack([ids[i:i+width+1] for i in (0, 15)]), dtype=torch.long)
    for row, i in zip(windows, (0, 15)):
        if "".join(chars[j] for j in row) != text[i:i+width+1]:
            raise ValueError("train.bin 和 input.txt 不一致，請重新執行 prepare.py")
    x, y = windows[:, :-1].contiguous(), windows[:, 1:].contiguous()
    torch.manual_seed(42)
    model = GPT(GPTConfig(vocab_size=len(chars), block_size=width, n_layer=1,
                          n_head=2, n_embd=8, dropout=0.0))
    optimizer = torch.optim.AdamW(model.parameters(), lr=.02)
    frames = []
    for step in range(21):
        optimizer.zero_grad(set_to_none=True)
        if step in (0, 1, 5, 20):
            frame, loss = snapshot(model, x, y)
            frames.append(dict(step=step, **frame))
        else:
            _, loss = model(x, y)
        if step < 20:
            loss.backward()
            optimizer.step()
    model.eval()
    samples = {}
    for temp in (.5, 1, 1.5):
        for top in (1, 5, len(chars)):
            torch.manual_seed(123)
            out = model.generate(x, max_new_tokens=24, temperature=temp, top_k=top)
            samples[f"{temp}/{top}"] = out[:, width:].tolist()
    return dict(chars=chars, windows=windows.tolist(), frames=frames, samples=samples)


if __name__ == "__main__":
    torch.set_num_threads(1)
    payload = collect(ROOT / "data/shakespeare_char")
    enc = tiktoken.get_encoding("gpt2")
    # Ordinary GPT-2 tokens have contiguous IDs. Exclude the special end token.
    payload["ranks"] = [base64.b64encode(enc.decode_single_token_bytes(i)).decode("ascii")
                        for i in range(enc.eot_token)]
    template = (LAB / "lesson.html").read_text()
    for name in ("lesson.css", "tokenizer.js", "first.js"):
        template = template.replace(f"/*{name}*/", (LAB / name).read_text())
    page = template.replace("/*DATA*/null", json.dumps(payload, allow_nan=False).replace("<", r"\u003c"))
    output = LAB / "index.html"
    output.write_text(page)
    print(output)
