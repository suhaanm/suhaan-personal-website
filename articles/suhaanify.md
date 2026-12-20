---
title: Suhaanify, a small model that writes like me
date: 2026-12-20
dek: My AI agents write my messages in the same polished voice as everyone else's. So I fine-tuned a model on what I wrote before ChatGPT, all on my Mac.
doodle: /assets/writing/suhaanify/doodle.svg
tags: [projects, AI]
project: Suhaanify
built: December 2026
role: solo engineer
stack: [Python, MLX, mlx-lm, LoRA, Qwen3.5-2B, scikit-learn, FastAPI, pywebview]
repo: suhaanm/suhaanify
---
My AI agents write my messages and emails, and they all write the same way: polished and upbeat, in full sentences with plenty of commas. It is every assistant's voice, and it is not mine. Suhaanify is the last step before anything goes out in my name. It is a 2-billion-parameter model, fine-tuned on my own writing from before ChatGPT existed, that takes a draft or a one-line brief and returns what I would actually have typed. Preparing the data, training, the checks on every answer and the evaluation all run on my Mac, with ==no API calls at any stage==.

:::pair
![A made-up text message in assistant style: “Hey! Just wanted to let you know that I'm running about 15 minutes late — the tube is delayed. Sorry about that! Feel free to grab a table and I'll be there as soon as I can.”](/assets/writing/suhaanify/before.svg "Before: a made-up draft in assistant style, the first example in the project's README.")
![Four short messages: “Ohh I'm running 15 mins late”, “Tube delayed”, “Sorry”, “Grab a table and I'll come as soon as possible”.](/assets/writing/suhaanify/after.svg "After: what Suhaanify sent back.")
:::

## Writing from before December 2022

The model learns from what I really wrote: messages I sent on iMessage and WhatsApp (from my own handles only), and emails, essays, letters and stories from before December 2022. Anything later that might have had an assistant's help stays out: that is the very voice I wanted to get away from.

So does anything someone else wrote, from handouts to forwarded text, and any line with a phone number, an email address or an ID. Two agents read the old document files and sorted each one into mine, partly mine or not mine, with a reason.^[Only the files sorted as mine or partly mine are used.]

:::sticky
It is every assistant's voice, and it is not mine.
:::

What is left is lopsided: 5,442 pieces, of which 5,328 are bursts of text messages (about 45,000 words), against 52 emails and 62 essay passages.

I wanted my voice, not my typos. So `normalize.py` rewrites texting spellings (u to you, idk to I don't know, dont to don't) but keeps my words, their order and my line breaks. It cleans the training targets, and again everything the model writes, as a safety net.

## Training pairs, made backwards

Nobody has a dataset of “AI draft, then what I'd have written”, so I made one backwards. For every real piece, a larger local model (Gemma 4 26B-A4B for prose, Qwen3.5-4B for texts) wrote what a typical assistant would have produced with the same content, a more formal version, and a one-line brief like “Tell them you're running late”.

Teachers make things up, so a draft was thrown out if it invented numbers or names, ballooned in length, added things my original never mentions, or drifted in meaning. The student then learns two jobs, AI draft to my real text and brief to my real text, and ==the target is always something I really wrote==.

The student is Qwen3.5-2B with a LoRA adapter (rank 16, on every layer), trained with MLX on an M2 Max: 4,258 examples and 1,278 iterations, in about 45 minutes. The first run overfit the scarce emails and essays, which each appeared six times an epoch: their validation loss rose (emails from 2.24 to 2.50, essays from 2.14 to 2.56) while texts kept improving. Now each appears at most twice an epoch, and I pick the checkpoint by the validation loss for each kind of writing, not by one number the long essays dominate.

For running, the base model is quantised to 6 bits, which barely moves the validation loss: 1.387 in bf16, 1.390 at 6 bits.

## Not crashing the Mac

Training kept dying with a Metal error, “Impacting Interactivity”: macOS kills GPU work that runs too long, even with memory to spare. Two pieces ran far too long. One was the Python loop mlx-lm uses in training for Qwen3.5's gated-delta linear attention: a thousand tiny steps for a 1,000-token example, in each of 18 layers. The other was the backward pass through the output layer, one matrix multiply against a vocabulary of 248,320 tokens. `train_patches.py` swaps the loop for MLX's fused `gated_delta_update` kernel, and computes the loss a slice at a time:

```python title="train_patches.py"
# Qwen3.5's vocabulary has 248,320 entries.
# With >= 512 token rows MLX picks a GEMM
# kernel that runs for seconds and macOS
# kills it ("Impacting Interactivity");
# with 256 rows it takes ~0.04 s.
CHUNK_ROWS = 256

for s in range(0, B * T, CHUNK_ROWS):
    logits = head(hf[s:s + CHUNK_ROWS])
    ce = nn.losses.cross_entropy(
        logits, tf[s:s + CHUNK_ROWS]
    ) * mf[s:s + CHUNK_ROWS]
    total = total + ce.astype(mx.float32).sum()
```

Both were checked to give the same loss as before.

An earlier machine-learning job had crashed this Mac, so every heavy step runs under `guard.py`, a watchdog that pauses a job when memory gets tight, stops it if things get worse, and refuses to start a second heavy job alongside the first. MLX's memory is capped too. Over the whole build, the watchdog paused training once, for two seconds, and the Mac never swapped.

## Six tries and some small judges

At run time, Suhaanify is a small harness around the model: it samples six candidates and picks one, using only small models on the same Mac.

Every number and name in the input must survive, and none may be invented; number words count, so “five” matches “5”. Meaning is checked by MiniLM embedding similarity (22 million parameters) and by an NLI model (13 million) that tests whether the input supports everything a candidate says. A character n-gram classifier scores “sounds like me” against “sounds like an assistant”, with points off for AI tells such as em dashes, “delve” and “I hope this email finds you well”, and for leaving out part of a brief or copying a prose draft word for word.

![A draft or brief is sampled into six candidates, which go through local checks: numbers and names survive, the meaning holds (MiniLM and NLI), sounds like me with no AI tells, covers the brief without copying. The best becomes the output. If the best still has a warning, six more are sampled at a lower temperature.](/assets/writing/suhaanify/pipeline.svg "What happens to every draft, all on the same Mac.")

Both checking models run in MLX, through a small reimplementation of BERT, so running it needs no PyTorch. Given a brief instead of a draft, it first writes one with the adapter switched off, since the stock model is better at long-form content, and then rewrites it with the adapter on.

## What the detectors say

The evaluation uses only writing the model never saw: 130 held-out pieces of my real writing, AI-written drafts of them, and 36 fresh drafts I made up in assistant style. Three open detectors and one zero-shot test judged them, all on my Mac.^[The zero-shot test is Binoculars-style: two small models, Qwen3.5-0.8B base and instruct, together measure how predictable the text is. Its threshold is set so that 5% of my real writing is flagged.]

![A bar chart of the share flagged as AI-written. Fakespot: my real writing 7%, AI drafts 60%, Suhaanify 11%. Hello-SimpleAI: 0%, 29%, 1%. Binoculars-style: 5%, 30%, 9%. Emails and essays only, fakespot: 20%, 81%, 42%; Binoculars-style: 10%, 50%, 15%.](/assets/writing/suhaanify/detectors.svg "How often each detector calls a group AI-written. Every value is from eval/REPORT.md in the repository.")

Across everything, fakespot flags 60% of the AI drafts, 11% of the rewrites and 7% of my real writing; the Binoculars-style test goes from 30% to 9%, against 5% for mine.^[A fourth detector, desklib's DeBERTa model, flags 75% of my real pre-2022 writing as AI-written, so I don't rely on it.] The style moves too: 11 words per line instead of 17, and 0.8 commas per 100 words instead of 5.8. Mine are 8.6 and 0.6. I was never, it turns out, a comma person.

It keeps the meaning. Outputs average 0.91 cosine similarity to their input, and where a real version exists, they are closer to what I actually wrote (0.90) than the AI draft was (0.86). And it sounds like me, not just like a person: a classifier trained to tell my texts from my friends' (AUC 0.86) gives the outputs a mean P(me) of 0.69, against 0.71 for my real texts and 0.29 for my friends'.

Emails and essays are the hard part. They start far more AI-like (81% flagged by fakespot) and end at 42%, against 20% for my real prose: much better, but still about twice as often. Short, plain drafts work best.

A smaller Qwen3.5-0.8B on the same data slipped past fakespot very slightly more often (10.8% flagged against 12.0% for the 2B, in the same run), but made clearly more mistakes, like an email written to me instead of from me. So the 2B is the default. These are open detectors, and a snapshot: commercial ones differ and change over time, so none of this is a guarantee.

## Where it stands

Suhaanify is at version 1.0.0, installed on my Mac as a command-line tool, a local server with an OpenAI-compatible endpoint, and a small desktop app. My agents call the CLI with `--json`, and a SKILL.md tells coding agents when to use it.

:::numbers
- **1.6 GB** of model files on disk
- **2.7 GB** of memory while it runs
- **~1 s** for a text message, with the server warm
:::

The code is public, under the MIT licence. My messages, the trained adapter and the style classifier are not, because they were trained on private conversations and can contain fragments of them. Anyone with an Apple Silicon Mac (32 GB recommended) can train their own from the README.

It has limits. Dates and times can slip: in one test, “move our Thursday meeting to Friday at 2pm” came out as “move the Thursday meeting at 2pm to Friday”, and the checks catch a dropped or invented number, not a time that moves to another day. A thin brief gets filled in with generic details. And it writes the way I wrote at school, ~~typos~~ old habits included, so it can open an email with “Respected Professor”. Which, to be fair, is exactly what I asked for.
