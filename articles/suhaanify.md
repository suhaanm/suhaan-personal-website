---
title: "Suhaanify: a small model that writes like me"
date: 2026-12-20
dek: A 2B model, fine-tuned on what I wrote before ChatGPT, that rewrites my agents' drafts in my own voice and runs entirely on my Mac.
doodle: /assets/writing/suhaanify/doodle.svg
tags: [projects, AI]
project: Suhaanify
built: December 2026
role: solo engineer
stack: [Python, MLX, mlx-lm, LoRA, Qwen3.5-2B, scikit-learn, FastAPI, pywebview]
repo: suhaanm/suhaanify
---
My AI agents write my messages and emails, and they all write in the same polished assistant voice as everyone else's, in full sentences with plenty of commas and the odd exclamation mark. I wanted a last step before anything goes out in my name, one that takes a draft and returns what I would actually have typed.

The best record of how I write is my own messages, emails and school writing, but only the ones from before December 2022, before ChatGPT could have helped with any of it. That writing is private, so I wanted to see how far I could get with a small model running entirely on my own laptop.

Suhaanify is the result. It's Qwen3.5-2B, a small open model, with a LoRA adapter (a small set of extra weights trained on top of the model) learned from my pre-ChatGPT writing. It takes a draft, or a one-line brief, and rewrites it the way I would have written it. Preparing the data, training, the checks it runs on every answer and the evaluation all happen on my Mac, with no API calls at any stage.

Here's the first example from the project's README, a made-up draft in assistant style and what Suhaanify sent back.

:::pair
![A made-up text message in assistant style: “Hey! Just wanted to let you know that I'm running about 15 minutes late — the tube is delayed. Sorry about that! Feel free to grab a table and I'll be there as soon as I can.”](/assets/writing/suhaanify/before.svg "The draft, a made-up example from the README.")
![Four short messages: “Ohh I'm running 15 mins late”, “Tube delayed”, “Sorry”, “Grab a table and I'll come as soon as possible”.](/assets/writing/suhaanify/after.svg "What Suhaanify sent back.")
:::

In this post I go over how the training data was collected, how the model was trained, how it picks an answer at run time, and how often AI detectors flag what it writes.

## An overview of how Suhaanify works

Suhaanify has two halves: training, which happened once, and a small AI harness that runs on every draft. For training, my writing from before December 2022 is cleaned up, a larger local model writes an assistant-style version of every piece, and Qwen3.5-2B is fine-tuned to turn those drafts back into my real text. At run time, the fine-tuned model writes six candidate rewrites of a draft, and small local checks pick the one that keeps the meaning and sounds most like me.

![Training, once: my writing is cleaned up, a teacher model writes AI drafts and briefs of it, and Qwen3.5-2B is fine-tuned. Every draft: the model writes six candidates and local checks pick one.](/assets/writing/suhaanify/overview.svg)

Each of these steps gets its own section below.

## Collecting writing from before ChatGPT

The first step was gathering text that I had definitely written myself. That means my sent iMessage and WhatsApp messages, only from my own handles, and emails, essays, letters and stories from before December 2022. Later messages that might have had help from an assistant stay out.

Anything someone else wrote is excluded, from handouts and statements drafted by other people to pasted or forwarded text and other people's messages on a shared device, and so is any line with a phone number, an email address or an ID. For the old document files, two agents sorted each one into mine, partly mine or not mine, giving a reason, and only the first two groups are used.

What's left is 5,442 pieces. Of those, 5,328 are bursts of text messages, about 45,000 words in all, against only 52 emails and 62 essay passages. That imbalance comes back during training.

I wanted the model to learn my voice without my typos, so `normalize.py` rewrites texting spellings before training. It turns u into you, idk into I don't know and dont into don't, but keeps my words, their order and my line breaks. The same function runs again on everything the model writes, as a safety net.

## Making training pairs backwards

No dataset pairs AI drafts with the way I would have written them, so I made one backwards, starting from what I really wrote. For every real piece, a larger model running locally (Gemma 4 26B-A4B for prose and Qwen3.5-4B for texts) wrote what a typical assistant would have produced with the same content, a more formal version, and a one-line brief like “Tell them you're running late”.

A teacher model can add things that were never in the original, so every draft was checked before it was used. Drafts were thrown out if they invented numbers or names, grew much longer than the original, brought in content the original never mentions, or drifted in meaning, measured by MiniLM embedding similarity against a threshold for each kind of writing.

The model then learns two tasks, rewriting an AI draft into my real text and writing my real text from a brief. Either way, the target is always something I actually wrote.

## Fine-tuning a 2B model on a laptop

The model being trained is Qwen3.5-2B. Rather than changing all of its weights, I trained a LoRA adapter of rank 16 on every layer, using MLX, Apple's machine-learning framework, on an M2 Max. Training used 4,258 examples over 1,278 iterations and took about 45 minutes.

The first run overfit the emails and essays, because there were so few of them. Each one appeared six times an epoch, and their validation loss rose from 2.24 to 2.50 for emails and from 2.14 to 2.56 for essays, while texts kept improving. In the second run, each email or essay appears at most twice an epoch. I also pick the checkpoint by the validation loss for each kind of writing separately, because a single combined number is dominated by the long essays.

For running, the base model is quantised to 6 bits, which shrinks it while barely changing the validation loss (1.387 at full bf16 precision against 1.390 at 6 bits). The adapter is kept separate from the base model, which lets the harness switch it off when it needs the stock model.

## Picking the best of six rewrites

One sample from a small model isn't always its best answer, so at run time Suhaanify samples six candidate rewrites and scores each one with small models that also run on the Mac.

The first check is a hard rule. Every number and name in the input has to survive, and nothing new can be invented. Number words count, so “five” matches “5”. The second check is meaning. MiniLM, a 22-million-parameter embedding model, measures how close each candidate is to the input, and a 13-million-parameter NLI model (natural language inference, which judges whether one text supports another) checks that the input supports everything the candidate says.

The third check is style. A character n-gram classifier scores how much each candidate sounds like me rather than an assistant, and candidates lose points for typical AI phrasing, such as em dashes or “I hope this email finds you well”. They also lose points for leaving out part of a brief, or for copying a prose draft word for word. If the best candidate still has a warning, such as a missing number, Suhaanify samples six more at a lower temperature and picks again.

![A draft or brief becomes six candidates, local checks on numbers, names, meaning, style and coverage pick the best, and a warning brings six more at a lower temperature.](/assets/writing/suhaanify/pipeline.svg)

Both checking models run in MLX through a small reimplementation of BERT, so the runtime doesn't need PyTorch. The same harness handles briefs. With `--write`, the stock model first drafts from the brief with the adapter switched off, since it's better at long-form content, and then the adapter rewrites that draft in my voice.

## How often AI detectors flag it

To see whether it works, I evaluated it only on writing the model never saw. That's 130 held-out pieces of my real writing, AI-written drafts of them, and 36 new drafts I made up in typical assistant style. Each group went through open AI detectors from fakespot and Hello-SimpleAI and a Binoculars-style zero-shot test, which uses two small Qwen3.5-0.8B models to measure how predictable a text is. Its threshold is set so that 5% of my real writing is flagged. All of the scoring ran locally.

![A bar chart of the share flagged as AI-written. Fakespot: my real writing 7%, AI drafts 60%, Suhaanify 11%. Hello-SimpleAI: 0%, 29%, 1%. Binoculars-style: 5%, 30%, 9%. Emails and essays only, fakespot: 20%, 81%, 42%. Binoculars-style: 10%, 50%, 15%.](/assets/writing/suhaanify/detectors.svg "Every value is from eval/REPORT.md in the repository.")

Across all the writing, fakespot flags 60% of the AI drafts, 11% of Suhaanify's rewrites and 7% of my real writing. Hello-SimpleAI's detector goes from 29% to 1%, with 0% for mine, and the Binoculars-style test goes from 30% to 9%, against 5% for mine. Picking from six candidates helps here. With a single sample instead, fakespot flags 13% of the rewrites and the Binoculars-style test 15%.

Emails and essays are harder. Their AI drafts start out far more AI-like, with 81% flagged by fakespot, and the rewrites bring that down to 42%, which is still about twice the 20% for my real prose. Short, plain drafts work best, and long, polished AI essays keep some of their structure.

I also trained the smaller Qwen3.5-0.8B on the same data. It slipped past fakespot very slightly more often (10.8% flagged against 12.0% for the 2B in the same comparison run), but its outputs had clearly more mistakes when I read them, such as doubled greetings and an email written to me instead of from me, so the 2B stays the default.

These are open detectors at one point in time. Commercial detectors differ and change, so none of this is a guarantee.

## Keeping the meaning, and sounding like me

A rewrite that gets past a detector is no use if it changes what I meant. Suhaanify's outputs average 0.91 cosine similarity to their input. Where a real version exists, they're closer to what I actually wrote (0.90) than the AI draft was (0.86), and an NLI model rates the input as supporting the output with a mean probability of 0.93.

The style moves towards mine as well. The rewrites average 11 words per line, against 17 for the AI drafts and 8.6 for my real writing, and 0.8 commas per 100 words, against 5.8 and 0.6.

To check that it sounds like me in particular, I trained a character n-gram classifier to tell my texts from my friends' texts, and it scores an AUC of 0.86 on held-out data. It gives Suhaanify's rewrites a mean probability of being mine of 0.69, against 0.71 for my real texts and 0.29 for my friends'.

## Using it

Suhaanify is at version 1.0.0, installed on my Mac as a command-line tool, a local server with an OpenAI-compatible endpoint, and a small desktop app. My agents call the command-line tool, which can return the output with its warnings and scores as JSON, and a SKILL.md file tells coding agents when to use it.

:::numbers
- **1.6 GB** of model files on disk
- **2.7 GB** of memory while it runs
- **1 s** or so to rewrite a text, with the server warm
:::

An email or an essay paragraph takes 2 to 3 seconds, and writing a paragraph from a brief takes about 10. The code is public under the MIT licence, and anyone with an Apple Silicon Mac (32 GB recommended) can train their own from the README. My messages, the trained adapter and the style classifier aren't published, because they were trained on private conversations and can contain fragments of them.

## Limits

- **Dates and times can slip.** In one test, “move our Thursday meeting to Friday at 2pm” came out as “move the Thursday meeting at 2pm to Friday”, and the checks catch a dropped or invented number, not a time that moves to another day.
- **Thin briefs get generic details.** Anything a brief doesn't say may be filled in generically, so every fact has to be in it.
- **It's for plain prose.** Links, code and exact quotes should stay out of the input.
- **It writes the way I wrote at school.** That includes my old email habits, like opening with “Respected Professor”.

## Links

- [The code on GitHub](https://github.com/suhaanm/suhaanify), under the MIT licence.
- [The evaluation report](https://github.com/suhaanm/suhaanify/blob/main/eval/REPORT.md), with every table and the outputs for all 36 made-up drafts.
- [Training your own](https://github.com/suhaanm/suhaanify#train-it-on-your-own-writing), step by step in the README.
