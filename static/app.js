(function () {
  // Dual-mode transport: native Rust/Tauri IPC in desktop app, fetch() on Vercel/PWA!
  const IS_TAURI = Boolean(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
  const tauriInvoke = IS_TAURI ? window.__TAURI__.core.invoke : null;

  // Wordle-style local progress store (no accounts, no login, no likes!)
  const STORE_KEY = "mathle-progress-v1";
  function loadLocal() {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  }
  function saveLocal(map) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(map)); } catch (_) {}
  }
  let localState = loadLocal(); // { [question_id]: { date, chapter, status, solved, revealed, attempted, typed_answer, answer_display } }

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
    saveLocal(localState);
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
      if (path === "/api/config") return { ok: true, data: { provider: "local", has_gemini: false, has_github_bank: false, has_video_base: false, tts_voice: "en-US-AndrewMultilingualNeural", quality: "l" } };
    }
    const resp = await fetch(path);
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  }

  async function apiPost(path, body = {}) {
    if (IS_TAURI) {
      if (path === "/api/generate") return { ok: true, data: await tauriInvoke("generate_question") };
      if (path === "/api/check") return { ok: true, data: await tauriInvoke("check_answer", { questionId: body.question_id, answer: body.answer }) };
      if (path === "/api/reveal") return { ok: true, data: await tauriInvoke("reveal_answer", { questionId: body.question_id }) };
      if (path === "/api/report") return { ok: true, data: await tauriInvoke("submit_report", { questionId: body.question_id, reason: body.reason, note: body.note || "" }) };
      if (path === "/api/video") {
        const d = await tauriInvoke("render_video", { questionId: body.question_id });
        const src = window.__TAURI__.core.convertFileSrc ? window.__TAURI__.core.convertFileSrc(d.path) : d.path;
        return { ok: true, data: { video_url: src, cached: d.cached, remote: true } };
      }
    }
    const resp = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  }

  // DOM refs
  const feedContainer = document.getElementById("feedContainer");
  const streakNum = document.getElementById("streakNum");
  const solvedTotal = document.getElementById("solvedTotal");
  const interactedTotal = document.getElementById("interactedTotal");
  const bankTotal = document.getElementById("bankTotal");
  const heatmapGrid = document.getElementById("heatmapGrid");
  const hmMonths = document.getElementById("hmMonths");
  const masteryGrid = document.getElementById("masteryGrid");
  const masteryWrap = document.getElementById("masteryWrap");
  const tabDailyBtn = document.getElementById("tabDailyBtn");
  const tabRandomBtn = document.getElementById("tabRandomBtn");
  const generateDbBtn = document.getElementById("generateDbBtn");

  const videoModal = document.getElementById("videoModal");
  const videoTitle = document.getElementById("videoTitle");
  const videoStatusTag = document.getElementById("videoStatusTag");
  const videoLoader = document.getElementById("videoLoader");
  const videoError = document.getElementById("videoError");
  const solutionVideo = document.getElementById("solutionVideo");
  const modalAnswerChip = document.getElementById("modalAnswerChip");
  const downloadVideoLink = document.getElementById("downloadVideoLink");

  const settingsModal = document.getElementById("settingsModal");
  const statusPills = document.getElementById("statusPills");
  const voiceSelect = document.getElementById("voiceSelect");
  const qualitySelect = document.getElementById("qualitySelect");
  const providerSelect = document.getElementById("providerSelect");
  const geminiKeyInput = document.getElementById("geminiKeyInput");
  const settingsSavedMsg = document.getElementById("settingsSavedMsg");

  let mode = "daily";
  let feedItems = [];
  let randomQ = null;
  let todayStr = "";
  let videoUrlCache = {};

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDate(iso) {
    if (!iso) return "";
    const parts = iso.slice(0, 10).split("-");
    if (parts.length !== 3) return iso;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function renderProgress() {
    const hm = buildHeatmap(112);
    streakNum.textContent = String(hm.streak);
    solvedTotal.textContent = String(hm.solved_total);
    interactedTotal.textContent = String(hm.interacted_total);
    bankTotal.textContent = String(feedItems.length);

    const statusLabel = { solved: "Solved ✓", interacted: "Interacted / locked", none: "No activity" };
    heatmapGrid.innerHTML = "";
    hmMonths.innerHTML = "";

    let lastMonth = -1;
    const totalCols = Math.ceil(hm.cells.length / 7);
    for (let col = 0; col < totalCols; col++) {
      const sample = hm.cells[col * 7];
      const sp = document.createElement("span");
      if (sample) {
        const m = Number(sample.date.slice(5, 7)) - 1;
        if (m !== lastMonth) {
          sp.textContent = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m];
          lastMonth = m;
        }
      }
      hmMonths.appendChild(sp);
    }

    hm.cells.forEach((c) => {
      const div = document.createElement("div");
      div.className = "hm-cell" + (c.status !== "none" ? " " + c.status : "") + (c.date === todayStr ? " today" : "");
      div.title = `${fmtDate(c.date)}: ${statusLabel[c.status] || c.status}`;
      heatmapGrid.appendChild(div);
    });

    masteryGrid.innerHTML = "";
    masteryWrap.classList.toggle("hidden", !hm.chapters.length);
    hm.chapters.forEach((ch) => {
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

  async function openVideoModal(q, answerDisplay, opts = {}) {
    const checkOnly = Boolean(opts.checkOnly);
    videoModal.classList.remove("hidden");
    videoTitle.textContent = q.title || "Solving Video";
    modalAnswerChip.textContent = answerDisplay ? `Answer: ${answerDisplay}` : "Solving Video";
    videoError.classList.add("hidden");

    const cached = videoUrlCache[q.id];
    if (cached) {
      videoLoader.classList.add("hidden");
      solutionVideo.src = cached;
      solutionVideo.classList.remove("hidden");
      downloadVideoLink.href = cached;
      downloadVideoLink.classList.remove("hidden");
      videoStatusTag.textContent = "Manim + Neural TTS · Ready";
      solutionVideo.play().catch(() => {});
      return;
    }

    solutionVideo.classList.add("hidden");
    solutionVideo.pause();
    downloadVideoLink.classList.add("hidden");
    videoLoader.classList.remove("hidden");
    videoStatusTag.textContent = checkOnly ? "Checking for video…" : "Rendering Manim + Neural TTS…";

    try {
      const { ok, data } = await apiPost("/api/video", { question_id: q.id, check_only: checkOnly });
      if (!ok) throw new Error(data.error || "Video render failed");
      if (data.status === "rendering") {
        videoLoader.classList.add("hidden");
        const stepRows = (data.steps || [])
          .map((s, i) => `<div style="padding:8px 11px;border-radius:8px;background:#1f1d2e;border:1px solid rgba(235,188,186,.16);margin-top:6px;">
            <div style="color:#f6c177;font-family:var(--font-math);font-size:1rem;">${i + 1}. ${esc(s.eq || "")}</div>
            <div style="color:#908caa;font-size:0.84rem;margin-top:3px;">${esc(s.say || "")}</div>
          </div>`)
          .join("");
        videoError.innerHTML = `<div style="color:var(--rose);font-weight:600;font-size:0.94rem;margin-bottom:8px;">${esc(data.message || "Rendering video...")}</div>${stepRows}<div style="margin-top:12px;"><button type="button" class="ghost-btn js-retry-vid">Check Video Again</button></div>`;
        videoError.style.color = "var(--text)";
        videoError.classList.remove("hidden");
        const rv = videoError.querySelector(".js-retry-vid");
        if (rv) rv.addEventListener("click", () => {
          rv.disabled = true;
          rv.textContent = "Checking…";
          delete videoUrlCache[q.id];
          openVideoModal(q, answerDisplay, { checkOnly: true });
        });
        videoStatusTag.textContent = data.triggered ? "Rendering (~1–2 min)" : "Step-by-Step Solution";
        return;
      }
      const url = data.video_url + (data.remote ? "" : "?v=" + Date.now());
      videoUrlCache[q.id] = url;
      videoLoader.classList.add("hidden");
      solutionVideo.src = url;
      solutionVideo.classList.remove("hidden");
      downloadVideoLink.href = data.video_url;
      downloadVideoLink.classList.remove("hidden");
      videoStatusTag.textContent = data.cached ? "Manim + Neural TTS · Cached" : "Manim + Neural TTS · Rendered";
      solutionVideo.play().catch(() => {});
    } catch (err) {
      videoLoader.classList.add("hidden");
      videoError.textContent = err.message;
      videoError.classList.remove("hidden");
      videoStatusTag.textContent = "Render Error";
    }
  }

  function closeVideo() {
    videoModal.classList.add("hidden");
    solutionVideo.pause();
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
    const topicPills = topics.map((tp, i) => `<span class="pill ${i === 0 ? "rose" : "verified"}">${esc(tp)}</span>`).join("");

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
          <input type="text" class="js-input" placeholder="e.g. 3/2, 6, or -1-i" value="${esc(act.typed_answer || "")}" />
          <button type="submit" class="btn accent">Check &amp; Watch</button>
        </form>
        <div class="banner hidden js-banner"></div>
      `;
    }

    card.innerHTML = `
      <div class="post-head">
        ${topicPills}
        ${opts.isRandom ? `<span class="pill random-tag">Random Unsolved</span>` : ""}
        ${q.verified ? `<span class="pill verified">✓ Verified</span>` : ""}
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
        ${(solved || locked) ? `<button class="soc-btn video js-watch-btn">▶ Watch Manim Video</button>` : ""}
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
    const banner = card.querySelector(".js-banner");
    if (typeBtn && form) {
      typeBtn.addEventListener("click", () => {
        form.classList.remove("hidden");
        input.focus();
      });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const ans = input.value.trim();
        if (!ans) return input.focus();
        const { data } = await apiPost("/api/check", { question_id: q.id, answer: ans });
        if (data.correct) {
          setAct(q, { solved: true, attempted: true, typed_answer: ans, answer_display: data.expected });
          renderProgress();
          renderView();
          openVideoModal(q, data.expected);
        } else {
          setAct(q, { attempted: true, typed_answer: ans });
          renderProgress();
          banner.className = "banner err";
          banner.innerHTML = `Not quite (<b>${esc(ans)}</b>). Try again — or click <i>Show Answer</i> (permanently locks it and plays the video).`;
          banner.classList.remove("hidden");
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
        openVideoModal(q, data.answer_display);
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
    if (watchBtn) watchBtn.addEventListener("click", () => openVideoModal(q, act.answer_display));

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

  function renderView() {
    tabDailyBtn.classList.toggle("active", mode === "daily");
    tabRandomBtn.classList.toggle("active", mode === "random");
    feedContainer.innerHTML = "";
    if (mode === "random" && randomQ) {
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

  generateDbBtn.addEventListener("click", async () => {
    const orig = generateDbBtn.textContent;
    generateDbBtn.textContent = "Generating…";
    generateDbBtn.disabled = true;
    try {
      const { data } = await apiPost("/api/generate");
      randomQ = data.question;
      mode = "random";
      renderProgress();
      renderView();
    } finally {
      generateDbBtn.textContent = orig;
      generateDbBtn.disabled = false;
    }
  });

  document.getElementById("closeVideoBtn").addEventListener("click", closeVideo);
  videoModal.addEventListener("click", (e) => { if (e.target === videoModal) closeVideo(); });

  async function openSettings() {
    settingsSavedMsg.textContent = "";
    geminiKeyInput.value = "";
    const { data: cfg } = await apiGet("/api/config");
    voiceSelect.value = cfg.tts_voice || "en-US-AndrewMultilingualNeural";
    qualitySelect.value = cfg.quality || "l";
    providerSelect.value = cfg.provider || "auto";
    geminiKeyInput.placeholder = cfg.has_gemini ? "Saved ✓ (leave blank to keep)" : "Free key from aistudio.google.com";
    statusPills.innerHTML = `
      <span class="pop-tag">No Accounts · Wordle Mode</span>
      <span class="pop-tag">${cfg.has_github_bank ? "✓ GitHub Bank" : "Local Bank"}</span>
      <span class="pop-tag">${cfg.has_video_base ? "✓ Video CDN" : "Local Manim"}</span>
    `;
    settingsModal.classList.remove("hidden");
  }

  document.getElementById("settingsBtn").addEventListener("click", openSettings);
  document.getElementById("closeSettingsBtn").addEventListener("click", () => settingsModal.classList.add("hidden"));
  settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) settingsModal.classList.add("hidden"); });

  document.getElementById("saveSettingsBtn").addEventListener("click", async () => {
    const payload = { tts_voice: voiceSelect.value, quality: qualitySelect.value, provider: providerSelect.value };
    if (geminiKeyInput.value.trim()) payload.gemini_api_key = geminiKeyInput.value.trim();
    const { ok } = await apiPost("/api/config", payload);
    if (ok) {
      videoUrlCache = {};
      settingsSavedMsg.textContent = "Saved!";
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeVideo();
      settingsModal.classList.add("hidden");
    }
  });

  if (!IS_TAURI && "serviceWorker" in navigator) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
  }

  loadFeed();
})();
