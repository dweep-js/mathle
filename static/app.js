(function () {
  // Dual-mode transport: native Rust/Tauri IPC in desktop app, fetch() on Vercel/PWA
  const IS_TAURI = Boolean(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
  const tauriInvoke = IS_TAURI ? window.__TAURI__.core.invoke : null;

  // Local Wordle-style progress store (no accounts, no login, no likes)
  const STORE_KEY = "mathle-progress-v1";
  const PREFS_KEY = "mathle-prefs-v1";

  function loadJson(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") || fallback;
    } catch (_) {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (_) {}
  }

  let localState = loadJson(STORE_KEY, {});
  let prefs = Object.assign(
    { videoBg: "black", voiceEnabled: true, neuralVoice: "en-GB-RyanNeural", voiceRate: 1.0 },
    loadJson(PREFS_KEY, {})
  );
  function savePrefs() { saveJson(PREFS_KEY, prefs); }

  function getAct(q) {
    const cur = localState[q.id];
    if (cur) return cur;
    return { date: q.created_date || q.date || todayStr, chapter: q.chapter, status: "none", solved: false, revealed: false, attempted: false, typed_answer: "", answer_display: "" };
  }

  function setAct(q, patch) {
    const prev = getAct(q);
    const next = Object.assign({}, prev, patch, { date: q.created_date || q.date || todayStr, chapter: q.chapter });
    next.status = next.solved ? "solved" : (next.revealed || next.attempted ? "interacted" : "none");
    localState[q.id] = next;
    saveJson(STORE_KEY, localState);
    return next;
  }

  function buildHeatmap(days = 112) {
    const byDate = {};
    const chaptersMap = {};
    Object.values(localState).forEach((entry) => {
      const d = (entry.date || "").slice(0, 10);
      if (d) {
        if (entry.status === "solved") byDate[d] = "solved";
        else if (entry.status === "interacted" && byDate[d] !== "solved") byDate[d] = "interacted";
      }
      const ch = entry.chapter || "Math";
      if (!chaptersMap[ch]) chaptersMap[ch] = { chapter: ch, total: 0, solved: 0 };
      chaptersMap[ch].total += 1;
      if (entry.solved) chaptersMap[ch].solved += 1;
    });

    const today = new Date();
    const iso = (dt) => {
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, "0");
      const d = String(dt.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    };

    const cells = [];
    let solvedTotal = 0;
    let interactedTotal = 0;
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(today);
      dt.setDate(today.getDate() - i);
      const ds = iso(dt);
      const st = byDate[ds] || "none";
      if (st === "solved") solvedTotal += 1;
      else if (st === "interacted") interactedTotal += 1;
      cells.push({ date: ds, status: st });
    }

    let streak = 0;
    const cur = new Date(today);
    if (byDate[iso(cur)] !== "solved") cur.setDate(cur.getDate() - 1);
    while (byDate[iso(cur)] === "solved") {
      streak += 1;
      cur.setDate(cur.getDate() - 1);
    }

    return {
      cells,
      streak,
      solved_total: solvedTotal,
      interacted_total: interactedTotal,
      chapters: Object.values(chaptersMap).sort((a, b) => b.solved - a.solved || b.total - a.total),
    };
  }

  async function apiGet(path) {
    if (IS_TAURI) {
      if (path === "/api/feed") return { ok: true, data: await tauriInvoke("get_feed") };
      if (path.startsWith("/api/random-unsolved")) {
        const u = new URL(path, "http://local");
        return { ok: true, data: await tauriInvoke("get_random_unsolved", { exclude: u.searchParams.get("exclude") }) };
      }
    }
    const resp = await fetch(path);
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  }

  async function apiPost(path, body = {}) {
    if (IS_TAURI) {
      if (path === "/api/check") return { ok: true, data: await tauriInvoke("check_answer", { questionId: body.question_id, answer: body.answer }) };
      if (path === "/api/reveal") return { ok: true, data: await tauriInvoke("reveal_answer", { questionId: body.question_id }) };
      if (path === "/api/report") return { ok: true, data: await tauriInvoke("submit_report", { questionId: body.question_id, reason: body.reason, note: body.note || "" }) };
    }
    const resp = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  }

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (iso) => {
    if (!iso) return "";
    const parts = String(iso).slice(0, 10).split("-");
    if (parts.length !== 3) return iso;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  };

  let mode = "daily";
  let todayStr = new Date().toISOString().slice(0, 10);
  let feedItems = [];
  let randomQ = null;

  const feedContainer = document.getElementById("feedContainer");
  const streakNum = document.getElementById("streakNum");
  const solvedTotalEl = document.getElementById("solvedTotal");
  const interactedTotalEl = document.getElementById("interactedTotal");
  const bankTotalEl = document.getElementById("bankTotal");
  const heatmapGrid = document.getElementById("heatmapGrid");
  const hmMonths = document.getElementById("hmMonths");
  const masteryGrid = document.getElementById("masteryGrid");
  const masteryWrap = document.getElementById("masteryWrap");
  const tabDailyBtn = document.getElementById("tabDailyBtn");
  const tabRandomBtn = document.getElementById("tabRandomBtn");
  const tabSolveBtn = document.getElementById("tabSolveBtn");
  const SOLVE_KEY_STORAGE = "mathle-solve-key-v1";
  const SOLVE_UNLOCK_FLAG = "mathle-solve-enabled-v1";
  let lastSolvedLesson = null;

  function getSolveKey() {
    try { return localStorage.getItem(SOLVE_KEY_STORAGE) || ""; } catch (_) { return ""; }
  }
  function setSolveKey(val) {
    try {
      if (val) localStorage.setItem(SOLVE_KEY_STORAGE, val);
      else localStorage.removeItem(SOLVE_KEY_STORAGE);
    } catch (_) {}
  }
  function isSolveVisible() {
    try {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get("solve") === "1") {
        localStorage.setItem(SOLVE_UNLOCK_FLAG, "1");
        return true;
      }
      if (qs.get("solve") === "0") {
        localStorage.removeItem(SOLVE_UNLOCK_FLAG);
        localStorage.removeItem(SOLVE_KEY_STORAGE);
        return false;
      }
      return localStorage.getItem(SOLVE_UNLOCK_FLAG) === "1" || Boolean(getSolveKey());
    } catch (_) {
      return false;
    }
  }
  if (tabSolveBtn && isSolveVisible()) {
    tabSolveBtn.classList.remove("hidden");
  }

  // Settings DOM (ONLY Voice & Video Background)
  const settingsModal = document.getElementById("settingsModal");
  const bgBlackBtn = document.getElementById("bgBlackBtn");
  const bgWhiteBtn = document.getElementById("bgWhiteBtn");
  const voiceEnabledInput = document.getElementById("voiceEnabledInput");
  const voiceSelect = document.getElementById("voiceSelect");
  const voiceRateSelect = document.getElementById("voiceRateSelect");
  const settingsSavedMsg = document.getElementById("settingsSavedMsg");
  let draftBg = prefs.videoBg;

  function renderProgress() {
    const hm = buildHeatmap(112);
    streakNum.textContent = hm.streak;
    solvedTotalEl.textContent = hm.solved_total;
    interactedTotalEl.textContent = hm.interacted_total;
    bankTotalEl.textContent = feedItems.length || 0;

    heatmapGrid.innerHTML = "";
    hmMonths.innerHTML = "";
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let lastMonth = -1;
    const cols = Math.ceil(hm.cells.length / 7);
    for (let col = 0; col < cols; col++) {
      const sample = hm.cells[col * 7];
      const lbl = document.createElement("span");
      if (sample) {
        const m = Number(sample.date.split("-")[1]) - 1;
        if (m !== lastMonth) { lbl.textContent = monthNames[m]; lastMonth = m; }
      }
      hmMonths.appendChild(lbl);
    }

    hm.cells.forEach((c) => {
      const el = document.createElement("div");
      el.className = "hm-cell" + (c.status !== "none" ? ` ${c.status}` : "") + (c.date === todayStr ? " today" : "");
      const label = c.status === "solved" ? "Solved" : (c.status === "interacted" ? "Interacted / unlocked" : "No activity");
      el.title = `${fmtDate(c.date)} — ${label}`;
      heatmapGrid.appendChild(el);
    });

    const chapters = hm.chapters || [];
    if (!chapters.length) {
      masteryWrap.classList.add("hidden");
      return;
    }
    masteryWrap.classList.remove("hidden");
    masteryGrid.innerHTML = "";
    chapters.slice(0, 6).forEach((ch) => {
      const pct = ch.total ? Math.round((ch.solved / ch.total) * 100) : 0;
      const row = document.createElement("div");
      row.className = "m-row";
      row.innerHTML = `
        <div class="m-meta">
          <span class="m-name">${esc(ch.chapter)}</span>
          <span class="m-num">${ch.solved}/${ch.total}</span>
        </div>
        <div class="m-track"><div class="m-fill" style="width:${pct}%"></div></div>
      `;
      masteryGrid.appendChild(row);
    });
  }

  function openPlayer(q, answerDisplay) {
    if (!window.MathlePlayer) return;
    window.MathlePlayer.open(q, answerDisplay, prefs, {
      onPrefsChange(updated) {
        prefs = Object.assign({}, prefs, updated);
        savePrefs();
      },
    });
  }

  function shareWordle(q, act) {
    const hm = buildHeatmap(112);
    const tile = act.solved ? "🟩" : "🟨";
    const status = act.solved ? "Solved" : "Unlocked";
    const text = `Mathle · ${fmtDate(q.created_date || q.date)}\n${tile} ${status} · Streak: ${hm.streak}d\n${q.title} (${q.chapter})`;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    return text;
  }

  function renderCard(q, opts = {}) {
    const act = getAct(q);
    const genIso = q.created_date || q.date || todayStr;
    const isToday = q.date === todayStr;
    const locked = Boolean(act.revealed && !act.solved);
    const solved = Boolean(act.solved);
    const topics = Array.isArray(q.topics) && q.topics.length ? q.topics : [q.chapter];
    const topicPills = topics.map((tp, i) => `<span class="pill ${i === 0 ? "rose" : ""}">${esc(tp)}</span>`).join("");

    const card = document.createElement("article");
    card.className = "post-card" + (isToday || opts.featured ? " featured" : "");

    let statusBadge = "";
    if (solved) statusBadge = `<span class="pill status-solved">✓ Solved</span>`;
    else if (act.status === "interacted") statusBadge = `<span class="pill status-interacted">● Interacted</span>`;

    const diagramHtml = window.renderQuestionDiagram ? window.renderQuestionDiagram(q.visual) : "";

    let interactionHtml = "";
    if (solved) {
      interactionHtml = `<div class="banner ok"><b>Solved!</b> Answer: <b>${esc(act.answer_display || "")}</b> — marked green on your streak.</div>`;
    } else if (locked) {
      interactionHtml = `<div class="banner locked"><b>Locked.</b> You clicked <i>Show Answer</i> (Answer: <b>${esc(act.answer_display || "")}</b>). Cannot be answered again — marked gold on your streak.</div>`;
    } else {
      interactionHtml = `
        <div class="action-row">
          <button class="btn primary js-type-btn">Type Answer</button>
          <button class="btn secondary js-show-btn">Show Answer</button>
        </div>
        <form class="type-form hidden js-form" autocomplete="off">
          <input type="text" class="js-input" placeholder="e.g. 3/2, sqrt(3)/2, or -1-i" value="${esc(act.typed_answer || "")}" />
          <button type="submit" class="btn accent">Check &amp; Watch</button>
        </form>
        <div class="math-preview hidden js-preview"><span class="mp-lbl">Preview</span><span class="mp-val js-preview-val"></span></div>
        <div class="banner hidden js-banner"></div>
      `;
    }

    card.innerHTML = `
      <div class="post-head">
        ${topicPills}
        ${opts.isRandom ? `<span class="pill random-tag">Random Unsolved</span>` : ""}
        ${statusBadge}
        <span class="gen-date">Generated ${esc(fmtDate(genIso))}</span>
      </div>
      <h2 class="post-title">${esc(q.title)}</h2>
      ${diagramHtml ? `<div class="q-diagram-wrap">${diagramHtml}</div>` : ""}
      <div class="question-text">${esc(q.question)}</div>
      ${interactionHtml}
      <div class="social-bar">
        ${(solved || locked) ? `<button class="soc-btn js-share-btn">Share 🟩</button>` : ""}
        <button class="soc-btn report js-report-toggle">⚑ Report</button>
        ${(solved || locked) ? `<button class="soc-btn video js-watch-btn">▶ Watch Animation</button>` : ""}
      </div>
      <form class="report-form hidden js-report-form">
        <select class="js-rep-reason">
          <option value="Wrong answer">Wrong answer</option>
          <option value="Unsolvable / typo">Unsolvable / typo</option>
          <option value="Broken diagram">Broken diagram</option>
          <option value="Other">Other</option>
        </select>
        <input type="text" class="js-rep-note" placeholder="Optional note explaining what looks wrong…" />
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button type="button" class="ghost-btn js-rep-cancel">Cancel</button>
          <button type="submit" class="btn secondary" style="padding:7px 14px;font-size:0.82rem;">Send to GitHub Issues</button>
        </div>
      </form>
      <div class="banner ok hidden js-rep-done">Report filed for <b>@dweep-js</b>!</div>
    `;

    const typeBtn = card.querySelector(".js-type-btn");
    const form = card.querySelector(".js-form");
    const input = card.querySelector(".js-input");
    const preview = card.querySelector(".js-preview");
    const previewVal = card.querySelector(".js-preview-val");
    const banner = card.querySelector(".js-banner");

    function updateMathPreview() {
      if (!preview || !previewVal || !input) return;
      const raw = input.value.trim();
      if (!raw) {
        preview.classList.add("hidden");
        return;
      }
      preview.classList.remove("hidden");
      let tex = raw
        .replace(/−/g, "-")
        .replace(/×/g, "\\times ")
        .replace(/·/g, "\\cdot ")
        .replace(/pi\b/gi, "\\pi ")
        .replace(/sqrt\(([^)]+)\)/gi, "\\sqrt{$1}")
        .replace(/(-?\d+)\s*\/\s*(\d+)/g, "\\frac{$1}{$2}")
        .replace(/\^([0-9a-zA-Z]{2,})/g, "^{$1}");
      if (window.katex && window.katex.render) {
        try {
          window.katex.render(tex, previewVal, { displayMode: false, throwOnError: false, strict: false });
          return;
        } catch (_) {}
      }
      previewVal.textContent = raw;
    }

    if (typeBtn && form) {
      typeBtn.addEventListener("click", () => {
        form.classList.remove("hidden");
        updateMathPreview();
        input.focus();
      });
      input.addEventListener("input", updateMathPreview);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const ans = input.value.trim();
        if (!ans) return input.focus();
        const { data } = await apiPost("/api/check", { question_id: q.id, answer: ans });
        if (data.correct) {
          setAct(q, { solved: true, attempted: true, typed_answer: ans, answer_display: data.expected });
          renderProgress();
          renderView();
          setTimeout(() => openPlayer(q, data.expected), 180);
        } else {
          setAct(q, { attempted: true, typed_answer: ans });
          renderProgress();
          banner.className = "banner err";
          banner.innerHTML = `Not quite (<b>${esc(ans)}</b>). Try again — or click <i>Show Answer</i> (permanently locks it and plays the walkthrough).`;
          banner.classList.remove("hidden");
          input.classList.remove("shake");
          void input.offsetWidth;
          input.classList.add("shake");
          input.select();
        }
      });
    }

    const showBtn = card.querySelector(".js-show-btn");
    if (showBtn) {
      showBtn.addEventListener("click", async () => {
        const { data } = await apiPost("/api/reveal", { question_id: q.id });
        setAct(q, { revealed: true, answer_display: data.answer_display });
        renderProgress();
        renderView();
        openPlayer(q, data.answer_display);
      });
    }

    const shareBtn = card.querySelector(".js-share-btn");
    if (shareBtn) {
      shareBtn.addEventListener("click", () => {
        shareWordle(q, act);
        shareBtn.textContent = "Copied ✓";
        setTimeout(() => { shareBtn.textContent = "Share 🟩"; }, 1800);
      });
    }

    const watchBtn = card.querySelector(".js-watch-btn");
    if (watchBtn) watchBtn.addEventListener("click", () => openPlayer(q, act.answer_display));

    const repForm = card.querySelector(".js-report-form");
    const repDone = card.querySelector(".js-rep-done");
    card.querySelector(".js-report-toggle").addEventListener("click", () => repForm.classList.toggle("hidden"));
    card.querySelector(".js-rep-cancel").addEventListener("click", () => repForm.classList.add("hidden"));
    repForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const reason = card.querySelector(".js-rep-reason").value;
      const note = card.querySelector(".js-rep-note").value.trim();
      const { ok } = await apiPost("/api/report", { question_id: q.id, reason, note });
      if (ok) {
        repForm.classList.add("hidden");
        repDone.classList.remove("hidden");
      }
    });

    return card;
  }

  function renderSolveView(unlockErr = "") {
    const savedKey = getSolveKey();
    const card = document.createElement("section");
    card.className = "post-card featured";

    if (!savedKey) {
      card.innerHTML = `
        <div class="post-head">
          <span class="pill rose">Owner Only</span>
          <span class="gen-date">Protected by SOLVE_SECRET</span>
        </div>
        <h2 class="post-title">Unlock Study Solver</h2>
        <form class="type-form js-unlock-form" autocomplete="off">
          <input type="password" class="js-unlock-in" placeholder="Enter your SOLVE_SECRET passkey" />
          <button type="submit" class="btn primary">Unlock</button>
        </form>
        <div class="banner err ${unlockErr ? "" : "hidden"} js-unlock-err">${esc(unlockErr)}</div>
      `;
      const uf = card.querySelector(".js-unlock-form");
      const uin = card.querySelector(".js-unlock-in");
      uf.addEventListener("submit", (e) => {
        e.preventDefault();
        const k = uin.value.trim();
        if (!k) return uin.focus();
        setSolveKey(k);
        renderView();
      });
      feedContainer.appendChild(card);
      return;
    }

    card.innerHTML = `
      <div class="post-head">
        <span class="pill rose">Private Study Solver</span>
        <span class="gen-date">Owner only · not saved to feed</span>
      </div>
      <h2 class="post-title">Turn any question into a lesson</h2>
      <textarea class="solve-textarea js-solve-in" placeholder="Paste any math problem you're studying (e.g. Evaluate ∫ x·e^x dx, or Find the sum of 1/2 + 2/4 + 3/8 + …)…">${esc(lastSolvedLesson ? lastSolvedLesson.question : "")}</textarea>
      <div class="solve-actions">
        <button type="button" class="ghost-btn js-solve-lock">Lock</button>
        <span class="solve-hint">Ctrl+Enter · private</span>
        <button type="button" class="btn primary js-solve-go">Solve &amp; Animate</button>
      </div>
      <div class="banner err hidden js-solve-err"></div>
    `;

    const ta = card.querySelector(".js-solve-in");
    const go = card.querySelector(".js-solve-go");
    const lockBtn = card.querySelector(".js-solve-lock");
    const errEl = card.querySelector(".js-solve-err");

    lockBtn.addEventListener("click", () => {
      setSolveKey("");
      renderView();
    });

    async function runSolve() {
      const text = ta.value.trim();
      if (!text) {
        ta.focus();
        return;
      }
      errEl.classList.add("hidden");
      go.disabled = true;
      go.textContent = "Solving…";
      try {
        const resp = await fetch("/api/solve", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Solve-Key": getSolveKey(),
          },
          body: JSON.stringify({ question: text }),
        });
        const data = await resp.json();
        if (resp.status === 403) {
          setSolveKey("");
          feedContainer.innerHTML = "";
          renderSolveView(data.error || "Invalid owner passkey.");
          return;
        }
        if (!resp.ok) throw new Error(data.error || "Could not solve right now.");
        lastSolvedLesson = data.lesson;
        renderView();
        openPlayer(data.lesson, data.lesson.answer_display);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      } finally {
        go.disabled = false;
        go.textContent = "Solve & Animate";
      }
    }

    go.addEventListener("click", runSolve);
    ta.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        runSolve();
      }
    });
    feedContainer.appendChild(card);

    if (lastSolvedLesson) {
      const res = document.createElement("article");
      res.className = "post-card";
      const rows = (lastSolvedLesson.steps || [])
        .map((s, i) => `
          <div class="solve-step-row">
            <div class="solve-step-eq">${i + 1}. ${esc(s.eq || "")}</div>
            <div class="solve-step-say">${esc(s.say || "")}</div>
          </div>
        `).join("");
      res.innerHTML = `
        <div class="post-head">
          <span class="pill rose">${esc(lastSolvedLesson.chapter || "Solution")}</span>
          <span class="pill status-solved">Answer: ${esc(lastSolvedLesson.answer_display || "")}</span>
          <span class="gen-date">${esc(lastSolvedLesson.source || "")}</span>
        </div>
        <h3 class="post-title">${esc(lastSolvedLesson.title || "Walkthrough")}</h3>
        <div class="solve-steps-list">${rows}</div>
        <div class="social-bar">
          <button type="button" class="soc-btn video js-replay-solve">▶ Replay Presentation</button>
        </div>
      `;
      res.querySelector(".js-replay-solve").addEventListener("click", () => {
        openPlayer(lastSolvedLesson, lastSolvedLesson.answer_display);
      });
      feedContainer.appendChild(res);
    }
  }

  function renderView() {
    tabDailyBtn.classList.toggle("active", mode === "daily");
    tabRandomBtn.classList.toggle("active", mode === "random");
    if (tabSolveBtn) tabSolveBtn.classList.toggle("active", mode === "solve");
    feedContainer.innerHTML = "";
    if (mode === "solve") {
      renderSolveView();
    } else if (mode === "random" && randomQ) {
      feedContainer.appendChild(renderCard(randomQ, { isRandom: true, featured: true }));
      const row = document.createElement("div");
      row.className = "next-random-row";
      row.innerHTML = `<button class="ghost-btn">Pick Another Random Unsolved Puzzle ↻</button>`;
      row.querySelector("button").addEventListener("click", () => loadRandomUnsolved(randomQ.id));
      feedContainer.appendChild(row);
    } else {
      feedItems.forEach((it) => feedContainer.appendChild(renderCard(it.question)));
    }
  }

  async function loadFeed() {
    try {
      const { data } = await apiGet("/api/feed");
      todayStr = data.today;
      feedItems = data.items || [];
      renderProgress();
      renderView();
    } catch (err) {
      feedContainer.innerHTML = `<div class="loading-card">Failed to load Mathle: ${esc(err.message)}</div>`;
    }
  }

  async function loadRandomUnsolved(excludeId = "") {
    mode = "random";
    tabDailyBtn.classList.remove("active");
    tabRandomBtn.classList.add("active");
    feedContainer.innerHTML = `<div class="loading-card">Picking an unsolved puzzle…</div>`;
    const skipIds = Object.keys(localState).filter((id) => localState[id].solved || localState[id].revealed);
    const params = new URLSearchParams();
    if (excludeId) params.set("exclude", excludeId);
    if (skipIds.length) params.set("skip", skipIds.join(","));
    const { data } = await apiGet("/api/random-unsolved?" + params.toString());
    randomQ = data.question;
    renderProgress();
    renderView();
  }

  tabDailyBtn.addEventListener("click", () => { mode = "daily"; loadFeed(); });
  tabRandomBtn.addEventListener("click", () => loadRandomUnsolved(randomQ ? randomQ.id : ""));
  if (tabSolveBtn) tabSolveBtn.addEventListener("click", () => { mode = "solve"; renderView(); });

  document.getElementById("closeVideoBtn").addEventListener("click", () => window.MathlePlayer && window.MathlePlayer.close());
  document.getElementById("videoModal").addEventListener("click", (e) => {
    if (e.target.id === "videoModal" && window.MathlePlayer) window.MathlePlayer.close();
  });

  // Settings — ONLY Neural Voice & Video Background (Black / White)
  const testAudio = new Audio();

  function syncBgButtons() {
    bgBlackBtn.classList.toggle("active", draftBg !== "white");
    bgWhiteBtn.classList.toggle("active", draftBg === "white");
  }
  bgBlackBtn.addEventListener("click", () => { draftBg = "black"; syncBgButtons(); });
  bgWhiteBtn.addEventListener("click", () => { draftBg = "white"; syncBgButtons(); });

  function openSettings() {
    settingsSavedMsg.textContent = "";
    draftBg = prefs.videoBg === "white" ? "white" : "black";
    syncBgButtons();
    voiceEnabledInput.checked = Boolean(prefs.voiceEnabled);
    voiceSelect.value = prefs.neuralVoice || "en-GB-RyanNeural";
    voiceRateSelect.value = String(prefs.voiceRate || 1);
    settingsModal.classList.remove("hidden");
  }

  document.getElementById("settingsBtn").addEventListener("click", openSettings);
  document.getElementById("closeSettingsBtn").addEventListener("click", () => settingsModal.classList.add("hidden"));
  settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) settingsModal.classList.add("hidden"); });

  document.getElementById("testVoiceBtn").addEventListener("click", async () => {
    const btn = document.getElementById("testVoiceBtn");
    const orig = btn.textContent;
    btn.textContent = "Loading…";
    btn.disabled = true;
    try {
      const p = new URLSearchParams({
        text: "Let's see how this proof clicks cleanly into place.",
        voice: voiceSelect.value || "en-GB-RyanNeural",
        rate: String(Number(voiceRateSelect.value) || 1),
      });
      const resp = await fetch("/api/tts?" + p.toString());
      if (!resp.ok) throw new Error("TTS unavailable");
      const blob = await resp.blob();
      testAudio.pause();
      testAudio.src = URL.createObjectURL(blob);
      await testAudio.play();
    } catch (_) {
      settingsSavedMsg.textContent = "Voice unavailable right now";
    } finally {
      btn.textContent = orig;
      btn.disabled = false;
    }
  });

  document.getElementById("saveSettingsBtn").addEventListener("click", () => {
    prefs = {
      videoBg: draftBg === "white" ? "white" : "black",
      voiceEnabled: Boolean(voiceEnabledInput.checked),
      neuralVoice: voiceSelect.value || "en-GB-RyanNeural",
      voiceRate: Number(voiceRateSelect.value) || 1,
    };
    savePrefs();
    if (window.MathlePlayer) window.MathlePlayer.updatePrefs(prefs);
    settingsSavedMsg.textContent = "Saved!";
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (window.MathlePlayer) window.MathlePlayer.close();
      settingsModal.classList.add("hidden");
    }
  });

  if (!IS_TAURI && "serviceWorker" in navigator) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
  }

  loadFeed();
})();
