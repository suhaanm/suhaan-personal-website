# How a project article reads

Every project article on suhaanmobhani.com follows one model, chosen by Suhaan (December 2026):
**https://www.sahilmahendrakar.com/writings/opendive** (Sahil Mahendrakar's write-up of OpenDive). Open it in a browser
and read it end to end before you write, for its shape and its flow. Never copy its sentences or its headings.

This file binds every article, alongside the ground rules in `CLAUDE.md` (facts only, British English, and so on).
The three local drafts in `articles/_reference/` still show the notebook's pieces in use, but where their voice
differs from this file (dry asides, pull quotes, highlights), this file wins.

## The shape

1. **Title**: the project's name, a colon, then what it is in plain words (for example `Tutix: an AI tutor you can
   phone`). **Dek**: one sentence saying what it does and the one thing that makes it different. Keep the dek under
   about 150 characters, or it runs into the share image's rule.
2. **Opening** (no heading, three or four short paragraphs). Start from where Suhaan was: what he was doing or had
   built, and the problem he kept running into. Then what already existed and why it did not fit, and what he set out
   to try. Then a sentence of the form "<Name> is the result." followed by what it is and one concrete example of it
   working. End the opening with that example shown: a demo, a screenshot or a before-and-after.
3. **What is different** (optional). Only when there is a real contrast with a source: how this is usually done, then
   how this project does it, naming its parts and their sizes. Close the opening part of the article with a sentence
   or two saying what the rest of the post covers.
4. **An overview of how it works**. One paragraph that walks through the whole system from start to finish, in order,
   then a diagram of it. Say that each step gets its own section.
5. **One section per stage, in the order the data flows.** Headings are plain phrases that say what the step does
   (in the manner of "Reading the screen quickly", not "Perception layer"). In each: what the step has to do, what was
   chosen and why, the numbers that show it works (sizes, times, accuracy, each with its unit), the trade-off that
   was accepted, and how it hands on to the next step. Use `###` sub-sections only when a step has two distinct parts.
6. **Results**, when there are measured ones: what was measured, on what, against what; the numbers; a chart; then
   what they mean, including where it falls short.
7. **The end**: "Next steps" only if the record or the repository says what comes next (never invent plans), or
   "Limits" when the known limits matter more; then "Links" (try it, the code, the models, the report). No summary
   paragraph and no closing line.

About 1,000 to 1,800 words, in six to nine `##` sections. Paragraphs of roughly 30 to 90 words, one idea each.

## Voice and flow

- First person, plain and direct, as if explaining the project to a sharp friend at a whiteboard: what it does, why,
  then the number that backs it up.
- Short and medium sentences, simple syntax, active voice. Contractions are fine.
- Carry the reader. Each paragraph should follow from the one before, through sequence, cause or contrast ("Once the
  model has six candidates, ...", "Instead, ...", "This means ...", "By default, ..."). The first sentence of each
  section says what the section is about. A reader who only reads first sentences should still follow the story.
- Numbers go inline with their units and with what they mean ("about 3 ms per word", "0.94 seconds for a text").
- Trade-offs are stated plainly ("The trade-off is ..., which is fine because ...").
- Limits are stated in the same calm tone as the wins.
- Explain the terms a general technical reader may not know (LoRA, NLI, quantisation) in a clause, the first time.

## What makes prose read as machine-written (avoid all of it)

- **Dashes.** No em dashes or en dashes, and no `--` or `---` in the text (the build turns them into dashes and then
  stops). Use a full stop, a comma or brackets. Ranges are words: "2 to 3 seconds". `tools/build_articles.py`
  refuses to build an article with a dash in its prose.
- **Semicolons and colons.** No semicolons. Colons only before a list, or in the title.
- **Set pieces.** No "not just X, but Y", no "X, not Y" reversals, no "It's not X. It's Y.", no groups of three for
  rhythm, no fragments for effect, no rhetorical questions.
- **Flourishes.** No aphorisms, quotable one-liners, dry asides, winks to the reader or a closing zinger. If something
  is funny, the facts make it funny.
- **Filler and hype.** None of: revolutionary, seamless, cutting-edge, leverage, delve, robust, game-changer,
  landscape, testament, crucial, ultimately, in short, it turns out, here's the thing. (The build warns about these.)
- **Scare quotes.** Quotation marks only for real quotes, message text and words on a screen.
- Read the draft aloud. Any sentence that sounds like an announcement or a slogan becomes an explanation.

## The notebook's extras

The model article has no footnotes, highlights or pull quotes, so most project articles should have none either.

- **Figures** carry the article. Aim for one for every two sections: the demo or before-and-after, an overview
  diagram, and one or two for the steps or results. Put each one directly after the paragraph it illustrates. A
  figure should label itself; add a caption only to name a source (every chart says where its numbers come from) or
  to say what the figure cannot. Use `:::pair` for a before and after. Keep diagrams about 800 px wide with 26 to 30 px
  labels, so they still read on a phone, and look at them at 390 px.
- **Lists** only for parallel items (requirements, options, next steps, limits, links). Each item is a bold lead and
  one sentence.
- **Margin notes** (`^[...]`): none, or one or two for a true aside such as a definition or a source.
- **No** `:::sticky` pull quote, no `~~crossed-out~~` joke and no `==highlight==` unless Suhaan asks for one.
- **Code**: only when the code itself is the point. Most project articles need none.
- `:::numbers` suits a project's footprint or headline results, when every number has a source.

## Keep or cut a section

A section earns its place only if it tells the reader something about the project itself: what it does, how it
works, a design decision, its results, its limits, or where to get it. Cut anything about the build environment, the
tooling, or the process of making it, and anything that would read the same in an article about another project. A
hard problem gets a section only when solving it changed how the product works.

Example: the first Suhaanify draft had a section called "Not crashing the Mac", about macOS killing long GPU kernels
during training and a memory watchdog. It was true and well sourced, but it was about the laptop, not the model, so
it was cut. When you are unsure, cut the section and read the article again. If nothing is missing, leave it out.

## Before you hand it over

- The shape above, in order, with nothing invented to fill a slot.
- Every number traced to the record or the repository.
- Read it top to bottom once only for flow: does each paragraph follow from the last?
- Search the Markdown for `;`, ` - `, "not just" and "not only". The build stops on dashes and warns about the hype
  words above.
- Look at every figure at 1440 and 390 px.
