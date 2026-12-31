(function () {
  // Seamless dual-mode transport: native Rust/Tauri IPC in desktop app, fetch() on web/Vercel!
  const IS_TAURI = Boolean(window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke);
  const tauriInvoke = IS_TAURI ? window.__TAURI__.core.invoke : null;

  async function apiGet(path) {
    if (IS_TAURI) {
      if (path === "/api/feed") return { ok: true, status: 200, data: await tauriInvoke("get_feed") };
      if (path.startsWith("/api/random-unsolved")) {
        const u = new URL(path, "http://local");
        return { ok: true, status: 200, data: await tauriInvoke("get_random_unsolved", { exclude: u.searchParams.get("exclude") }) };
      }
      if (path === "/api/auth/me") return { ok: true, status: 200, data: { user: null, oauth_configured: false, open_reports: 0 } };
      if (path === "/api/config") return { ok: true, status: 200, data: { provider: "local", has_gemini: false, has_groq: false, has_github_bank: false, has_github_oauth: false, has_postgres: false, has_video_base: false, tts_voice: "en-US-AndrewMultilingualNeural", quality: "l" } };
    }
    const resp = await fetch(path);
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  }

  async function apiPost(path, body = {}) {
    if (IS_TAURI) {
      if (path === "/api/generate") return { ok: true, status: 200, data: await tauriInvoke("generate_question") };
      if (path === "/api/check") {
        const d = await tauriInvoke("check_answer", { questionId: body.question_id, answer: body.answer });
        return { ok: !d.locked, status: d.locked ? 409 : 200, data: d };
      }
      if (path === "/api/reveal") return { ok: true, status: 200, data: await tauriInvoke("reveal_answer", { questionId: body.question_id }) };
      if (path === "/api/like") return { ok: true, status: 200, data: await tauriInvoke("toggle_like", { questionId: body.question_id }) };
      if (path === "/api/report") return { ok: true, status: 200, data: await tauriInvoke("submit_report", { questionId: body.question_id, reason: body.reason, note: body.note || "" }) };
      if (path === "/api/video") {
        const d = await tauriInvoke("render_video", { questionId: body.question_id });
        const src = window.__TAURI__.core.convertFileSrc ? window.__TAURI__.core.convertFileSrc(d.path) : d.path;
        return { ok: true, status: 200, data: { video_url: src, cached: d.cached, remote: true } };
      }
    }
    const resp = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { ok: resp.ok, status: resp.status, data: await resp.json() };
  }

  const feedContainer = document.getElementById("feedContainer");
  const streakNum = document.getElementById("streakNum");
  const solvedTotal = document.getElementById("solvedTotal");
  const interactedTotal = document.getElementById("interactedTotal");
  const likesTotal = document.getElementById("likesTotal");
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
  const reportsModal = document.getElementById("reportsModal");
  const reportsList = document.getElementById("reportsList");
  const adminReportsBtn = document.getElementById("adminReportsBtn");
  const openReportsBadge = document.getElementById("openReportsBadge");
  const authSlot = document.getElementById("authSlot");
  const statusPills = document.getElementById("statusPills");
  const voiceSelect = document.getElementById("voiceSelect");
  const qualitySelect = document.getElementById("qualitySelect");
  const providerSelect = document.getElementById("providerSelect");
  const geminiKeyInput = document.getElementById("geminiKeyInput");
  const groqKeyInput = document.getElementById("groqKeyInput");
  const settingsSavedMsg = document.getElementById("settingsSavedMsg");
  const popularityList = document.getElementById("popularityList");

  let mode = "daily";
  let feedItems = [];
  let randomItem = null;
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

  function renderProgress(data) {
    const hm = data.heatmap;
    const lib = data.library;
    const chapters = data.chapters;

    if (hm) {
      streakNum.textContent = String(hm.streak || 0);
      solvedTotal.textContent = String(hm.solved_total || 0);
      interactedTotal.textContent = String(hm.interacted_total || 0);

      const statusLabel = {
        solved: "Solved ✓",
        interacted: "Interacted (not solved)",
        none: "No activity",
      };
      const cells = hm.cells || [];
      heatmapGrid.innerHTML = "";
      hmMonths.innerHTML = "";

      let lastMonth = -1;
      const totalCols = Math.ceil(cells.length / 7);
      for (let col = 0; col < totalCols; col++) {
        const sample = cells[col * 7];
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

      cells.forEach((c) => {
        const div = document.createElement("div");
        div.className = "hm-cell" + (c.status !== "none" ? " " + c.status : "") + (c.date === todayStr ? " today" : "");
        div.title = `${fmtDate(c.date)}: ${statusLabel[c.status] || c.status}`;
        heatmapGrid.appendChild(div);
      });
    }

    if (lib) {
      likesTotal.textContent = String(lib.likes || 0);
      bankTotal.textContent = String(lib.total || 0);
    }

    if (chapters) {
      masteryGrid.innerHTML = "";
      masteryWrap.classList.toggle("hidden", !chapters.length);
      chapters.forEach((ch) => {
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

    if (data.popularity) renderPopularity(data.popularity);
  }

  function renderPopularity(pop) {
    popularityList.innerHTML = "";
    if (!pop || !pop.length) {
      popularityList.innerHTML = `<span class="pop-tag">Like any question to boost its topic!</span>`;
      return;
    }
    pop.forEach((p) => {
      const el = document.createElement("span");
      el.className = "pop-tag";
      el.title = p.reason || "";
      el.textContent = `${p.topic_key}: ${p.weight} (${p.reason || p.likes + "♥"})`;
      popularityList.appendChild(el);
    });
  }

  async function openVideoModal(q) {
    videoModal.classList.remove("hidden");
    videoTitle.textContent = q.title || "Solving Video";
    modalAnswerChip.textContent = q.answer_display ? `Answer: ${q.answer_display}` : "Solving Video";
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
    videoStatusTag.textContent = "Rendering Manim + Neural TTS…";

    try {
      const { ok, data } = await apiPost("/api/video", { question_id: q.id });
      if (!ok) throw new Error(data.error || "Video render failed");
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

  function renderCard(item, opts = {}) {
    const q = item.question;
    const act = item.activity;
    const genIso = q.created_date || q.date || todayStr;
    const isToday = q.date === todayStr;
    const locked = Boolean(act.revealed && !act.solved);
    const solved = Boolean(act.solved);

    const card = document.createElement("article");
    card.className = "post-card" + (isToday || opts.featured ? " featured" : "");

    let statusBadge = "";
    if (solved) statusBadge = `<span class="pill status-solved">✓ Solved</span>`;
    else if (act.status === "interacted") statusBadge = `<span class="pill status-interacted">● Interacted</span>`;

    const diagramHtml = window.renderQuestionDiagram ? window.renderQuestionDiagram(q.visual) : "";

    let interactionHtml = "";
    if (solved) {
      interactionHtml = `<div class="banner ok"><b>Solved!</b> Answer: <b>${esc(q.answer_display || "")}</b> — outer emerald ring updated.</div>`;
    } else if (locked) {
      interactionHtml = `<div class="banner locked"><b>Locked.</b> You clicked <i>Show Answer</i> (Answer: <b>${esc(q.answer_display || "")}</b>). It cannot be answered again — marked gold in your progress.</div>`;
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

    const topics = Array.isArray(q.topics) && q.topics.length ? q.topics : [q.chapter];
    const topicPills = topics.map((tp, i) => `<span class="pill ${i === 0 ? "rose" : "verified"}">${esc(tp)}</span>`).join("");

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
        <button class="soc-btn js-like-btn ${act.liked ? "liked" : ""}">
          <span>${act.liked ? "♥" : "♡"}</span>
          <span>${q.likes || 0}</span>
          <span>${act.liked ? "Liked" : "Like"}</span>
        </button>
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
          <button type="submit" class="btn secondary" style="padding:7px 14px;font-size:0.82rem;">Send Report</button>
        </div>
      </form>
      <div class="banner ok hidden js-rep-done">Report sent! <b>@dweep-js</b> can review and fix it.</div>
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
        const { status, data } = await apiPost("/api/check", { question_id: q.id, answer: ans });
        renderProgress(data);
        if (status === 409 || data.locked) {
          item.activity = data.activity;
          item.question.answer_display = data.expected;
          renderView();
          return;
        }
        if (data.correct) {
          item.activity = data.activity;
          item.question.answer_display = data.expected;
          renderView();
          openVideoModal(item.question);
        } else {
          item.activity = data.activity;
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
        item.activity = data.activity;
        item.question.answer_display = data.answer_display;
        renderProgress(data);
        renderView();
        openVideoModal(item.question);
      });
    }

    const watchBtn = card.querySelector(".js-watch-btn");
    if (watchBtn) watchBtn.addEventListener("click", () => openVideoModal(q));

    card.querySelector(".js-like-btn").addEventListener("click", async () => {
      const { data } = await apiPost("/api/like", { question_id: q.id });
      item.activity = data.activity;
      item.question.likes = data.likes;
      renderProgress(data);
      renderView();
    });

    const repForm = card.querySelector(".js-report-form");
    const repDone = card.querySelector(".js-rep-done");
    card.querySelector(".js-report-toggle").addEventListener("click", () => {
      repForm.classList.toggle("hidden");
    });
    card.querySelector(".js-rep-cancel").addEventListener("click", () => {
      repForm.classList.add("hidden");
    });
    repForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const reason = card.querySelector(".js-rep-reason").value;
      const note = card.querySelector(".js-rep-note").value.trim();
      const { ok } = await apiPost("/api/report", { question_id: q.id, reason, note });
      if (ok) {
        repForm.classList.add("hidden");
        repDone.classList.remove("hidden");
        loadAuth();
      }
    });

    return card;
  }

  function renderView() {
    tabDailyBtn.classList.toggle("active", mode === "daily");
    tabRandomBtn.classList.toggle("active", mode === "random");
    feedContainer.innerHTML = "";
    if (mode === "random" && randomItem) {
      feedContainer.appendChild(renderCard(randomItem, { isRandom: true, featured: true }));
      const row = document.createElement("div");
      row.className = "next-random-row";
      row.innerHTML = `<button class="ghost-btn">Pick Another Random Unsolved Question ↻</button>`;
      row.querySelector("button").addEventListener("click", () => loadRandomUnsolved(randomItem.question.id));
      feedContainer.appendChild(row);
    } else {
      feedItems.forEach((item) => feedContainer.appendChild(renderCard(item)));
    }
  }

  async function loadFeed() {
    try {
      const { data } = await apiGet("/api/feed");
      todayStr = data.today;
      feedItems = data.items || [];
      renderProgress(data);
      renderView();
    } catch (err) {
      feedContainer.innerHTML = `<div class="loading-card">Failed to load feed: ${esc(err.message)}</div>`;
    }
  }

  async function loadRandomUnsolved(excludeId = "") {
    mode = "random";
    tabDailyBtn.classList.remove("active");
    tabRandomBtn.classList.add("active");
    feedContainer.innerHTML = `<div class="loading-card">Picking an unsolved question from your bank…</div>`;
    const url = "/api/random-unsolved" + (excludeId ? "?exclude=" + encodeURIComponent(excludeId) : "");
    const { data } = await apiGet(url);
    randomItem = data;
    renderProgress(data);
    renderView();
  }

  tabDailyBtn.addEventListener("click", () => {
    mode = "daily";
    loadFeed();
  });
  tabRandomBtn.addEventListener("click", () => loadRandomUnsolved(randomItem ? randomItem.question.id : ""));

  generateDbBtn.addEventListener("click", async () => {
    const orig = generateDbBtn.textContent;
    generateDbBtn.textContent = "Generating…";
    generateDbBtn.disabled = true;
    try {
      const { data } = await apiPost("/api/generate");
      renderProgress(data);
      randomItem = data;
      mode = "random";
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
    groqKeyInput.value = "";
    const { data: cfg } = await apiGet("/api/config");
    voiceSelect.value = cfg.tts_voice || "en-US-AndrewMultilingualNeural";
    qualitySelect.value = cfg.quality || "l";
    providerSelect.value = cfg.provider || "auto";
    geminiKeyInput.placeholder = cfg.has_gemini ? "Saved ✓ (leave blank to keep)" : "Free key from aistudio.google.com";
    groqKeyInput.placeholder = cfg.has_groq ? "Saved ✓ (leave blank to keep)" : "Free key from console.groq.com";
    statusPills.innerHTML = `
      <span class="pop-tag">${cfg.has_github_bank ? "✓ GitHub Bank" : "Local Bank"}</span>
      <span class="pop-tag">${cfg.has_github_oauth ? "✓ GitHub Auth" : "Auth Unset"}</span>
      <span class="pop-tag">${cfg.has_postgres ? "✓ Postgres" : "SQLite Local"}</span>
      <span class="pop-tag">${cfg.has_video_base ? "✓ Video CDN" : "Local Manim"}</span>
    `;
    settingsModal.classList.remove("hidden");
  }

  document.getElementById("settingsBtn").addEventListener("click", openSettings);
  document.getElementById("closeSettingsBtn").addEventListener("click", () => settingsModal.classList.add("hidden"));
  settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) settingsModal.classList.add("hidden"); });

  document.getElementById("saveSettingsBtn").addEventListener("click", async () => {
    const payload = {
      tts_voice: voiceSelect.value,
      quality: qualitySelect.value,
      provider: providerSelect.value,
    };
    if (geminiKeyInput.value.trim()) payload.gemini_api_key = geminiKeyInput.value.trim();
    if (groqKeyInput.value.trim()) payload.groq_api_key = groqKeyInput.value.trim();
    const resp = await fetch("/api/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      videoUrlCache = {};
      settingsSavedMsg.textContent = "Saved!";
    }
  });

  async function loadAuth() {
    try {
      const { data } = await apiGet("/api/auth/me");
      if (data.user) {
        authSlot.innerHTML = `
          <div class="auth-chip">
            ${data.user.avatar_url ? `<img src="${esc(data.user.avatar_url)}" alt="" />` : ""}
            <span>@${esc(data.user.login)}</span>
            <a href="/api/auth/logout">Sign out</a>
          </div>
        `;
        if (data.user.is_admin) {
          adminReportsBtn.classList.remove("hidden");
          openReportsBadge.textContent = String(data.open_reports || 0);
        } else {
          adminReportsBtn.classList.add("hidden");
        }
      } else {
        adminReportsBtn.classList.add("hidden");
        authSlot.innerHTML = data.oauth_configured
          ? `<a class="ghost-btn" href="/api/auth/login">Sign in with GitHub</a>`
          : `<button class="ghost-btn" id="oauthHintBtn" title="Set GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET in Vercel">GitHub Login</button>`;
        const hb = document.getElementById("oauthHintBtn");
        if (hb) hb.addEventListener("click", () => alert("Set GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and SESSION_SECRET in Vercel Environment Variables to enable GitHub Login (only @dweep-js can view & fix reports)."));
      }
    } catch (_) {}
  }

  function renderReports(reports) {
    reportsList.innerHTML = "";
    if (!reports || !reports.length) {
      reportsList.innerHTML = `<div style="font-size:0.86rem;color:var(--muted);">No reports yet — everything looks clean!</div>`;
      return;
    }
    reports.forEach((r) => {
      const card = document.createElement("div");
      card.className = "rep-card" + (r.status === "resolved" ? " resolved" : "");
      card.innerHTML = `
        <div class="rep-meta">
          <span class="rep-reason">${esc(r.reason)} · ${esc(r.status.toUpperCase())}</span>
          <span>by @${esc(r.reporter)} · ${esc((r.created_at || "").replace("T", " "))}</span>
        </div>
        <div style="font-size:0.86rem;color:var(--text);"><b>${esc(r.title || r.question_id)}</b>: ${esc(r.question || "")}</div>
        ${r.note ? `<div style="font-size:0.82rem;color:var(--rose);">Note: ${esc(r.note)}</div>` : ""}
        <div class="rep-edit">
          <input class="js-fix-q" type="text" value="${esc(r.question || "")}" placeholder="Edit question text" />
          <input class="js-fix-a" type="text" value="${esc(r.answer_display || "")}" placeholder="Answer" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button class="btn accent js-fix-save" style="padding:6px 14px;font-size:0.8rem;">${r.status === "resolved" ? "Update Fix" : "Save Fix & Resolve"}</button>
        </div>
      `;
      card.querySelector(".js-fix-save").addEventListener("click", async () => {
        const resp = await fetch("/api/reports/fix", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            report_id: r.id,
            question_id: r.question_id,
            question: card.querySelector(".js-fix-q").value,
            answer_display: card.querySelector(".js-fix-a").value,
          }),
        });
        if (resp.ok) {
          const data = await resp.json();
          renderReports(data.reports);
          loadAuth();
          loadFeed();
        }
      });
      reportsList.appendChild(card);
    });
  }

  adminReportsBtn.addEventListener("click", async () => {
    const resp = await fetch("/api/reports");
    if (!resp.ok) return;
    const data = await resp.json();
    renderReports(data.reports);
    reportsModal.classList.remove("hidden");
  });
  document.getElementById("closeReportsBtn").addEventListener("click", () => reportsModal.classList.add("hidden"));
  reportsModal.addEventListener("click", (e) => { if (e.target === reportsModal) reportsModal.classList.add("hidden"); });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeVideo();
      settingsModal.classList.add("hidden");
      reportsModal.classList.add("hidden");
    }
  });

  if (!IS_TAURI && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  loadAuth();
  loadFeed();
})();
