# Speaker cue notes

Speaker notes with a talk clock, made for an iPad. It shows your script one slide at a time, tells you when to move on, and tells you which slides to skip when you run late.

**Use it:** https://sumimatyen.github.io/speaker-cue-notes/

Your slides stay on the projector or laptop. This page only holds your notes. It works in any modern browser, with nothing to install and no account.

The page is in English and Traditional Chinese. It follows your browser's language, and you can change it in Settings. Settings also has themes: Auto follows your device, Paper is a warm light page, Stage is dark for a dim room, and Contrast is black on white with a blue cue.

頁面有中文介面，會跟著瀏覽器的語言顯示，也可以在「設定」裡切換。講稿格式的中文說明在[這裡](https://sumimatyen.github.io/speaker-cue-notes/#format)。

## Quick start

1. Open the page and tap **Script**.
2. Paste your script, or open a `.md` or `.txt` file, then tap **Save as a new script**.
3. Set your slot length in **Settings**.
4. Tap **Start**. Tap the same big button to go to the next slide.

To see the cues without waiting, use **Settings → Preview at 10× speed**.

## Cues

| Cue | What it means |
|---|---|
| Button fills up | This slide's time is running out |
| Button lights up (pink, red or blue, depending on the theme), one ping | Move on |
| Button flips colour, two pings | Skip the slide it names |
| "Short version" line, two pings | Give the short version of this slide |

Arrow keys, Page Up/Down, Space and Enter also change slides, so a Bluetooth clicker that sends those keys should work.

## Long slides

Text shrinks to fit the screen when it can. When it can't, it stays large and scrolls by itself in time with the cue. Hold a finger on the text to stop it, or scroll by hand and it carries on from there. The button under the text turns auto-scroll off.

## Script format

This guide is also on the page: [script format](https://sumimatyen.github.io/speaker-cue-notes/#format).

```
# Talk title

Notes to yourself go here. The page ignores them.

---

**[0:00] p.1 Title**
What you say on this slide.

**[0:30] p.2 Background** **[TRIM 2 — one example only]**
More to say. *[Point at the left column.]*
[Only if asked: the longer reason.]

**[1:45] p.3–4 Extra data** **[CUT 1 — hide slide]**
*[Read two lines from the screen.]*

**[2:15] p.5 References** — leave up for questions.
```

### Slide lines

| Write | What it does |
|---|---|
| `**[1:45] p.3 Title**` | Starts a slide. The time is when it begins, counted from the start of the talk. Each page number appears once. |
| `p.3–4` | One set of notes for two pages |
| `** — leave up` | Words after the closing `**` show as a direction, not as speech |
| `---` or a heading | Ends the slide above. Anything after it is ignored until the next slide line. |

### Running late

| Write | What it does |
|---|---|
| `**[CUT 1 — why]**` | This slide can be skipped |
| `**[TRIM 2 — what to keep]**` | This slide can be shortened. The words after the dash show on stage, so write what to keep. |
| `**[KEEP — why]**` | A note to yourself. It changes nothing. |

Put the tag on the slide line. Number cuts and short versions together in one list: 1 is dropped first, and no number is used twice.

### Inside the notes

| Write | What it does |
|---|---|
| `*[Point at the chart.]*` | Stage direction, not counted as speech. Use one on any slide where you read from the screen. |
| `[Only if asked: …]` | An aside, shown small and not counted |
| `*word*`, `**word**` | Stress and bold |
| New line | New paragraph |

Don't put square brackets around words you will say.

## How time is worked out

**Settings → Slide times from** has three choices:

- **Length:** words at your speaking rate (125 a minute to start with), plus 2 seconds a slide. Chinese and Japanese count at 4.5 characters a second, and each digit in a number counts as a word. A slide with a stage direction gets at least its written time, or 30 seconds without one. A short version saves a third.
- **Script:** the gaps between the times you wrote.
- **Last run:** how long you really took last time.

Times in the script are optional, but use them on every slide or on none.

## Where your scripts are kept

In your browser, on your device. They are never uploaded. Clearing the site's data removes them, and Safari can clear them after about a week without a visit, so keep your own copy.

## Changing the code

Everything is in `index.html`, with no build step. The script it opens with is a sample, in the `<script type="text/plain" id="sample">` block near the bottom.
