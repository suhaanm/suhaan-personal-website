---
title: A specimen page
date: 2026-01-01
dek: Every piece the writing pages can draw, on one page, so tools/test_writing.py can check them. Never deployed.
doodle: /assets/writing/specimen/flow.svg
tags: [test fixture]
project: The notebook
built: 2026
stack: [HTML, CSS, Python]
repo: suhaanm/suhaan-personal-website
site: https://suhaanmobhani.com
---

This page exists only for the tests. It is built into a throwaway copy of the site by `tools/test_writing.py --with tools/fixtures`, and it uses every piece an article can use: a note in the margin,^[A note, which sits in the margin on a wide screen and opens under its line on a phone.] a ==highlighted phrase== and a ~~crossed~~ corrected word.

## Notes and highlights

A second paragraph, with a second note^[Notes can hold *italics*, `code` and [links](/article).] and some ordinary text to wrap across a few lines, so the margin has something to sit beside. The quick brown fox jumps over the lazy dog, 0123456789 times.

:::sticky
A sticky note in the margin: a line worth pulling out.
:::

:::numbers
- **31** checks on the landing page
- **4** styles of the typeface
- **3** versions of every letter
:::

## Pictures

![A hand-drawn diagram: a question goes to the harness, which calls a model](/assets/writing/specimen/flow.svg "A figure drawn by tools/make_figure.py."){.wide}

![The share image of the site](/assets/brand/og-image.jpg "A screenshot, taped in."){.shot}

:::pair
![The share image again](/assets/brand/og-image.jpg "One of a pair."){.shot}
![The figure again](/assets/writing/specimen/flow.svg "The other.")
:::

![The touch icon](/assets/brand/apple-touch-icon.png "A phone-sized screenshot."){.shot .phone}

## Code and steps

```js title="example.js"
// a comment, and a 'string'
const answer = 42;
```

:::steps
1. Post the project to the inbox.
2. A session reads the repository and writes the article.
3. Suhaan reads it and says publish.
:::

:::try
**Want to try it?**

A card that sends the reader to the thing itself.

[try it](/play/monopoly-bot)
:::

That is everything.
