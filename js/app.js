(function () {
  const Q = window.DailyMath.questions;
  const S = window.DailyMath.scenes;
  const E = window.DailyMath.engine;

  const STORAGE_KEY = "daily-proof-isc11-v1";
  const SPEEDS = [0.75, 1, 1.5, 2];

  // Anchor so 2026-12-31 opens on Day 1 and rotates smoothly every day after.
  function localDayNumber(date) {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }
  const ANCHOR_DAY = localDayNumber(new Date(2026, 11, 31));
  function getTodayIndex() {
    const diff = localDayNumber(new Date()) - ANCHOR_DAY;
    return ((diff % Q.length) + Q.length) % Q.length;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          solved: parsed.solved || {},
          streak: parsed.streak || 0,
          lastSolvedDay: parsed.lastSolvedDay ?? null,
        };
      }
    } catch (_) {}
    return { solved: {}, streak: 0, lastSolvedDay: null };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  const state = loadState();
  const todayIdx = getTodayIndex();
  let currentIdx = todayIdx;
  let playing = true;
  let speedIdx = 1;
  let elapsed = 0;
  let lastFrame = performance.now();
  let interactive = false;
  let sliderValues = {};
  let autoPausedOnce = false;
  let selectedOpt = null;
  let draggingTimeline = false;

  // DOM refs
  const canvas = document.getElementById("mathCanvas");
  const ctx = canvas.getContext("2d");
  const dayLabel = document.getElementById("dayLabel");
  const dateLabel = document.getElementById("dateLabel");
  const streakCount = document.getElementById("streakCount");
  const actBadge = document.getElementById("actBadge");
  const stageTitle = document.getElementById("stageTitle");
  const captionStep = document.getElementById("captionStep");
  const captionText = document.getElementById("captionText");
  const pausePrompt = document.getElementById("pausePrompt");
  const playPauseBtn = document.getElementById("playPauseBtn");
  const playIcon = document.getElementById("playIcon");
  const pauseIcon = document.getElementById("pauseIcon");
  const replayBtn = document.getElementById("replayBtn");
  const speedBtn = document.getElementById("speedBtn");
  const timeReadout = document.getElementById("timeReadout");
  const timelineTrack = document.getElementById("timelineTrack");
  const timelineFill = document.getElementById("timelineFill");
  const timelineThumb = document.getElementById("timelineThumb");
  const timelineMarkers = document.getElementById("timelineMarkers");
  const actLabels = document.getElementById("actLabels");
  const labHint = document.getElementById("labHint");
  const slidersGrid = document.getElementById("slidersGrid");
  const resetLabBtn = document.getElementById("resetLabBtn");
  const chapterTag = document.getElementById("chapterTag");
  const diffBadge = document.getElementById("diffBadge");
  const qTitle = document.getElementById("qTitle");
  const qPrompt = document.getElementById("qPrompt");
  const optionsList = document.getElementById("optionsList");
  const feedbackBox = document.getElementById("feedbackBox");
  const hintBtn = document.getElementById("hintBtn");
  const proofBtn = document.getElementById("proofBtn");
  const hintCard = document.getElementById("hintCard");
  const hintText = document.getElementById("hintText");
  const solutionCard = document.getElementById("solutionCard");
  const solutionText = document.getElementById("solutionText");
  const archiveModal = document.getElementById("archiveModal");
  const archiveGrid = document.getElementById("archiveGrid");
  const solvedSummary = document.getElementById("solvedSummary");
  const solvedBar = document.getElementById("solvedBar");

  let cssW = 960;
  let cssH = 540;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssW = rect.width;
    cssH = rect.height;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderFrame();
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  function formatShortDate(d) {
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }

  function getActiveAct(q, t) {
    let idx = 0;
    for (let i = 0; i < q.acts.length; i++) {
      if (t >= q.acts[i].t) idx = i;
    }
    return { idx, act: q.acts[idx] };
  }

  function updatePlayIcons() {
    if (playing) {
      playIcon.classList.add("hidden");
      pauseIcon.classList.remove("hidden");
    } else {
      playIcon.classList.remove("hidden");
      pauseIcon.classList.add("hidden");
    }
  }

  function updateStreakUI() {
    streakCount.textContent = String(state.streak || 0);
  }

  function syncPlayerUI() {
    const q = Q[currentIdx];
    const pct = E.clamp(elapsed / q.duration, 0, 1) * 100;
    timelineFill.style.width = pct + "%";
    timelineThumb.style.left = pct + "%";
    timeReadout.textContent = formatTime(elapsed) + " / " + formatTime(q.duration);

    if (interactive) {
      actBadge.textContent = "Interactive Lab";
      captionStep.textContent = "∞";
      captionText.textContent = q.labHint;
    } else {
      const { idx, act } = getActiveAct(q, elapsed);
      actBadge.textContent = act.name;
      captionStep.textContent = String(idx + 1);
      captionText.textContent = act.caption;
      const btns = actLabels.querySelectorAll(".act-btn");
      btns.forEach((b, i) => b.classList.toggle("active", i === idx));
    }
  }

  function buildSliders(q) {
    slidersGrid.innerHTML = "";
    sliderValues = {};
    (q.sliders || []).forEach((sl) => {
      sliderValues[sl.id] = sl.default;
      const wrap = document.createElement("div");
      wrap.className = "slider-item";

      const row = document.createElement("div");
      row.className = "slider-row";
      const name = document.createElement("span");
      name.className = "slider-name";
      name.textContent = sl.label;
      const val = document.createElement("span");
      val.className = "slider-val";
      val.textContent = sl.fmt ? sl.fmt(sl.default) : String(sl.default);
      row.appendChild(name);
      row.appendChild(val);

      const input = document.createElement("input");
      input.type = "range";
      input.min = sl.min;
      input.max = sl.max;
      input.step = sl.step;
      input.value = sl.default;
      input.addEventListener("input", () => {
        const num = parseFloat(input.value);
        sliderValues[sl.id] = num;
        val.textContent = sl.fmt ? sl.fmt(num) : String(num);
        interactive = true;
        playing = false;
        pausePrompt.classList.add("hidden");
        updatePlayIcons();
        syncPlayerUI();
        renderFrame();
      });

      wrap.appendChild(row);
      wrap.appendChild(input);
      slidersGrid.appendChild(wrap);
    });
    labHint.textContent = q.labHint || "Drag a slider to explore live";
  }

  function buildTimeline(q) {
    timelineMarkers.innerHTML = "";
    actLabels.innerHTML = "";
    q.acts.forEach((act, i) => {
      const pct = (act.t / q.duration) * 100;
      if (i > 0) {
        const tick = document.createElement("span");
        tick.className = "timeline-tick";
        tick.style.left = pct + "%";
        timelineMarkers.appendChild(tick);
      }
      const btn = document.createElement("button");
      btn.className = "act-btn";
      btn.textContent = act.label;
      btn.addEventListener("click", () => {
        jumpTo(act.t, true);
      });
      actLabels.appendChild(btn);
    });
  }

  function renderOptions(q) {
    optionsList.innerHTML = "";
    const letters = ["A", "B", "C", "D"];
    const solvedAlready = state.solved[q.id];
    q.options.forEach((optHtml, idx) => {
      const btn = document.createElement("button");
      btn.className = "opt-btn";
      btn.type = "button";
      btn.innerHTML = `<span class="opt-key">${letters[idx]}</span><span>${optHtml}</span>`;
      if (solvedAlready !== undefined) {
        if (idx === q.answer) btn.classList.add("correct");
        else if (idx === solvedAlready && solvedAlready !== q.answer) btn.classList.add("wrong");
      } else if (selectedOpt === idx) {
        btn.classList.add(idx === q.answer ? "correct" : "wrong");
      }
      btn.addEventListener("click", () => handleAnswer(idx));
      optionsList.appendChild(btn);
    });
  }

  function handleAnswer(idx) {
    const q = Q[currentIdx];
    selectedOpt = idx;
    const isCorrect = idx === q.answer;

    const btns = optionsList.querySelectorAll(".opt-btn");
    btns.forEach((b, i) => {
      b.classList.remove("correct", "wrong");
      if (i === idx) b.classList.add(isCorrect ? "correct" : "wrong");
      if (isCorrect && i === q.answer) b.classList.add("correct");
    });

    feedbackBox.classList.remove("hidden", "ok", "err");
    if (isCorrect) {
      feedbackBox.classList.add("ok");
      feedbackBox.innerHTML = "<b>Spot on!</b> Watch the full visual proof on the left — or drag the sliders to test edge cases.";
      solutionCard.classList.remove("hidden");
      pausePrompt.classList.add("hidden");

      const firstTime = state.solved[q.id] === undefined;
      state.solved[q.id] = idx;
      if (firstTime) {
        const todayNum = localDayNumber(new Date());
        if (state.lastSolvedDay === todayNum) {
          // already counted today
        } else if (state.lastSolvedDay === todayNum - 1) {
          state.streak = (state.streak || 0) + 1;
          state.lastSolvedDay = todayNum;
        } else {
          state.streak = 1;
          state.lastSolvedDay = todayNum;
        }
      }
      saveState();
      updateStreakUI();

      // Auto-advance past pause so the proof animates cleanly!
      if (elapsed < q.pauseAt + 0.2) {
        autoPausedOnce = true;
        jumpTo(q.acts[2] ? q.acts[2].t : q.pauseAt, true);
      }
    } else {
      feedbackBox.classList.add("err");
      feedbackBox.innerHTML = "Not quite — try peeking at the <b>Hint</b> act or testing the sliders before guessing again.";
    }
  }

  function loadQuestion(idx) {
    currentIdx = ((idx % Q.length) + Q.length) % Q.length;
    const q = Q[currentIdx];

    // Header
    dayLabel.textContent = `Day ${q.day} / ${Q.length}`;
    dateLabel.textContent = currentIdx === todayIdx ? "Today · " + formatShortDate(new Date()) : q.chapter;

    // Question panel
    chapterTag.textContent = q.chapter;
    diffBadge.textContent = q.difficulty;
    diffBadge.className = "diff-badge " + q.difficulty.toLowerCase();
    qTitle.textContent = q.title;
    qPrompt.innerHTML = q.promptHtml;
    stageTitle.textContent = q.stageTitle;
    hintText.innerHTML = q.hintHtml;
    solutionText.innerHTML = q.solutionHtml;

    const alreadySolved = state.solved[q.id] !== undefined;
    selectedOpt = alreadySolved ? state.solved[q.id] : null;
    hintCard.classList.add("hidden");
    solutionCard.classList.toggle("hidden", !alreadySolved);
    feedbackBox.classList.add("hidden");
    pausePrompt.classList.add("hidden");

    renderOptions(q);
    buildTimeline(q);
    buildSliders(q);

    // Reset player state
    elapsed = 0;
    interactive = false;
    autoPausedOnce = alreadySolved; // don't re-interrupt already solved problems
    playing = true;
    lastFrame = performance.now();
    updatePlayIcons();
    syncPlayerUI();
    renderFrame();
  }

  function jumpTo(timeSec, shouldPlay) {
    const q = Q[currentIdx];
    elapsed = E.clamp(timeSec, 0, q.duration);
    interactive = false;
    autoPausedOnce = elapsed >= q.pauseAt || autoPausedOnce;
    pausePrompt.classList.add("hidden");
    if (shouldPlay !== undefined) {
      playing = shouldPlay;
      updatePlayIcons();
    }
    lastFrame = performance.now();
    syncPlayerUI();
    renderFrame();
  }

  function togglePlay() {
    const q = Q[currentIdx];
    if (interactive) {
      interactive = false;
      playing = true;
      lastFrame = performance.now();
      updatePlayIcons();
      syncPlayerUI();
      renderFrame();
      return;
    }
    if (elapsed >= q.duration - 0.05) {
      elapsed = 0;
      autoPausedOnce = true;
    }
    playing = !playing;
    if (playing) pausePrompt.classList.add("hidden");
    lastFrame = performance.now();
    updatePlayIcons();
  }

  function renderFrame() {
    const q = Q[currentIdx];
    const fn = S[q.id];
    if (fn) {
      ctx.clearRect(0, 0, cssW, cssH);
      fn(ctx, cssW, cssH, elapsed, sliderValues, interactive);
    }
  }

  function tick(now) {
    const dt = Math.min(0.08, (now - lastFrame) / 1000);
    lastFrame = now;

    if (playing && !interactive && !draggingTimeline) {
      const q = Q[currentIdx];
      const prev = elapsed;
      elapsed += dt * SPEEDS[speedIdx];

      // Gentle spoiler-free pause right after Act 1 Setup
      if (!autoPausedOnce && prev < q.pauseAt && elapsed >= q.pauseAt) {
        elapsed = q.pauseAt;
        playing = false;
        autoPausedOnce = true;
        updatePlayIcons();
        pausePrompt.classList.remove("hidden");
      }

      if (elapsed >= q.duration) {
        elapsed = q.duration;
        playing = false;
        updatePlayIcons();
        solutionCard.classList.remove("hidden");
      }
      syncPlayerUI();
    }

    renderFrame();
    requestAnimationFrame(tick);
  }

  // Timeline scrubbing
  function scrubFromClientX(clientX) {
    const rect = timelineTrack.getBoundingClientRect();
    const frac = E.clamp((clientX - rect.left) / rect.width, 0, 1);
    const q = Q[currentIdx];
    elapsed = frac * q.duration;
    interactive = false;
    autoPausedOnce = true;
    pausePrompt.classList.add("hidden");
    syncPlayerUI();
    renderFrame();
  }

  timelineTrack.addEventListener("pointerdown", (e) => {
    draggingTimeline = true;
    timelineTrack.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  });
  timelineTrack.addEventListener("pointermove", (e) => {
    if (!draggingTimeline) return;
    scrubFromClientX(e.clientX);
  });
  timelineTrack.addEventListener("pointerup", () => {
    draggingTimeline = false;
  });

  // Archive modal
  function openArchive() {
    const solvedCount = Q.filter((q) => state.solved[q.id] !== undefined).length;
    solvedSummary.textContent = `${solvedCount} / ${Q.length} solved`;
    solvedBar.style.width = `${(solvedCount / Q.length) * 100}%`;

    archiveGrid.innerHTML = "";
    Q.forEach((q, idx) => {
      const done = state.solved[q.id] !== undefined;
      const card = document.createElement("button");
      card.className = "archive-card" + (idx === currentIdx ? " active" : "") + (done ? " solved" : "");
      card.innerHTML = `
        <div class="ac-top">
          <span>Day ${q.day}${idx === todayIdx ? " · Today" : ""}</span>
          <span>${done ? '<span class="ac-done">✓ Solved</span>' : q.difficulty}</span>
        </div>
        <div class="ac-chapter">${q.chapter}</div>
        <div class="ac-title">${q.title}</div>
      `;
      card.addEventListener("click", () => {
        archiveModal.classList.add("hidden");
        loadQuestion(idx);
      });
      archiveGrid.appendChild(card);
    });
    archiveModal.classList.remove("hidden");
  }

  // Controls binding
  playPauseBtn.addEventListener("click", togglePlay);
  replayBtn.addEventListener("click", () => {
    autoPausedOnce = true;
    jumpTo(0, true);
  });
  speedBtn.addEventListener("click", () => {
    speedIdx = (speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = SPEEDS[speedIdx] + "×";
  });
  resetLabBtn.addEventListener("click", () => {
    const q = Q[currentIdx];
    buildSliders(q);
    interactive = false;
    syncPlayerUI();
    renderFrame();
  });

  document.getElementById("prevDayBtn").addEventListener("click", () => loadQuestion(currentIdx - 1));
  document.getElementById("nextDayBtn").addEventListener("click", () => loadQuestion(currentIdx + 1));
  document.getElementById("todayPillBtn").addEventListener("click", openArchive);
  document.getElementById("archiveBtn").addEventListener("click", openArchive);
  document.getElementById("closeArchiveBtn").addEventListener("click", () => archiveModal.classList.add("hidden"));
  document.getElementById("jumpTodayBtn").addEventListener("click", () => {
    archiveModal.classList.add("hidden");
    loadQuestion(todayIdx);
  });
  archiveModal.addEventListener("click", (e) => {
    if (e.target === archiveModal) archiveModal.classList.add("hidden");
  });

  function showHintAndPlay() {
    const q = Q[currentIdx];
    hintCard.classList.remove("hidden");
    jumpTo(q.acts[1] ? q.acts[1].t : q.pauseAt, true);
  }
  function revealProofAndPlay() {
    const q = Q[currentIdx];
    hintCard.classList.remove("hidden");
    solutionCard.classList.remove("hidden");
    jumpTo(q.acts[2] ? q.acts[2].t : q.pauseAt, true);
  }

  hintBtn.addEventListener("click", showHintAndPlay);
  proofBtn.addEventListener("click", revealProofAndPlay);
  document.getElementById("pauseHintBtn").addEventListener("click", showHintAndPlay);
  document.getElementById("pauseProofBtn").addEventListener("click", revealProofAndPlay);

  // Keyboard shortcuts
  window.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === " ") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "r" || e.key === "R") {
      autoPausedOnce = true;
      jumpTo(0, true);
    } else if (e.key === "h" || e.key === "H") {
      showHintAndPlay();
    } else if (e.key === "ArrowLeft") {
      loadQuestion(currentIdx - 1);
    } else if (e.key === "ArrowRight") {
      loadQuestion(currentIdx + 1);
    } else if (e.key === "Escape") {
      archiveModal.classList.add("hidden");
    }
  });

  // Resize handling
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(resizeCanvas).observe(canvas.parentElement);
  }
  window.addEventListener("resize", resizeCanvas);

  // Init
  updateStreakUI();
  resizeCanvas();
  loadQuestion(todayIdx);
  requestAnimationFrame(tick);
})();
