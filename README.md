# Daily Proof — Daily Math Feed with Manim + Natural TTS

A local, verified, Class 11 ISC **one-question-a-day social feed** with:
- **Free daily question API** (zero-key built-in verified ISC generators + optional free Google Gemini / Groq keys in Settings).
- **Guaranteed solvable gate (`verify_solvable`)**: every generated problem is mathematically validated before it can ever appear.
- **Inline 3Blue1Brown-style SVG diagrams** right on every question card (graphs, parabolas, Argand plane, unit circle, circles, lattice grids, recursive GP squares).
- **Strict `Show Answer` lock**: once you click **Show Answer**, that day's question is permanently locked so it cannot be re-answered for streak credit — turning that day **yellow** on your GitHub-style heatmap.
- **GitHub-style 16-week streak heatmap**:
  - **Green** = solved correctly
  - **Yellow** = interacted (wrong attempt, liked, commented, or clicked *Show Answer*)
  - **Dark** = no activity
- **Likes boost popularity**: liking a question increases its topic's sampling weight (`1 + likes × 0.75`) so popular topics show up more often in future days.
- **Persistent comments & upvotes** stored locally in SQLite (`cache/daily_proof.db`).
- **Real Manim + natural neural TTS `.mp4` popup**: clicking **Check & Watch** or **Show Answer** plays a real Manim (`0.19.1`) animation synced to neural `edge-tts` voiceover (with automatic fallback voices and MP4 caching).

## Hybrid Architecture (Vercel + Free Forever)

- **Fast state (`DATABASE_URL` — Neon Serverless Postgres, 1 GB free):** likes, streaks (green/yellow heatmap), `Show Answer` locks, topic popularity, and saved questions with `created_date`. Automatically falls back to SQLite locally when `DATABASE_URL` is unset.
- **Comments & upvotes (`GITHUB_TOKEN` + `GITHUB_REPO` — GitHub Issues REST API, NO giscus):** indefinite free storage with our custom Rosé Pine UI and **rule-based spoiler warning (`spoiler_check.py`) running BEFORE posting to GitHub**.
- **Videos (`VIDEO_BASE_URL` + `.github/workflows/daily-render.yml`):** free daily GitHub Action renders real Manim + neural `edge-tts` `.mp4` videos.
- **AI Questions (`GEMINI_API_KEY` / `GROQ_API_KEY`):** optional free tier keys checked by `verify_solvable()` (zero-key fallback included).

See `.env.example` for every Vercel environment variable.

## Run Locally

```bash
cd /home/subhadeep/Projects/daily-3b1b
./start.sh
```

Open **http://127.0.0.1:8765**.

## API Endpoints

- `GET /api/feed` — Daily feed, 16-week streak heatmap, and topic popularity weights
- `GET /api/daily` — Today's single verified question
- `POST /api/check` — Check typed answer (returns HTTP `409` if already locked via *Show Answer*)
- `POST /api/reveal` — Reveal answer, lock question, mark day yellow (if not already solved)
- `POST /api/like` — Toggle like and update topic popularity weight
- `GET / POST /api/comments` & `POST /api/comments/upvote` — Persistent comments
- `POST /api/video` — Render or serve cached Manim + `edge-tts` `.mp4`
- `GET / POST /api/config` — Neural TTS voice, render quality (`l` / `m`), and optional free Gemini/Groq API key
