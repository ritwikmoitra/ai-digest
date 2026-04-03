---
name: ai-digest
description: >
  Comprehensive AI news digest skill with three modes: (A) Create Digest — scrapes YouTube channels,
  Gmail newsletters, and curated AI blogs from the last 7 days, then writes a formatted Google Doc
  saved to Drive and logs it in a tracking GSheet; (B) Profile Synthesis — matches digest articles
  to Ritwik's skill gaps for AI PM roles at MAANG/Anthropic/Google/Perplexity; (C) Brainstorm Ideas
  — synthesises the full digest repository into original B2C AI product ideas. Always use this skill
  when the user says "create digest", "run ai digest", "profile synthesis", "brainstorm ideas from
  digest", "add source to digest", or any variant of wanting an AI news roundup, newsletter summary,
  or product idea generation from AI trends. Never attempt this workflow without following this
  skill's structured steps — the multi-source orchestration, date filtering, and Google Doc
  formatting all require careful sequencing.
---

# AI Digest Skill

## Overview

Three callable capabilities — invoke whichever the user requests:

| Capability | Trigger phrases |
|---|---|
| **A. Create Digest** | "create digest", "run digest", "generate this week's AI update" |
| **B. Profile Synthesis** | "profile synthesis", "what should I read for my career", "skill gap articles" |
| **C. Brainstorm Ideas** | "brainstorm ideas", "product ideas from digest", "what B2C AI products can I build" |

Read `references/sources.md` at the start of every run — it is the single source of truth for all
configurable source lists (YouTube channels, Gmail newsletter senders, blog URLs).

---

## Capability A: Create Digest

### Goal
Pull the last 7 rolling days of AI content from three source categories, collate into a clean
list (title + date + link), write a professionally formatted Google Doc, save it to the Drive
repository, and log the run in the tracking GSheet.

### Step 1 — Determine the date window
```
cutoff_date = today - 7 days
Run date label = "Week of {cutoff_date} → {today}"
```

### Step 2 — Fetch YouTube videos (Category: YouTube)

Use **Claude in Chrome as the primary method** — it renders JavaScript-heavy pages that
WebFetch/RSS cannot access reliably. Fall back to RSS only if Chrome is unavailable.

#### Method A: Claude in Chrome (primary)

For each channel in `sources.md → YOUTUBE_CHANNELS`:

1. Use `mcp__Claude_in_Chrome__navigate` to open the channel's Handle URL
   (e.g., `https://www.youtube.com/@growproduct/videos`).
2. Wait for the page to load, then call `mcp__Claude_in_Chrome__get_page_text` or
   `mcp__Claude_in_Chrome__read_page` to extract the rendered content.
3. Parse the video list from the rendered HTML: look for video titles, upload dates
   (e.g., "3 days ago", "1 week ago" — convert relative dates to absolute), and video URLs.
4. Filter to videos uploaded ≥ cutoff_date (treat "X days ago" arithmetically).
5. **Resolve unknown Channel IDs**: if a channel has `RESOLVE_VIA_CHROME` as its Channel ID,
   call `mcp__Claude_in_Chrome__javascript_tool` with
   `document.querySelector('meta[itemprop="channelId"]')?.content` or search the page source
   for `"channelId"` to extract the UC... value. Update sources.md with the resolved ID.

#### Method B: RSS feed (fallback when Chrome unavailable)

For each channel with a known Channel ID:
- Fetch `https://www.youtube.com/feeds/videos.xml?channel_id={CHANNEL_ID}` via WebFetch.
- Parse XML: `<title>`, `<published>`, `<link rel="alternate" href="...">`.
- Filter entries where `<published>` ≥ cutoff_date.

#### For each qualifying video, collect:
- `title`, `url` (`https://www.youtube.com/watch?v={video_id}`), `published_date`, `channel_name`

#### Optional transcript summary (only when user asks for "deep digest" or "with summaries"):
- Method A: Use Chrome — navigate to the video, click the `...` menu → "Show transcript",
  then `get_page_text` to extract the transcript text. Summarise to ≤3 sentences.
- Method B: `pip install youtube-transcript-api --break-system-packages -q` then Python to
  fetch via `YouTubeTranscriptApi.get_transcript(video_id)`. Summarise to ≤3 sentences.

### Step 3 — Fetch Gmail newsletters (Category: Inbox)

The inbox sweep is **purely keyword-driven** — no sender allowlist is used. Any email in the
last 7 days whose subject line or body matches any keyword from the glossary is captured.

**Build the search query dynamically from `sources.md → GMAIL_KEYWORD_GLOSSARY`:**

1. Read the full keyword list from sources.md.
2. Construct a Gmail search string. Gmail has a query character limit (~500 chars), so split
   the keywords into batches of ~25 terms and run multiple searches, then merge results.
   Each batch query format:
   ```
   after:{YYYY/MM/DD} ({kw1} OR {kw2} OR {kw3} ... OR {kw25})
   ```
3. Call **Zapier:gmail_find_email** once per batch with `max_results: 50`.
4. Merge all results and **de-duplicate by message ID** (the same email may match multiple
   batches).
5. Apply a **relevance filter**: if an email's subject line contains zero glossary keywords
   but only matched in the body on a very generic term (e.g., "AI" appears in a footer),
   skip it. Use judgment: the email's primary topic should be AI/GenAI-related.

**For each qualifying email, collect:**
- `title` = subject line (strip reply/forward prefixes like "Re:", "Fwd:")
- `sender_name` = the "From" display name (not raw email address)
- `published_date` = email received date (format as DD Mon YYYY)
- `url` — extract using this **priority chain**:

  **Priority 1 — Extract the canonical article/post URL from the email body:**
  Look in the email body text/HTML for these patterns (in order of preference):
  - Links labelled "Read more", "Read the full article", "Read online", "View in browser",
    "Open in browser", "Continue reading", "See more", or similar CTAs
  - The first prominent hyperlink in the email body that points to an external domain
    (not tracking links, not unsubscribe, not the sender's own homepage root)
  - URLs from `<a href>` tags where the anchor text is the article title or a close match
  - Exclude: unsubscribe links, tracking pixels, `mailto:` links, generic homepage URLs
    (e.g., `https://substack.com` with no path), and link-shortener URLs if unresolvable

  **Priority 2 — Direct link to the exact email message:**
  `https://mail.google.com/mail/u/0/#all/{message_id}`
  Use `message_id` (not `thread_id`) for precision — this opens the exact email, not the thread.

  **Priority 3 — Last resort (only if message_id unavailable):**
  `https://mail.google.com/mail/u/0/#search/rfc822msgid:{encoded_subject}` — omit the link
  entirely from the Doc and note "Gmail — open inbox to read".

### Step 4 — Fetch blog articles (Category: Blog)

Use **Claude in Chrome as the primary method** — most AI company blogs (OpenAI, Google,
Perplexity) are JavaScript-rendered and blocked by WebFetch egress restrictions. Chrome
renders them correctly and bypasses both issues.

#### Method A: Claude in Chrome (primary)

Launch blog fetches **in parallel across multiple Chrome tabs** to save time:

1. For each blog in `sources.md → BLOG_SOURCES`, use `mcp__Claude_in_Chrome__tabs_create_mcp`
   to open a new tab, then `mcp__Claude_in_Chrome__navigate` to load the listing page URL.
2. Once loaded, call `mcp__Claude_in_Chrome__read_page` or `mcp__Claude_in_Chrome__get_page_text`
   to extract the rendered article list.
3. Parse: article titles, publication dates (convert relative dates like "3 days ago"
   to absolute), and article URLs (ensure absolute, prepend domain if relative).
4. Filter to articles published ≥ cutoff_date. If dates are absent, include the 3 most
   recent articles and flag as "date unverified".
5. Close the tab after extraction with `mcp__Claude_in_Chrome__tabs_close_mcp`.

#### Method B: WebFetch (fallback when Chrome unavailable)

- Attempt WebFetch on each blog URL.
- Parse HTML for article titles (`<h2>`, `<h3>`, `<article>`), dates (`<time>`, `datetime`
  attributes), and article links.
- If WebFetch is egress-blocked, log as "⚠️ {source_name} — fetch failed" and continue.

#### Collect per article:
- `title`, `url` (absolute, verified), `published_date` (DD Mon YYYY), `source_name`

> **Robustness rule**: a failed source is logged and skipped — never abort the full digest.
> Chrome tab failures fall back to WebFetch; WebFetch failures are logged as errors.

### Step 5 — Collate and de-duplicate

Merge all three lists. Remove any item where title + url are exact duplicates.
Sort within each category by `published_date` descending (newest first).

### Step 6 — Create the Google Doc

Use **Zapier:google_docs_create_document_from_text** to create the doc, then apply formatting
with **Zapier:google_docs_format_text** as needed. Follow the exact structure in
`references/doc_format.md`.

Doc title format: `AI Digest | {cutoff_date DD Mon} – {today DD Mon YYYY}`

After creation, capture the Google Doc URL from the API response.

### Step 7 — Move doc to Drive repository folder

Use **Zapier:google_drive_move_file** with:
```
file_id = <doc ID from step 6>
folder_id = "1e6Ye8gaNf_Gsu6JL350v_pDwRMxJl-_Q"
```

### Step 8 — Log the run in GSheet

Use **Zapier:google_sheets_create_spreadsheet_row** with:
```
spreadsheet_id = "1enVDJQAtqHeSukxgnqSHDxU4TPPSPJVQ7CD3wAYl-xI"
worksheet = "Sheet1"
```
First call **Zapier:google_sheets_get_data_range** with range `A1:Z1` to read headers, then
map data accordingly. Standard fields to log:

| Column (likely header) | Value |
|---|---|
| Date / Timestamp | Today's datetime |
| Digest Period | "{cutoff_date} → {today}" |
| Google Doc Link | URL from step 6 |
| YouTube Count | # of YouTube items |
| Newsletter Count | # of inbox items |
| Blog Count | # of blog items |
| Total Items | sum of all |
| Status | "Complete" or "Partial (N sources failed)" |

### Step 9 — Confirm to user

Report:
```
✅ Digest created: {N} items across {YouTube_count} videos, {inbox_count} newsletters, {blog_count} blog posts
📄 Google Doc: {doc_url}
📊 Logged in tracker: {gsheet_url}
```

---

## Capability B: Profile Synthesis

### Goal
Given Ritwik's baseline resume (Analytics Manager / transitioning to AI PM), scan the current
digest repository and call out the most strategically relevant articles for bridging the gap
to an **AI PM role at MAANG or core AI companies** (Anthropic, Google DeepMind, Perplexity,
OpenAI).

### Ritwik's Profile Summary (from baseline resume)
- **Current role**: Analytics Manager, Ninjacart — product analytics, experimentation, A/B
  testing, stakeholder alignment, ETL pipelines
- **Education**: MBA, IIM Indore; B.E. Mechanical
- **Key strengths**: Data-driven product decisions, funnel analytics, experimentation,
  Python/SQL, cross-functional collaboration
- **Gap areas for AI PM**: LLM product design & evaluation, AI safety/alignment awareness,
  model capability benchmarking, prompt engineering for products, AI agent architectures,
  enterprise AI adoption patterns, competitive AI landscape

### Steps

1. **Retrieve recent digests** — call **Zapier:google_sheets_get_many_spreadsheet_rows_advanced**
   on the tracker GSheet to get the last 4–8 digest doc links. Then use
   **Zapier:google_docs_get_document_content** to read 2–3 most recent docs (balance
   comprehensiveness with speed).

2. **Score each article** against Ritwik's gap areas using this rubric:
   - 🔴 HIGH relevance: directly teaches LLM/AI product craft, AI PM skills, or covers
     a specific company's AI product direction (Anthropic, Google, OpenAI, Perplexity)
   - 🟡 MEDIUM relevance: adjacent PM skills, AI market trends, competitor moves
   - ⚪ LOW: general tech news with minimal AI PM relevance

3. **Present the output** as:
   - **Must-reads this week** (🔴 HIGH): title, link, 1-line reason why it matters for AI PM
   - **Worth scanning** (🟡 MEDIUM): title, link, 1-line note
   - **Learning tracks**: group HIGH articles into 2–3 learning themes
     (e.g., "Model Evals & Benchmarking", "AI Agent Architectures", "Prompt UX Design")
   - **Skill gap closing score**: rough % of current digest that maps to gap areas
     (this builds longitudinal awareness of whether the digest is well-calibrated)

---

## Capability C: Brainstorm Ideas

### Goal
Synthesise the full digest repository into original, AI-native **B2C product ideas** — not AI
features bolted onto existing products, but standalone AI products with genuine consumer value.

### Steps

1. **Load digest history** — retrieve all rows from the tracker GSheet. Read the last
   6–8 Google Docs (approximately 6–8 weeks of digests). Extract all article titles and links.

2. **Identify signal themes** — cluster the content into recurring AI capability trends,
   consumer pain points being addressed, and whitespace areas not yet tackled.

3. **Generate ideas** with this framing:
   - Each idea must be an **AI product in itself** — the AI capability IS the product, not
     a feature. E.g. "an AI that reads your WhatsApp and auto-maintains your home expense
     ledger" vs "a budgeting app with an AI add-on".
   - Range from simple daily-life automation (e.g., home ledger, sleep optimiser, grocery
     planner) to complex full-app concepts (e.g., AI-native legal advisor, proactive health
     coach).
   - Products must be **B2C** — individual consumers are the primary user, even if
     there's a B2B2C path.
   - Ideas must be **grounded in current AI capabilities** — cite the specific models,
     techniques, or papers from the digest that make the idea feasible now.

4. **Output format** — present as a ranked list of 8–12 ideas:
   ```
   ## Idea #1: [Product Name]
   **One-liner**: What it does in one sentence
   **Problem solved**: The specific consumer pain
   **AI core**: Which AI capability/model makes this possible
   **Inspired by**: [Article title + link that sparked this]
   **Effort tier**: Quick win | Mid-size | Full product
   ```

5. Save the brainstorm output to a new Google Doc titled
   `AI Product Ideas | Brainstorm | {today}` and add it to the same Drive folder.

---

## Managing Sources

When the user says "add [X] to the digest" or "also track [X]":

1. Identify the category: YouTube channel / Newsletter sender email / Blog URL
2. Fetch and read `references/sources.md`
3. Append to the correct section, preserving the existing format
4. Confirm: "Added [X] to the [category] source list. It will be included in the next digest run."

> The sources file is the single place to edit — the skill reads it fresh on each run,
> so changes take effect immediately on the next invocation.

---

## Reference Files

| File | When to read |
|---|---|
| `references/sources.md` | **Always** — at the start of every run. Contains all source lists. |
| `references/doc_format.md` | During Step 6 of Digest creation — exact Google Doc structure. |
