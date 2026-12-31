/**
 * Mathle Presentation Player — Crisp Vector SVG + KaTeX Slide Engine
 * Dedicated slide layout (header / unobstructed diagram / equation + caption),
 * true per-step animations, reliable stroke lengths, exact smart KaTeX formatting,
 * Black/White themes, pre-fetched Neural TTS, and native display refresh rate FPS.
 */
(function () {
  const VW = 960;
  const VH = 380;
  const STEP_SEC = 10.5;
  const MIN_VIDEO_SEC = 66; // always comfortably over 1 minute, focused & concise

  const THEMES = {
    black: {
      bg: "#000000",
      chrome: "#0b0b0f",
      panel: "#111218",
      panelBorder: "rgba(255, 255, 255, 0.13)",
      ink: "#f4f5f9",
      muted: "#9aa0b4",
      grid: "rgba(255, 255, 255, 0.065)",
      axis: "#7f869d",
      blue: "#58c4dd",
      yellow: "#f7d969",
      teal: "#5cd0b3",
      coral: "#fc6255",
      green: "#83c167",
      purple: "#c4a7e7",
      dim: "#232530",
      fillAlpha: 0.2,
    },
    white: {
      bg: "#ffffff",
      chrome: "#f7f8fb",
      panel: "#f3f5fa",
      panelBorder: "rgba(17, 19, 24, 0.12)",
      ink: "#111318",
      muted: "#5b6275",
      grid: "rgba(17, 19, 24, 0.065)",
      axis: "#6c7387",
      blue: "#0b6e99",
      yellow: "#a86400",
      teal: "#0a7a64",
      coral: "#c9342b",
      green: "#26731d",
      purple: "#6b4699",
      dim: "#e2e6f0",
      fillAlpha: 0.14,
    },
  };

  // Easing helpers
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const seg = (t, a, b) => clamp((t - a) / Math.max(0.0001, b - a));
  // Step-locked choreography helper: ties an animation beat directly to spoken step `s`!
  const at = (stepIdx, stepU, s, a = 0.06, b = 0.88) =>
    stepIdx < s ? 0 : (stepIdx > s ? 1 : seg(stepU, a, b));
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOut = (t) => {
    const x = clamp(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeOutBack = (t) => {
    const x = clamp(t);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };
  const lerp = (a, b, t) => a + (b - a) * t;

  const SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
  const supStr = (n) => String(n).replace(/\d/g, (d) => SUP[d] || d);

  const NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs = {}, parent = null) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  }

  function txt(str, x, y, attrs = {}, parent = null) {
    const n = el("text", Object.assign({
      x,
      y,
      "font-family": '"STIX Two Text", "Liberation Serif", Georgia, serif',
      "text-anchor": "middle",
      "dominant-baseline": "central",
    }, attrs), parent);
    n.textContent = str;
    return n;
  }

  // Reliable stroke length calculation (never breaks on hidden/unmeasured SVGs!)
  function strokeLen(node) {
    if (node._len && node._len > 1) return node._len;
    const tag = (node.tagName || "").toLowerCase();
    let len = 0;
    if (tag === "line") {
      len = Math.hypot(
        Number(node.getAttribute("x2")) - Number(node.getAttribute("x1")),
        Number(node.getAttribute("y2")) - Number(node.getAttribute("y1"))
      );
    } else if (tag === "circle") {
      len = 2 * Math.PI * Number(node.getAttribute("r") || 0);
    } else if (tag === "rect") {
      len = 2 * (Number(node.getAttribute("width") || 0) + Number(node.getAttribute("height") || 0));
    }
    if (!len || len < 1) {
      try { len = node.getTotalLength(); } catch (_) { len = 0; }
    }
    if (!len || len < 1) len = 600;
    node._len = len;
    return len;
  }

  function drawStroke(node, p) {
    const v = easeInOut(p);
    const len = strokeLen(node);
    node.style.strokeDasharray = `${len}`;
    node.style.strokeDashoffset = `${len * (1 - v)}`;
    node.style.opacity = v > 0.005 ? "1" : "0";
  }

  function fade(node, p, dy = 0) {
    const v = easeOut(p);
    node.style.opacity = `${v}`;
    if (dy !== 0) node.setAttribute("transform", `translate(0 ${((1 - v) * dy).toFixed(2)})`);
  }

  function pop(node, cx, cy, p) {
    const v = easeOutBack(p);
    node.style.opacity = `${clamp(p * 3)}`;
    node.setAttribute("transform", `translate(${cx} ${cy}) scale(${Math.max(0.001, v).toFixed(3)}) translate(${-cx} ${-cy})`);
  }

  function addGrid(g, T, step = 48) {
    const gg = el("g", {}, g);
    for (let x = step; x < VW; x += step) {
      el("line", { x1: x, y1: 0, x2: x, y2: VH, stroke: T.grid, "stroke-width": 1 }, gg);
    }
    for (let y = step; y < VH; y += step) {
      el("line", { x1: 0, y1: y, x2: VW, y2: y, stroke: T.grid, "stroke-width": 1 }, gg);
    }
    return gg;
  }

  function addAxes(g, T, cx, cy, xMin, xMax, yMin, yMax) {
    const ag = el("g", {}, g);
    el("line", { x1: xMin, y1: cy, x2: xMax, y2: cy, stroke: T.axis, "stroke-width": 2, "stroke-linecap": "round" }, ag);
    el("line", { x1: cx, y1: yMax, x2: cx, y2: yMin, stroke: T.axis, "stroke-width": 2, "stroke-linecap": "round" }, ag);
    el("polygon", { points: `${xMax + 8},${cy} ${xMax - 5},${cy - 4.5} ${xMax - 5},${cy + 4.5}`, fill: T.axis }, ag);
    el("polygon", { points: `${cx},${yMin - 8} ${cx - 4.5},${yMin + 5} ${cx + 4.5},${yMin + 5}`, fill: T.axis }, ag);
    return ag;
  }

  function rightAngle(g, x, y, dx1, dy1, dx2, dy2, s, color) {
    const p1 = `${x + dx1 * s},${y + dy1 * s}`;
    const p2 = `${x + (dx1 + dx2) * s},${y + (dy1 + dy2) * s}`;
    const p3 = `${x + dx2 * s},${y + dy2 * s}`;
    return el("polyline", { points: `${p1} ${p2} ${p3}`, fill: "none", stroke: color, "stroke-width": 2.2 }, g);
  }

  function arcPath(cx, cy, r, a0, a1) {
    const x0 = cx + r * Math.cos(a0), y0 = cy - r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1), y1 = cy - r * Math.sin(a1);
    const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    const sweep = a1 > a0 ? 0 : 1;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  // -------------------------------------------------------------------------
  // Smart Equation & Text Formatter — NEVER jams English prose into KaTeX!
  // -------------------------------------------------------------------------
  const MATH_WORDS = new Set([
    "sin", "cos", "tan", "cot", "sec", "csc", "log", "ln", "exp", "lim",
    "mod", "min", "max", "gcd", "lcm", "sum", "area", "det", "deg",
  ]);

  function isProseText(s) {
    const words = String(s || "").match(/[A-Za-z]{3,}/g) || [];
    let nonMath = 0;
    for (const w of words) {
      if (!MATH_WORDS.has(w.toLowerCase())) nonMath += 1;
    }
    // Any line with 2+ ordinary English words is editorial prose, NOT pure KaTeX!
    return nonMath >= 2;
  }

  function toTex(raw) {
    let s = String(raw || "")
      .replace(/−/g, "-")
      .replace(/′/g, "\\prime ")
      .replace(/→/g, "\\to ")
      .replace(/⇒/g, "\\implies ")
      .replace(/≥/g, "\\ge ")
      .replace(/≤/g, "\\le ")
      .replace(/≠/g, "\\ne ")
      .replace(/≡/g, "\\equiv ")
      .replace(/∪/g, "\\cup ")
      .replace(/∩/g, "\\cap ")
      .replace(/∈/g, "\\in ")
      .replace(/∞/g, "\\infty ")
      .replace(/·/g, "\\cdot ")
      .replace(/×/g, "\\times ")
      .replace(/±/g, "\\pm ")
      .replace(/Δ/g, "\\Delta ")
      .replace(/θ/g, "\\theta ")
      .replace(/α/g, "\\alpha ")
      .replace(/β/g, "\\beta ")
      .replace(/π/g, "\\pi ")
      .replace(/√\(([^)]+)\)/g, "\\sqrt{$1}")
      .replace(/√([0-9a-zA-Z]+)/g, "\\sqrt{$1}")
      // Wrap parenthesized and multi-character exponents in braces!
      .replace(/\^\(([^)]+)\)/g, "^{$1}")
      .replace(/\^([0-9a-zA-Z]{2,})/g, "^{$1}")
      .replace(/¹/g, "^1")
      .replace(/²/g, "^2")
      .replace(/³/g, "^3")
      .replace(/⁴/g, "^4")
      .replace(/₁/g, "_1")
      .replace(/₂/g, "_2")
      .replace(/lim\s*\(([^)]+)\)/g, "\\lim_{$1}")
      .replace(/\bsin\b/g, "\\sin")
      .replace(/\bcos\b/g, "\\cos")
      .replace(/\btan\b/g, "\\tan")
      .replace(/\bmod\b/g, "\\bmod")
      .replace(/\bOverlap\b/g, "\\text{Overlap}")
      .replace(/\bArea\b/g, "\\text{Area}")
      .replace(/\bAnswer\b/g, "\\text{Answer}")
      .replace(/\bunits\b/g, "\\text{ units}")
      .replace(/\bstudents\b/g, "\\text{ students}");
    return s;
  }

  function renderEquation(container, rawEq, T) {
    container.innerHTML = "";
    const text = String(rawEq || "").trim();
    if (!text) return;

    // Split "Label:   math" OR "Question?   math" into clean sans label + crisp KaTeX!
    const splitMatch = text.match(/^([A-Za-z][A-Za-z0-9\s/()−',-]{1,36}[:?])\s{2,}(.+)$/);
    if (splitMatch && !isProseText(splitMatch[2])) {
      const lbl = document.createElement("span");
      lbl.className = "eq-kicker";
      lbl.style.color = T.muted;
      lbl.textContent = splitMatch[1].replace(/:$/, "").trim();
      const mathSpan = document.createElement("span");
      mathSpan.className = "eq-math";
      mathSpan.style.color = T.yellow;
      renderPureMath(mathSpan, splitMatch[2].trim(), T.yellow);
      container.appendChild(lbl);
      container.appendChild(mathSpan);
      return;
    }

    // Also split "math expression   ⇒   math" or "prose   ⇒   math" when prose precedes ⇒
    const arrowParts = text.split(/\s{2,}⇒\s{2,}/);
    if (arrowParts.length === 2 && isProseText(arrowParts[0]) && !isProseText(arrowParts[1])) {
      const p = document.createElement("span");
      p.className = "eq-prose";
      p.style.color = T.ink;
      p.textContent = arrowParts[0].trim();
      const arrow = document.createElement("span");
      arrow.className = "eq-math";
      arrow.style.color = T.muted;
      arrow.textContent = "⇒";
      const mathSpan = document.createElement("span");
      mathSpan.className = "eq-math";
      renderPureMath(mathSpan, arrowParts[1].trim(), T.yellow);
      container.appendChild(p);
      container.appendChild(arrow);
      container.appendChild(mathSpan);
      return;
    }

    // Ensure pure-math fallback also protects multi-word prose even with 1 word + punctuation
    if (text.includes("?") && isProseText(text.replace(/\?/g, " "))) {
      const p = document.createElement("span");
      p.className = "eq-prose";
      p.style.color = T.ink;
      p.textContent = text;
      container.appendChild(p);
      return;
    }

    if (isProseText(text)) {
      // Render editorial slide statement cleanly with real spacing!
      const p = document.createElement("span");
      p.className = "eq-prose";
      p.style.color = T.ink;
      p.textContent = text;
      container.appendChild(p);
      return;
    }

    const mathSpan = document.createElement("span");
    mathSpan.className = "eq-math";
    mathSpan.style.color = T.yellow;
    renderPureMath(mathSpan, text, T.yellow);
    container.appendChild(mathSpan);
  }

  function renderPureMath(elNode, expr, color) {
    elNode.style.color = color;
    if (window.katex && window.katex.render) {
      try {
        window.katex.render(toTex(expr), elNode, {
          displayMode: false,
          throwOnError: false,
          strict: false,
        });
        return;
      } catch (_) {}
    }
    elNode.textContent = expr;
  }

  // -------------------------------------------------------------------------
  // Scene Builders — Centered inside unobstructed 960 × 380 slide canvas!
  // Each returns { update(globalU, stepIdx, stepU) }
  // -------------------------------------------------------------------------
  function buildScene(svg, vis, q, T) {
    svg.innerHTML = "";
    const root = el("g", {}, svg);
    el("rect", { x: 0, y: 0, width: VW, height: VH, fill: T.bg }, root);
    const grid = addGrid(root, T, 48);
    const stage = el("g", {}, root);
    const t = (vis && vis.type) || "generic";

    if (t === "trig_double") {
      const a = vis.a || 3, b = vis.b || 4, c = vis.c || 5;
      const sc = 135 / Math.max(a, b);
      const Bx = 450, By = 190;
      const Ax = Bx - b * sc * 1.15;
      const Cy = By - a * sc * 0.92;
      const C2y = By + a * sc * 0.92;
      const theta = Math.atan2(By - Cy, Bx - Ax);

      const tri1 = el("polygon", { points: `${Ax},${By} ${Bx},${By} ${Bx},${Cy}`, fill: T.blue, "fill-opacity": 0 }, stage);
      const tri2 = el("polygon", { points: `${Ax},${By} ${Bx},${By} ${Bx},${C2y}`, fill: T.purple, "fill-opacity": 0 }, stage);
      const sAB = el("line", { x1: Ax, y1: By, x2: Bx, y2: By, stroke: T.teal, "stroke-width": 3.8, "stroke-linecap": "round" }, stage);
      const sBC = el("line", { x1: Bx, y1: By, x2: Bx, y2: Cy, stroke: T.coral, "stroke-width": 3.8, "stroke-linecap": "round" }, stage);
      const sAC = el("line", { x1: Ax, y1: By, x2: Bx, y2: Cy, stroke: T.ink, "stroke-width": 3.8, "stroke-linecap": "round" }, stage);
      const sBC2 = el("line", { x1: Bx, y1: By, x2: Bx, y2: C2y, stroke: T.coral, "stroke-width": 3.2, "stroke-dasharray": "7 6" }, stage);
      const sAC2 = el("line", { x1: Ax, y1: By, x2: Bx, y2: C2y, stroke: T.purple, "stroke-width": 3.5, "stroke-dasharray": "7 6" }, stage);
      const ra = rightAngle(stage, Bx, By, -1, 0, 0, -1, 16, T.yellow);
      const arc1 = el("path", { d: arcPath(Ax, By, 48, 0, theta), fill: "none", stroke: T.yellow, "stroke-width": 3 }, stage);
      const arc2 = el("path", { d: arcPath(Ax, By, 68, -theta, theta), fill: "none", stroke: T.yellow, "stroke-width": 3 }, stage);

      const dA = el("circle", { cx: Ax, cy: By, r: 6, fill: T.yellow }, stage);
      const dB = el("circle", { cx: Bx, cy: By, r: 5.5, fill: T.teal }, stage);
      const dC = el("circle", { cx: Bx, cy: Cy, r: 5.5, fill: T.coral }, stage);
      const dC2 = el("circle", { cx: Bx, cy: C2y, r: 5.5, fill: T.purple }, stage);

      const lA = txt("A", Ax - 22, By, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, stage);
      const lB = txt("B", Bx + 22, By, { fill: T.teal, "font-size": 22, "font-weight": 700 }, stage);
      const lC = txt("C", Bx + 22, Cy - 6, { fill: T.coral, "font-size": 22, "font-weight": 700 }, stage);
      const lC2 = txt("C′", Bx + 24, C2y + 6, { fill: T.purple, "font-size": 22, "font-weight": 700 }, stage);
      const lSideA = txt(`a = ${a}`, Bx + 56, (By + Cy) / 2, { fill: T.coral, "font-size": 19 }, stage);
      const lSideB = txt(`b = ${b}`, (Ax + Bx) / 2, By + 24, { fill: T.teal, "font-size": 19 }, stage);
      const lSideC = txt(`c = ${c}`, (Ax + Bx) / 2 - 28, (By + Cy) / 2 - 18, { fill: T.ink, "font-size": 19 }, stage);
      const lTh = txt("θ", Ax + 64, By - 19, { fill: T.yellow, "font-size": 20, "font-style": "italic" }, stage);
      const l2Th = txt("2θ", Ax + 92, By, { fill: T.yellow, "font-size": 21, "font-weight": 700 }, stage);

      const card = el("g", {}, stage);
      el("rect", { x: 600, y: 112, width: 270, height: 156, rx: 10, fill: T.panel, stroke: T.panelBorder, "stroke-width": 1.5 }, card);
      txt("TRIANGLE RATIOS", 735, 138, { fill: T.muted, "font-size": 12, "font-family": "Inter, sans-serif", "font-weight": 700, "letter-spacing": 1.5 }, card);
      txt(`sin θ = ${a} / ${c}`, 735, 174, { fill: T.coral, "font-size": 22 }, card);
      txt(`cos θ = ${b} / ${c}`, 735, 208, { fill: T.teal, "font-size": 22 }, card);
      txt("Area(ACC′) = ab = ½c² sin 2θ", 735, 244, { fill: T.yellow, "font-size": 16 }, card);

      return {
        update(u, sIdx = 0, sU = u) {
          // Step 0: Draw right triangle ABC with labeled sides & angle θ
          drawStroke(sAB, at(sIdx, sU, 0, 0.04, 0.32));
          drawStroke(sBC, at(sIdx, sU, 0, 0.22, 0.50));
          drawStroke(sAC, at(sIdx, sU, 0, 0.40, 0.68));
          fade(ra, at(sIdx, sU, 0, 0.52, 0.72));
          pop(dA, Ax, By, at(sIdx, sU, 0, 0.12, 0.30));
          pop(dB, Bx, By, at(sIdx, sU, 0, 0.28, 0.46));
          pop(dC, Bx, Cy, at(sIdx, sU, 0, 0.46, 0.64));
          fade(lA, at(sIdx, sU, 0, 0.20, 0.40));
          fade(lB, at(sIdx, sU, 0, 0.36, 0.56));
          fade(lC, at(sIdx, sU, 0, 0.52, 0.72));
          fade(lSideA, at(sIdx, sU, 0, 0.58, 0.78));
          fade(lSideC, at(sIdx, sU, 0, 0.64, 0.84));
          drawStroke(arc1, at(sIdx, sU, 0, 0.64, 0.86));
          fade(lTh, at(sIdx, sU, 0, 0.74, 0.92));

          // Step 1: Pythagoras reveals base AB = b and fills triangle ABC
          fade(lSideB, at(sIdx, sU, 1, 0.25, 0.65));
          tri1.setAttribute("fill-opacity", `${T.fillAlpha * easeOut(at(sIdx, sU, 1, 0.18, 0.65))}`);

          // Step 2: Mirror triangle across AB to form isosceles ACC′ and angle 2θ!
          drawStroke(sBC2, at(sIdx, sU, 2, 0.10, 0.45));
          drawStroke(sAC2, at(sIdx, sU, 2, 0.28, 0.64));
          pop(dC2, Bx, C2y, at(sIdx, sU, 2, 0.46, 0.68));
          fade(lC2, at(sIdx, sU, 2, 0.54, 0.74));
          tri2.setAttribute("fill-opacity", `${T.fillAlpha * easeOut(at(sIdx, sU, 2, 0.45, 0.80))}`);
          drawStroke(arc2, at(sIdx, sU, 2, 0.56, 0.84));
          fade(l2Th, at(sIdx, sU, 2, 0.72, 0.92));

          // Step 3+: Show ratio & area summary card
          fade(card, at(sIdx, sU, 3, 0.10, 0.55), 10);
        },
      };
    }

    if (t === "limit_sinc") {
      const a = vis.a || 3, b = vis.b || 2;
      const ratio = a / b;
      const cx = 480, cy = 278, sx = 115, sy = 155 / Math.max(1, ratio * 0.8);
      const axes = addAxes(stage, T, cx, cy, 120, 840, 44, 336);
      let d = "";
      for (let i = -180; i <= 180; i++) {
        const x = (i / 180) * 3.0;
        const y = Math.abs(x) < 1e-3 ? ratio : Math.sin(a * x) / (b * x);
        d += (i === -180 ? "M" : "L") + (cx + x * sx).toFixed(2) + "," + (cy - y * sy).toFixed(2);
      }
      const hy = cy - ratio * sy;
      const guide = el("line", { x1: 220, y1: hy, x2: 740, y2: hy, stroke: T.yellow, "stroke-width": 1.8, "stroke-dasharray": "7 6" }, stage);
      const curve = el("path", { d, fill: "none", stroke: T.blue, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const hole = el("circle", { cx, cy: hy, r: 9, fill: T.bg, stroke: T.yellow, "stroke-width": 3.4 }, stage);
      const ring = el("circle", { cx, cy: hy, r: 16, fill: "none", stroke: T.yellow, "stroke-width": 2.4 }, stage);
      const dotL = el("circle", { cx: cx - 180, cy, r: 7, fill: T.coral }, stage);
      const dotR = el("circle", { cx: cx + 180, cy, r: 7, fill: T.teal }, stage);
      const lbl = txt(`y → ${a} / ${b}`, cx + 88, hy - 22, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);
      const xLbl = txt("x", 858, cy, { fill: T.muted, "font-size": 20, "font-style": "italic" }, stage);

      return {
        update(u, sIdx = 0, sU = u) {
          fade(axes, at(sIdx, sU, 0, 0.04, 0.45));
          fade(xLbl, at(sIdx, sU, 0, 0.25, 0.55));
          drawStroke(curve, at(sIdx, sU, 0, 0.20, 0.82));
          fade(guide, at(sIdx, sU, 2, 0.12, 0.55));
          pop(hole, cx, hy, at(sIdx, sU, 1, 0.25, 0.65));

          // Slide dots toward hole during Steps 5–6 (as x → 0 is narrated!)
          const slide = easeInOut(at(sIdx, sU, 5, 0.06, 0.86));
          const xl = lerp(-2.3, -0.05, slide);
          const xr = lerp(2.3, 0.05, slide);
          dotL.setAttribute("cx", cx + xl * sx);
          dotL.setAttribute("cy", cy - (Math.sin(a * xl) / (b * xl)) * sy);
          dotR.setAttribute("cx", cx + xr * sx);
          dotR.setAttribute("cy", cy - (Math.sin(a * xr) / (b * xr)) * sy);
          const showDots = at(sIdx, sU, 2, 0.35, 0.70);
          dotL.style.opacity = `${showDots}`;
          dotR.style.opacity = `${showDots}`;

          const pulse = at(sIdx, sU, 6, 0.06, 0.70);
          ring.setAttribute("r", `${12 + easeOut(pulse) * 26}`);
          ring.style.opacity = `${pulse > 0 ? (1 - pulse) * 0.95 : 0}`;
          fade(lbl, at(sIdx, sU, 5, 0.48, 0.88), 8);
        },
      };
    }

    if (t === "derivative") {
      const a = vis.a || 1, b = vis.b || 0, c = vis.c || 0, x0 = vis.x0 || 1;
      const fn = (x) => a * x * x + b * x + c;
      const y0 = fn(x0);
      const slope = 2 * a * x0 + b;
      const cx = 480, cy = 305, sx = 78;
      const ys = [];
      for (let i = -3; i <= 3; i += 0.25) ys.push(fn(x0 + i));
      const yMin = Math.min(...ys), yMax = Math.max(...ys);
      const sy = 215 / Math.max(4, yMax - yMin);
      const mx = (x) => cx + (x - x0) * sx;
      const my = (y) => cy - (y - yMin) * sy;

      const axes = addAxes(stage, T, Math.min(760, Math.max(180, mx(0))), Math.min(330, Math.max(82, my(0))), 110, 850, 44, 342);
      let d = "";
      for (let i = -100; i <= 100; i++) {
        const x = x0 + (i / 100) * 3.1;
        d += (i === -100 ? "M" : "L") + mx(x).toFixed(2) + "," + my(fn(x)).toFixed(2);
      }
      const curve = el("path", { d, fill: "none", stroke: T.blue, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const secLine = el("line", { stroke: T.yellow, "stroke-width": 3, "stroke-linecap": "round" }, stage);
      const triH = el("line", { stroke: T.teal, "stroke-width": 2.4, "stroke-dasharray": "6 5" }, stage);
      const triV = el("line", { stroke: T.coral, "stroke-width": 2.4, "stroke-dasharray": "6 5" }, stage);
      const dotP = el("circle", { cx: mx(x0), cy: my(y0), r: 7.5, fill: T.coral }, stage);
      const dotQ = el("circle", { cx: mx(x0 + 1.5), cy: my(fn(x0 + 1.5)), r: 6.5, fill: T.yellow }, stage);
      const lP = txt(`P (${x0}, ${y0})`, mx(x0) - 62, my(y0) - 18, { fill: T.coral, "font-size": 19, "font-weight": 700 }, stage);
      const lQ = txt("Q", mx(x0 + 1.5) + 18, my(fn(x0 + 1.5)) - 14, { fill: T.yellow, "font-size": 19, "font-style": "italic" }, stage);
      const lSlope = txt(`slope = ${slope}`, mx(x0) + 122, my(y0) + 34, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);

      return {
        update(u, sIdx = 0, sU = u, expVal = null) {
          fade(axes, at(sIdx, sU, 0, 0.04, 0.40));
          drawStroke(curve, at(sIdx, sU, 0, 0.16, 0.74));
          pop(dotP, mx(x0), my(y0), at(sIdx, sU, 0, 0.56, 0.82));
          fade(lP, at(sIdx, sU, 0, 0.64, 0.88));

          // Step 1 shows secant line + Q; Step 2 slides Q → P; Explore slider lets user drag h directly!
          const h = expVal !== null
            ? Math.max(0.002, Number(expVal))
            : (sIdx < 2 ? 1.65 : lerp(1.65, 0.002, easeInOut(at(sIdx, sU, 2, 0.06, 0.86))));
          const qx = x0 + h, qy = fn(qx);
          const mCur = (qy - y0) / h;
          const x1 = x0 - 1.9, x2 = x0 + 1.9;
          secLine.setAttribute("x1", mx(x1));
          secLine.setAttribute("y1", my(y0 + mCur * (x1 - x0)));
          secLine.setAttribute("x2", mx(x2));
          secLine.setAttribute("y2", my(y0 + mCur * (x2 - x0)));
          secLine.style.opacity = `${expVal !== null ? 1 : at(sIdx, sU, 1, 0.22, 0.60)}`;

          dotQ.setAttribute("cx", mx(qx));
          dotQ.setAttribute("cy", my(qy));
          dotQ.style.opacity = `${expVal !== null ? 1 : at(sIdx, sU, 1, 0.16, 0.50) * (1 - at(sIdx, sU, 2, 0.80, 0.96))}`;
          lQ.setAttribute("x", mx(qx) + 18);
          lQ.setAttribute("y", my(qy) - 16);
          lQ.style.opacity = dotQ.style.opacity;

          const showTri = expVal !== null ? (h > 0.08 ? 1 : 0) : at(sIdx, sU, 1, 0.35, 0.68) * (1 - at(sIdx, sU, 2, 0.72, 0.92));
          triH.setAttribute("x1", mx(x0)); triH.setAttribute("y1", my(y0));
          triH.setAttribute("x2", mx(qx)); triH.setAttribute("y2", my(y0));
          triV.setAttribute("x1", mx(qx)); triV.setAttribute("y1", my(y0));
          triV.setAttribute("x2", mx(qx)); triV.setAttribute("y2", my(qy));
          triH.style.opacity = `${showTri}`;
          triV.style.opacity = `${showTri}`;

          lSlope.textContent = expVal !== null ? `secant slope ≈ ${mCur.toFixed(2)}` : `slope = ${slope}`;
          fade(lSlope, expVal !== null ? 1 : at(sIdx, sU, 6, 0.08, 0.55), 8);
        },
        explore: {
          label: "Slide step h (secant → tangent)",
          min: 0.01, max: 1.8, step: 0.01, value: 0.8,
          format: (v) => {
            const h = Math.max(0.002, Number(v));
            const mCur = (fn(x0 + h) - y0) / h;
            return `h = ${h.toFixed(2)} · slope ≈ ${mCur.toFixed(2)} (exact ${slope})`;
          },
        },
      };
    }

    if (t === "quadratic") {
      const m = vis.m || 3, k = vis.k || m * m;
      const cx = 480, cy = 278;
      const axes = addAxes(stage, T, cx - 180, cy, 110, 850, 44, 342);
      const axisSym = el("line", { x1: cx, y1: 54, x2: cx, y2: 332, stroke: T.yellow, "stroke-width": 1.8, "stroke-dasharray": "6 6" }, stage);
      let baseD = "";
      for (let i = -80; i <= 80; i++) {
        const dx = (i / 80) * 3.1;
        baseD += (i === -80 ? "M" : "L") + (cx + dx * 72).toFixed(2) + "," + (cy - dx * dx * 24).toFixed(2);
      }
      const curve = el("path", { d: baseD, fill: "none", stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const vDot = el("circle", { cx, cy, r: 8, fill: T.green }, stage);
      const ring = el("circle", { cx, cy, r: 16, fill: "none", stroke: T.green, "stroke-width": 2.4 }, stage);
      const vLbl = txt(`Vertex (${m}, 0)  ·  k = ${k}`, cx, cy + 34, { fill: T.green, "font-size": 21, "font-weight": 700 }, stage);
      const dLbl = txt("Δ = b² − 4ac = 0", cx + 230, 108, { fill: T.yellow, "font-size": 22 }, stage);

      return {
        update(u, sIdx = 0, sU = u, expVal = null) {
          fade(axes, at(sIdx, sU, 0, 0.04, 0.45));
          drawStroke(curve, at(sIdx, sU, 0, 0.16, 0.78));
          // Step 1 slides parabola; Explore slider shifts k directly across 2 → 1 → 0 roots!
          const offsetY = expVal !== null
            ? (k - Number(expVal)) * 9
            : lerp(-62, 0, easeInOut(at(sIdx, sU, 1, 0.08, 0.82)));
          curve.setAttribute("transform", `translate(0 ${offsetY.toFixed(2)})`);
          vDot.setAttribute("cy", cy + offsetY);
          vDot.style.opacity = `${expVal !== null ? 1 : at(sIdx, sU, 0, 0.60, 0.88)}`;
          fade(axisSym, expVal !== null ? 1 : at(sIdx, sU, 2, 0.12, 0.55));
          const pulse = at(sIdx, sU, 6, 0.06, 0.70);
          ring.setAttribute("r", `${10 + easeOut(pulse) * 28}`);
          ring.style.opacity = `${pulse > 0 ? (1 - pulse) * 0.9 : 0}`;
          const disc = (2 * m) * (2 * m) - 4 * (expVal !== null ? Number(expVal) : k);
          dLbl.textContent = expVal !== null ? `Δ = ${Math.round(disc)}  (${disc > 0 ? "2 roots" : disc === 0 ? "1 tangent root!" : "0 real roots"})` : "Δ = b² − 4ac = 0";
          fade(vLbl, expVal !== null ? (Math.abs(disc) < 1 ? 1 : 0.3) : at(sIdx, sU, 6, 0.08, 0.55), 8);
          fade(dLbl, expVal !== null ? 1 : at(sIdx, sU, 3, 0.10, 0.55), 8);
        },
        explore: {
          label: "Slide constant k",
          min: Math.max(0, k - 8), max: k + 8, step: 0.5, value: k,
          format: (v) => {
            const disc = (2 * m) * (2 * m) - 4 * Number(v);
            return `k = ${Number(v).toFixed(1)} · Δ = ${disc.toFixed(0)} · ${disc > 0 ? "2 real roots" : disc === 0 ? "1 double root" : "0 real roots"}`;
          },
        },
      };
    }

    if (t === "complex") {
      const cx = 420, cy = 192, r = 112;
      const axes = addAxes(stage, T, cx, cy, 175, 665, 42, 344);
      const unit = el("circle", { cx, cy, r, fill: "none", stroke: T.blue, "stroke-width": 2.4, "stroke-opacity": 0.6 }, stage);
      const rotArc = el("path", { d: arcPath(cx, cy, r * 0.52, 0, Math.PI / 2), fill: "none", stroke: T.yellow, "stroke-width": 2.6 }, stage);
      const vec = el("line", { x1: cx, y1: cy, x2: cx + r, y2: cy, stroke: T.coral, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const tip = el("circle", { cx: cx + r, cy, r: 6.5, fill: T.coral }, stage);

      const r1 = vis.r1 ?? 0, r2 = vis.r2 ?? 1;
      const re = vis.re ?? 1, im = vis.im ?? 1;
      const a1 = r1 * Math.PI / 2, a2 = r2 * Math.PI / 2;
      const v1x = cx + r * Math.cos(a1), v1y = cy - r * Math.sin(a1);
      const sx2 = cx + re * r, sy2 = cy - im * r;

      const vec1 = el("line", { x1: cx, y1: cy, x2: v1x, y2: v1y, stroke: T.blue, "stroke-width": 3.5, "stroke-linecap": "round" }, stage);
      const vec2 = el("line", { x1: v1x, y1: v1y, x2: sx2, y2: sy2, stroke: T.purple, "stroke-width": 3.5, "stroke-dasharray": "6 5", "stroke-linecap": "round" }, stage);
      const sumLine = el("line", { x1: cx, y1: cy, x2: sx2, y2: sy2, stroke: T.green, "stroke-width": 4.4, "stroke-linecap": "round" }, stage);
      const sumDot = el("circle", { cx: sx2, cy: sy2, r: 8, fill: T.green }, stage);

      const pts = [
        [1, 0, "1", T.ink, 24, 0],
        [0, 1, "i", T.blue, 0, -24],
        [-1, 0, "−1", T.coral, -28, 0],
        [0, -1, "−i", T.purple, 0, 26],
      ];
      const labels = pts.map(([px, py, s, col, ox, oy]) => {
        const dt = el("circle", { cx: cx + px * r, cy: cy - py * r, r: 4.5, fill: col }, stage);
        const lb = txt(s, cx + px * r + ox, cy - py * r + oy, { fill: col, "font-size": 21, "font-weight": 700 }, stage);
        return { dt, lb };
      });

      const info = el("g", {}, stage);
      el("rect", { x: 650, y: 112, width: 250, height: 156, rx: 10, fill: T.panel, stroke: T.panelBorder, "stroke-width": 1.5 }, info);
      txt("ROTATION CYCLE", 775, 138, { fill: T.muted, "font-size": 12, "font-family": "Inter, sans-serif", "font-weight": 700, "letter-spacing": 1.5 }, info);
      txt(`i⁴ = 1   (full 360° loop)`, 775, 174, { fill: T.blue, "font-size": 19 }, info);
      txt(`${vis.base || "n"} ≡ ${r1} (mod 4)`, 775, 208, { fill: T.coral, "font-size": 20 }, info);
      txt(`i${supStr(r1)} + i${supStr(r2)} = ${q.answer_display || ""}`, 775, 242, { fill: T.green, "font-size": 21, "font-weight": 700 }, info);

      return {
        update(u, sIdx = 0, sU = u) {
          // Step 0: Axes, unit circle, and '1' anchor appear as we frame the question
          fade(axes, at(sIdx, sU, 0, 0.04, 0.45));
          drawStroke(unit, at(sIdx, sU, 0, 0.16, 0.72));
          pop(labels[0].dt, cx + r, cy, at(sIdx, sU, 0, 0.58, 0.80));
          fade(labels[0].lb, at(sIdx, sU, 0, 0.64, 0.86));

          // Step 1: Show ONE 90° counter-clockwise rotation (1 → i) with yellow arc
          drawStroke(rotArc, at(sIdx, sU, 1, 0.18, 0.78));
          pop(labels[1].dt, cx, cy - r, at(sIdx, sU, 1, 0.62, 0.84));
          fade(labels[1].lb, at(sIdx, sU, 1, 0.68, 0.90));

          // Step 2: "Watch the arrow loop around the unit circle: i → −1 → −i → 1"
          // Lights up each landmark right as the arrow hits it, synced to the voice!
          pop(labels[2].dt, cx - r, cy, at(sIdx, sU, 2, 0.36, 0.50));
          fade(labels[2].lb, at(sIdx, sU, 2, 0.40, 0.54));
          pop(labels[3].dt, cx, cy + r, at(sIdx, sU, 2, 0.58, 0.72));
          fade(labels[3].lb, at(sIdx, sU, 2, 0.62, 0.76));

          let ang = 0;
          if (sIdx === 1) {
            ang = easeInOut(seg(sU, 0.18, 0.78)) * (Math.PI / 2);
          } else if (sIdx === 2) {
            // Smooth full 360° loop spanning the entire Step 2 sentence!
            ang = easeInOut(seg(sU, 0.06, 0.88)) * (Math.PI * 2);
          } else if (sIdx === 3) {
            // Gentle slow full loop demonstration while explaining mod 4
            ang = Math.PI * 2 + easeInOut(seg(sU, 0.15, 0.85)) * (Math.PI * 2);
          } else if (sIdx >= 4) {
            // Lock onto remainder r1 right as we compute base mod 4!
            ang = easeInOut(at(sIdx, sU, 4, 0.10, 0.75)) * (Math.PI / 2) * r1;
          }
          const vx = cx + r * Math.cos(ang), vy = cy - r * Math.sin(ang);
          vec.setAttribute("x2", vx); vec.setAttribute("y2", vy);
          tip.setAttribute("cx", vx); tip.setAttribute("cy", vy);
          const showSpin = at(sIdx, sU, 1, 0.05, 0.20) * (1 - at(sIdx, sU, 5, 0.02, 0.16));
          vec.style.opacity = `${showSpin}`;
          tip.style.opacity = `${showSpin}`;

          // Step 3: Explain mod 4 + reveal cycle card
          fade(info, at(sIdx, sU, 3, 0.12, 0.55), 10);

          // Step 5: Tip-to-tail vector addition (vec1 → vec2 → green resultant)
          drawStroke(vec1, at(sIdx, sU, 5, 0.06, 0.34));
          drawStroke(vec2, at(sIdx, sU, 5, 0.30, 0.62));
          drawStroke(sumLine, at(sIdx, sU, 5, 0.56, 0.86));
          pop(sumDot, sx2, sy2, at(sIdx, sU, 5, 0.76, 0.94));
        },
      };
    }

    if (t === "parabola") {
      // Exact uniform scaling so PM and PF look truly equal length!
      const a = vis.a || 3;
      const sc = 22;
      const vx = 380, cy = 192;
      const fx = vx + a * sc, dx = vx - a * sc;
      const axes = addAxes(stage, T, vx, cy, 130, 820, 38, 344);
      const dir = el("line", { x1: dx, y1: 42, x2: dx, y2: 338, stroke: T.coral, "stroke-width": 2.4, "stroke-dasharray": "7 6" }, stage);
      let d = "";
      for (let i = -70; i <= 70; i++) {
        const y = (i / 70) * 6.2;
        const x = (y * y) / (4 * a);
        d += (i === -70 ? "M" : "L") + (vx + x * sc).toFixed(2) + "," + (cy - y * sc).toFixed(2);
      }
      const curve = el("path", { d, fill: "none", stroke: T.blue, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const segPM = el("line", { stroke: T.coral, "stroke-width": 3.2, "stroke-linecap": "round" }, stage);
      const segPF = el("line", { stroke: T.teal, "stroke-width": 3.2, "stroke-linecap": "round" }, stage);
      const dotF = el("circle", { cx: fx, cy, r: 7, fill: T.yellow }, stage);
      const dotP = el("circle", { r: 7.5, fill: T.ink }, stage);
      const dotM = el("circle", { r: 6, fill: T.coral }, stage);
      const lF = txt(`F (${a}, 0)`, fx, cy + 28, { fill: T.yellow, "font-size": 19, "font-weight": 700 }, stage);
      const lDir = txt(`x = −${a}`, dx, 28, { fill: T.coral, "font-size": 17 }, stage);
      const lEq = txt("PF  =  PM  =  x + a", 690, 96, { fill: T.yellow, "font-size": 21, "font-weight": 700 }, stage);

      return {
        update(u, sIdx = 0, sU = u, expVal = null) {
          fade(axes, at(sIdx, sU, 0, 0.04, 0.45));
          drawStroke(curve, at(sIdx, sU, 0, 0.16, 0.80));
          fade(dir, at(sIdx, sU, 1, 0.16, 0.62));
          fade(lDir, at(sIdx, sU, 1, 0.34, 0.72));
          pop(dotF, fx, cy, at(sIdx, sU, 1, 0.22, 0.60));
          fade(lF, at(sIdx, sU, 1, 0.40, 0.76));

          // Step 2+: sweep point P smoothly; Explore slider lets user drag P freely!
          const y = expVal !== null
            ? Number(expVal)
            : lerp(-4.8, 5.0, easeInOut(at(sIdx, sU, 2, 0.08, 0.90)));
          const x = (y * y) / (4 * a);
          const px = vx + x * sc, py = cy - y * sc;
          segPM.setAttribute("x1", dx); segPM.setAttribute("y1", py);
          segPM.setAttribute("x2", px); segPM.setAttribute("y2", py);
          segPF.setAttribute("x1", fx); segPF.setAttribute("y1", cy);
          segPF.setAttribute("x2", px); segPF.setAttribute("y2", py);
          dotP.setAttribute("cx", px); dotP.setAttribute("cy", py);
          dotM.setAttribute("cx", dx); dotM.setAttribute("cy", py);
          const showP = expVal !== null ? 1 : at(sIdx, sU, 2, 0.04, 0.24);
          [segPM, segPF, dotP, dotM].forEach((n) => (n.style.opacity = `${showP}`));
          const dist = (x + a).toFixed(2);
          lEq.textContent = expVal !== null ? `PF = ${dist}  =  PM = ${dist}` : "PF  =  PM  =  x + a";
          fade(lEq, expVal !== null ? 1 : at(sIdx, sU, 2, 0.35, 0.75), 8);
        },
        explore: {
          label: "Slide P along parabola",
          min: -5.0, max: 5.0, step: 0.05, value: 3.0,
          format: (v) => {
            const x = (v * v) / (4 * a);
            return `y = ${Number(v).toFixed(1)} · x = ${x.toFixed(2)} · PF = PM = ${(x + a).toFixed(2)}`;
          },
        },
      };
    }

    if (t === "infinite_gp") {
      const r = vis.r || 0.5;
      const palette = [T.blue, T.teal, T.yellow, T.coral, T.purple, T.green];
      const ox = 330, oy = 32, size = 276;
      const frame = el("rect", { x: ox, y: oy, width: size, height: size, fill: "none", stroke: T.axis, "stroke-width": 2.4 }, stage);
      let x = ox, y = oy, w = size, h = size;
      const rects = [];
      for (let i = 0; i < 8; i++) {
        const col = palette[i % palette.length];
        let rx, ry, rw, rh;
        if (i % 2 === 0) {
          rw = w * r; rh = h; rx = x; ry = y; x += rw; w -= rw;
        } else {
          rw = w; rh = h * r; rx = x; ry = y; y += rh; h -= rh;
        }
        const rn = el("rect", { x: rx, y: ry, width: rw, height: rh, fill: col, "fill-opacity": 0.78, stroke: T.bg, "stroke-width": 2 }, stage);
        rects.push({ node: rn, i });
      }
      const lbl = txt(`S∞ = ${vis.a} / (1 − ${r.toFixed(2)}) = ${vis.s_inf}`, 468, 344, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          drawStroke(frame, at(sIdx, sU, 0, 0.06, 0.55));
          // Step 0 shows first 2 slices; Step 1–2 reveal shrinking infinite tail
          rects.forEach(({ node, i }) => {
            if (i < 2) fade(node, at(sIdx, sU, 0, 0.45 + i * 0.2, 0.8 + i * 0.15));
            else if (i < 5) fade(node, at(sIdx, sU, 1, (i - 2) * 0.22, (i - 2) * 0.22 + 0.36));
            else fade(node, at(sIdx, sU, 2, (i - 5) * 0.22, (i - 5) * 0.22 + 0.35));
          });
          fade(lbl, at(sIdx, sU, 5, 0.12, 0.60), 8);
        },
      };
    }

    if (t === "odd_squares") {
      const n = Math.min(vis.n || 6, 7);
      const cell = 276 / n;
      const ox = 390 - 138, oy = 328;
      const cols = [T.yellow, T.coral, T.teal, T.blue, T.purple, T.green, T.yellow];
      const layers = [];
      for (let k = 1; k <= n; k++) {
        const lg = el("g", {}, stage);
        for (let i = 0; i < k; i++) {
          for (let j = 0; j < k; j++) {
            if (Math.max(i, j) !== k - 1) continue;
            el("rect", {
              x: ox + i * cell + 2, y: oy - (j + 1) * cell + 2,
              width: cell - 4, height: cell - 4, rx: 4,
              fill: cols[(k - 1) % cols.length], "fill-opacity": 0.85,
            }, lg);
          }
        }
        layers.push(lg);
      }
      const lbl = txt(`${vis.real_n}² = ${vis.ans}`, 700, 190, { fill: T.yellow, "font-size": 32, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          layers.forEach((lg, idx) => {
            if (idx === 0) fade(lg, at(sIdx, sU, 1, 0.10, 0.60), -10);
            else if (idx === 1) fade(lg, at(sIdx, sU, 2, 0.12, 0.68), -10);
            else if (idx < 4) fade(lg, at(sIdx, sU, 3, (idx - 2) * 0.35, (idx - 2) * 0.35 + 0.45), -10);
            else fade(lg, at(sIdx, sU, 4, (idx - 4) * 0.24, (idx - 4) * 0.24 + 0.38), -10);
          });
          fade(lbl, at(sIdx, sU, 5, 0.12, 0.58), 8);
        },
      };
    }

    if (t === "cond_prob") {
      const ms = vis.min_sum || 9;
      const cs = 46, ox = 290, oy = 52;
      const tiles = [];
      for (let r = 1; r <= 6; r++) {
        for (let c = 1; c <= 6; c++) {
          const ok = r + c >= ms;
          const six = r === 6 || c === 6;
          const node = el("rect", {
            x: ox + (c - 1) * cs, y: oy + (r - 1) * cs,
            width: cs - 6, height: cs - 6, rx: 6,
            fill: ok ? (six ? T.yellow : T.teal) : T.dim,
          }, stage);
          const lb = txt(`${r + c}`, ox + (c - 1) * cs + (cs - 6) / 2, oy + (r - 1) * cs + (cs - 6) / 2, {
            fill: ok ? T.bg : T.muted, "font-size": 15, "font-weight": 700,
          }, stage);
          tiles.push({ node, lb, ok, six, idx: (r - 1) * 6 + (c - 1) });
        }
      }
      const card = el("g", {}, stage);
      el("rect", { x: 615, y: 118, width: 255, height: 140, rx: 10, fill: T.panel, stroke: T.panelBorder, "stroke-width": 1.5 }, card);
      txt("SHRUNKEN SPACE", 742, 146, { fill: T.muted, "font-size": 12, "font-family": "Inter, sans-serif", "font-weight": 700, "letter-spacing": 1.5 }, card);
      txt(`Sum ≥ ${ms}:  ${vis.cond} tiles`, 742, 184, { fill: T.teal, "font-size": 22, "font-weight": 700 }, card);
      txt(`With a 6:  ${vis.both} gold`, 742, 222, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, card);
      return {
        update(u, sIdx = 0, sU = u) {
          tiles.forEach(({ node, lb, ok, six, idx }) => {
            // Step 0: Draw full 6×6 grid; Step 2: Fade out excluded tiles right as "Watch the grey tiles fade away" is spoken!
            const appear = easeOut(at(sIdx, sU, 0, 0.04 + idx * 0.015, 0.24 + idx * 0.015));
            const shrink = easeInOut(at(sIdx, sU, 2, 0.08, 0.78));
            const dimNonSix = easeInOut(at(sIdx, sU, 4, 0.10, 0.65));
            const op = ok
              ? (six ? 1 : lerp(0.95, 0.42, dimNonSix))
              : lerp(0.85, 0.12, shrink);
            node.style.opacity = `${appear * op}`;
            lb.style.opacity = `${appear * op}`;
          });
          fade(card, at(sIdx, sU, 2, 0.35, 0.75), 10);
        },
      };
    }

    if (t === "circle") {
      const cx = 480, cy = 190, r = 128;
      const circ = el("circle", { cx, cy, r, fill: T.blue, "fill-opacity": 0, stroke: T.blue, "stroke-width": 4.2 }, stage);
      const rad = el("line", { x1: cx, y1: cy, x2: cx + r, y2: cy, stroke: T.yellow, "stroke-width": 3.4, "stroke-linecap": "round" }, stage);
      const dC = el("circle", { cx, cy, r: 7.5, fill: T.yellow }, stage);
      const dP = el("circle", { cx: cx + r, cy, r: 6.5, fill: T.teal }, stage);
      const lC = txt(`(${vis.h}, ${vis.k})`, cx, cy + 28, { fill: T.yellow, "font-size": 20, "font-weight": 700 }, stage);
      const lR = txt(`r = ${vis.r || "?"}`, cx + r * 0.5, cy - 20, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          pop(dC, cx, cy, at(sIdx, sU, 1, 0.08, 0.45));
          fade(lC, at(sIdx, sU, 1, 0.25, 0.65));
          const sweep = at(sIdx, sU, 4, 0.06, 0.84);
          drawStroke(circ, sIdx < 4 ? at(sIdx, sU, 1, 0.35, 0.85) * 0.25 : 0.25 + sweep * 0.75);
          circ.setAttribute("fill-opacity", `${T.fillAlpha * easeOut(at(sIdx, sU, 4, 0.45, 0.90))}`);
          const a = (sIdx < 4 ? at(sIdx, sU, 1, 0.35, 0.85) * 0.25 : 0.25 + sweep * 0.75) * Math.PI * 2;
          rad.setAttribute("x2", cx + Math.cos(a) * r);
          rad.setAttribute("y2", cy - Math.sin(a) * r);
          dP.setAttribute("cx", cx + Math.cos(a) * r);
          dP.setAttribute("cy", cy - Math.sin(a) * r);
          rad.style.opacity = `${at(sIdx, sU, 1, 0.30, 0.55)}`;
          dP.style.opacity = rad.style.opacity;
          fade(lR, at(sIdx, sU, 5, 0.12, 0.60), 8);
        },
      };
    }

    if (t === "line_dist") {
      const lx1 = 180, ly1 = 310, lx2 = 780, ly2 = 96;
      const line = el("line", { x1: lx1, y1: ly1, x2: lx2, y2: ly2, stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const px = 440, py = 82, hx = 482, hy = 202;
      const perp = el("line", { x1: px, y1: py, x2: hx, y2: hy, stroke: T.yellow, "stroke-width": 3.2, "stroke-dasharray": "8 6" }, stage);
      const ra = el("rect", { x: hx - 14, y: hy - 14, width: 14, height: 14, fill: "none", stroke: T.yellow, "stroke-width": 2, transform: `rotate(-20 ${hx} ${hy})` }, stage);
      const dP = el("circle", { cx: px, cy: py, r: 8, fill: T.coral }, stage);
      const dH = el("circle", { cx: hx, cy: hy, r: 6, fill: T.teal }, stage);
      const lP = txt(`P (${vis.x1}, ${vis.y1})`, px - 74, py - 6, { fill: T.coral, "font-size": 21, "font-weight": 700 }, stage);
      const lD = txt(`d = ${vis.d}`, hx + 56, (py + hy) / 2, { fill: T.yellow, "font-size": 26, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          drawStroke(line, at(sIdx, sU, 0, 0.06, 0.65));
          pop(dP, px, py, at(sIdx, sU, 0, 0.52, 0.80));
          fade(lP, at(sIdx, sU, 0, 0.62, 0.88));
          drawStroke(perp, at(sIdx, sU, 1, 0.15, 0.78));
          pop(dH, hx, hy, at(sIdx, sU, 1, 0.64, 0.88));
          fade(ra, at(sIdx, sU, 1, 0.72, 0.92));
          fade(lD, at(sIdx, sU, 5, 0.12, 0.58), 8);
        },
      };
    }

    if (t === "venn_overlap") {
      const c1 = el("circle", { cx: 360, cy: 176, r: 118, fill: T.blue, "fill-opacity": T.fillAlpha * 1.4, stroke: T.blue, "stroke-width": 3.4 }, stage);
      const c2 = el("circle", { cx: 600, cy: 176, r: 118, fill: T.purple, "fill-opacity": T.fillAlpha * 1.4, stroke: T.purple, "stroke-width": 3.4 }, stage);
      const l1 = txt(`P: ${vis.p}`, 332, 176, { fill: T.ink, "font-size": 24, "font-weight": 700 }, stage);
      const l2 = txt(`CS: ${vis.c}`, 628, 176, { fill: T.ink, "font-size": 24, "font-weight": 700 }, stage);
      const lMid = txt(`${vis.both}`, 480, 176, { fill: T.yellow, "font-size": 30, "font-weight": 700 }, stage);
      const lMeta = txt(`Total ${vis.total}  ·  Neither ${vis.neither}  ·  Union ${vis.total - vis.neither}`, 480, 336, { fill: T.muted, "font-size": 19 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          const slide = easeInOut(at(sIdx, sU, 3, 0.08, 0.78));
          c1.setAttribute("cx", lerp(310, 412, slide));
          c2.setAttribute("cx", lerp(650, 548, slide));
          fade(c1, at(sIdx, sU, 0, 0.08, 0.55));
          fade(c2, at(sIdx, sU, 0, 0.20, 0.65));
          fade(l1, at(sIdx, sU, 2, 0.10, 0.52));
          fade(l2, at(sIdx, sU, 2, 0.22, 0.64));
          fade(lMeta, at(sIdx, sU, 1, 0.12, 0.60));
          fade(lMid, at(sIdx, sU, 4, 0.14, 0.62), 6);
        },
      };
    }

    if (t === "vieta_roots") {
      const cy = 248;
      const axes = addAxes(stage, T, 480, cy, 120, 840, 42, 336);
      const curve = el("path", { d: "M 230 62 Q 480 410 730 62", fill: "none", stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const d1 = el("circle", { cx: 344, cy, r: 8, fill: T.yellow }, stage);
      const d2 = el("circle", { cx: 616, cy, r: 8, fill: T.yellow }, stage);
      const l1 = txt("α", 344, cy + 30, { fill: T.yellow, "font-size": 26, "font-style": "italic" }, stage);
      const l2 = txt("β", 616, cy + 30, { fill: T.yellow, "font-size": 26, "font-style": "italic" }, stage);
      const info = txt(`α + β = ${vis.s}   ·   αβ = ${vis.p}`, 480, 72, { fill: T.coral, "font-size": 24, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          fade(axes, at(sIdx, sU, 0, 0.06, 0.45));
          drawStroke(curve, at(sIdx, sU, 0, 0.18, 0.78));
          pop(d1, 344, cy, at(sIdx, sU, 0, 0.64, 0.86));
          pop(d2, 616, cy, at(sIdx, sU, 0, 0.72, 0.92));
          fade(l1, at(sIdx, sU, 1, 0.15, 0.52));
          fade(l2, at(sIdx, sU, 1, 0.28, 0.65));
          fade(info, at(sIdx, sU, 2, 0.14, 0.62), 8);
        },
      };
    }

    if (t === "lattice") {
      const cols = vis.cols || 4, rows = vis.rows || 2;
      const gw = Math.min(540, cols * 118), gh = Math.min(220, rows * 86);
      const ox = (VW - gw) / 2, oy = 304;
      const dx = gw / cols, dy = gh / rows;
      const gLines = [];
      for (let i = 0; i <= cols; i++) gLines.push(el("line", { x1: ox + i * dx, y1: oy, x2: ox + i * dx, y2: oy - gh, stroke: T.blue, "stroke-opacity": 0.42, "stroke-width": 2.6 }, stage));
      for (let j = 0; j <= rows; j++) gLines.push(el("line", { x1: ox, y1: oy - j * dy, x2: ox + gw, y2: oy - j * dy, stroke: T.blue, "stroke-opacity": 0.42, "stroke-width": 2.6 }, stage));
      let pd = `M ${ox} ${oy}`;
      for (let i = 0; i < cols; i++) pd += ` L ${ox + (i + 1) * dx} ${oy}`;
      for (let j = 0; j < rows; j++) pd += ` L ${ox + gw} ${oy - (j + 1) * dy}`;
      const pathA = el("path", { d: pd, fill: "none", stroke: T.yellow, "stroke-width": 5, "stroke-linecap": "round", "stroke-linejoin": "round" }, stage);
      const dS = el("circle", { cx: ox, cy: oy, r: 9, fill: T.teal }, stage);
      const dG = el("circle", { cx: ox + gw, cy: oy - gh, r: 9.5, fill: T.yellow }, stage);
      const lS = txt("Start (0, 0)", ox, oy + 32, { fill: T.teal, "font-size": 19, "font-weight": 700 }, stage);
      const lG = txt(`Goal (${cols}, ${rows})`, ox + gw, oy - gh - 26, { fill: T.yellow, "font-size": 19, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          gLines.forEach((ln, i) => drawStroke(ln, at(sIdx, sU, 0, 0.04 + i * 0.06, 0.34 + i * 0.06)));
          pop(dS, ox, oy, at(sIdx, sU, 0, 0.45, 0.72));
          pop(dG, ox + gw, oy - gh, at(sIdx, sU, 0, 0.58, 0.84));
          fade(lS, at(sIdx, sU, 0, 0.52, 0.78));
          fade(lG, at(sIdx, sU, 0, 0.64, 0.90));
          drawStroke(pathA, at(sIdx, sU, 2, 0.10, 0.86));
        },
      };
    }

    if (t === "binomial") {
      const rows = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1], [1, 5, 10, 10, 5, 1]];
      const maxRow = Math.min(rows.length - 1, Math.max(4, vis.n || 4));
      const cells = [];
      for (let i = 0; i <= maxRow; i++) {
        const y = 60 + i * 62;
        const row = rows[i];
        const startX = 480 - ((row.length - 1) * 86) / 2;
        row.forEach((val, j) => {
          const active = i === vis.n && j === vis.r;
          const x = startX + j * 86;
          const cg = el("g", {}, stage);
          el("circle", { cx: x, cy: y, r: 23, fill: active ? T.coral : T.dim, stroke: active ? T.yellow : T.blue, "stroke-width": active ? 3.2 : 1.8 }, cg);
          txt(String(val), x, y, { fill: active ? T.bg : T.ink, "font-size": 19, "font-weight": active ? 700 : 600 }, cg);
          cells.push({ cg, row: i, active, x, y });
        });
      }
      return {
        update(u, sIdx = 0, sU = u) {
          cells.forEach(({ cg, row, active, x, y }) => {
            pop(cg, x, y, at(sIdx, sU, 1, 0.04 + row * 0.12, 0.28 + row * 0.12));
            if (active && sIdx >= 2) {
              const pulse = 1 + 0.09 * Math.sin((sIdx * 4 + sU * 10));
              cg.setAttribute("transform", `translate(${x} ${y}) scale(${pulse.toFixed(3)}) translate(${-x} ${-y})`);
            }
          });
        },
      };
    }

    if (t === "gauss_sum") {
      const n = Math.min(vis.n || 6, 7);
      const cw = 42, ch = 30;
      const ox = 480 - (n * cw) / 2, oy = 310;
      const stair1 = el("g", {}, stage);
      const stair2 = el("g", {}, stage);
      for (let i = 1; i <= n; i++) {
        for (let j = 0; j < i; j++) {
          el("rect", { x: ox + (i - 1) * cw + 2, y: oy - (j + 1) * ch + 2, width: cw - 4, height: ch - 4, rx: 4, fill: T.blue, "fill-opacity": 0.86 }, stair1);
          el("rect", { x: ox + (n - i) * cw + 2, y: oy - (n + 1 - j) * ch + 2, width: cw - 4, height: ch - 4, rx: 4, fill: T.coral, "fill-opacity": 0.82 }, stair2);
        }
      }
      const rectOutline = el("rect", { x: ox, y: oy - (n + 1) * ch, width: n * cw, height: (n + 1) * ch, fill: "none", stroke: T.yellow, "stroke-width": 3, rx: 5 }, stage);
      const lbl = txt(`${vis.real_n} × (${vis.real_n} + 1) / 2 = ${vis.ans}`, 480, 348, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u, expVal = null) {
          fade(stair1, at(sIdx, sU, 0, 0.08, 0.65));
          const join = expVal !== null ? Number(expVal) : easeInOut(at(sIdx, sU, 2, 0.08, 0.84));
          fade(stair2, expVal !== null ? 1 : at(sIdx, sU, 1, 0.15, 0.72));
          stair2.setAttribute("transform", `translate(${lerp(90, 0, join).toFixed(2)} ${lerp(-42, 0, join).toFixed(2)})`);
          drawStroke(rectOutline, expVal !== null ? join : at(sIdx, sU, 2, 0.55, 0.92));
          fade(lbl, at(sIdx, sU, 4, 0.15, 0.68), 8);
        },
        explore: {
          label: "Slide flipped staircase",
          min: 0, max: 1, step: 0.01, value: 1,
          format: (v) => v > 0.92 ? `Rectangle locked: ${vis.real_n} × ${vis.real_n + 1}` : `Joining: ${Math.round(v * 100)}%`,
        },
      };
    }

    if (t === "pythag_area") {
      const a = vis.a || 3, b = vis.b || 4, c = vis.c || 5;
      const tot = a + b, s = 264, ox = 348, oy = 46;
      const pa = (a / tot) * s, pb = (b / tot) * s;
      const outer = el("rect", { x: ox, y: oy, width: s, height: s, fill: "none", stroke: T.axis, "stroke-width": 2.4 }, stage);
      const tris = [
        el("polygon", { points: `${ox},${oy} ${ox + pb},${oy} ${ox},${oy + pb}`, fill: T.blue, "fill-opacity": 0.42, stroke: T.blue, "stroke-width": 2 }, stage),
        el("polygon", { points: `${ox + pb},${oy} ${ox + s},${oy} ${ox + s},${oy + pa}`, fill: T.teal, "fill-opacity": 0.42, stroke: T.teal, "stroke-width": 2 }, stage),
        el("polygon", { points: `${ox + s},${oy + pa} ${ox + s},${oy + s} ${ox + pa},${oy + s}`, fill: T.purple, "fill-opacity": 0.42, stroke: T.purple, "stroke-width": 2 }, stage),
        el("polygon", { points: `${ox + pa},${oy + s} ${ox},${oy + s} ${ox},${oy + pb}`, fill: T.coral, "fill-opacity": 0.42, stroke: T.coral, "stroke-width": 2 }, stage),
      ];
      // Ensure exact right-triangle framing matching (a, b) legs cleanly
      tris[0].setAttribute("points", `${ox},${oy} ${ox + pb},${oy} ${ox},${oy + pa}`);
      tris[1].setAttribute("points", `${ox + pb},${oy} ${ox + s},${oy} ${ox + s},${oy + pb}`);
      tris[2].setAttribute("points", `${ox + s},${oy + pb} ${ox + s},${oy + s} ${ox + pa},${oy + s}`);
      tris[3].setAttribute("points", `${ox + pa},${oy + s} ${ox},${oy + s} ${ox},${oy + pa}`);
      const inner = el("polygon", {
        points: `${ox + pb},${oy} ${ox + s},${oy + pb} ${ox + pa},${oy + s} ${ox},${oy + pa}`,
        fill: T.yellow, "fill-opacity": 0.24, stroke: T.yellow, "stroke-width": 3.4,
      }, stage);
      const lInner = txt(`c² = ${c * c}`, 480, oy + s / 2, { fill: T.yellow, "font-size": 28, "font-weight": 700 }, stage);
      const lOut = txt(`${a} + ${b} = ${tot}`, 480, oy - 22, { fill: T.ink, "font-size": 19, "font-weight": 700 }, stage);
      const lFormula = txt(`${a}² + ${b}² = ${c}²`, 480, oy + s + 34, { fill: T.green, "font-size": 23, "font-weight": 700 }, stage);
      return {
        update(u, sIdx = 0, sU = u) {
          drawStroke(outer, at(sIdx, sU, 0, 0.06, 0.65));
          fade(lOut, at(sIdx, sU, 0, 0.45, 0.85));
          tris.forEach((tr, i) => fade(tr, at(sIdx, sU, 2, i * 0.14, i * 0.14 + 0.36)));
          fade(inner, at(sIdx, sU, 3, 0.15, 0.72));
          fade(lInner, at(sIdx, sU, 4, 0.14, 0.62));
          fade(lFormula, at(sIdx, sU, 5, 0.14, 0.65), 8);
        },
      };
    }

    if (t === "inscribed_angle") {
      const central = vis.central || 108;
      const cx = 480, cy = 190, r = 136;
      const rad = (central * Math.PI) / 180;
      const aAng = -Math.PI / 2 - rad / 2, bAng = -Math.PI / 2 + rad / 2;
      const ax = cx + r * Math.cos(aAng), ay = cy - r * Math.sin(aAng);
      const bx = cx + r * Math.cos(bAng), by = cy - r * Math.sin(bAng);

      const circ = el("circle", { cx, cy, r, fill: "none", stroke: T.blue, "stroke-width": 3.4 }, stage);
      const radA = el("line", { x1: cx, y1: cy, x2: ax, y2: ay, stroke: T.yellow, "stroke-width": 3 }, stage);
      const radB = el("line", { x1: cx, y1: cy, x2: bx, y2: by, stroke: T.yellow, "stroke-width": 3 }, stage);
      const radP = el("line", { x1: cx, y1: cy, x2: cx, y2: cy - r, stroke: T.purple, "stroke-width": 2.4, "stroke-dasharray": "6 5" }, stage);
      const chA = el("line", { x1: ax, y1: ay, stroke: T.teal, "stroke-width": 3 }, stage);
      const chB = el("line", { x1: bx, y1: by, stroke: T.teal, "stroke-width": 3 }, stage);
      const dO = el("circle", { cx, cy, r: 6.5, fill: T.yellow }, stage);
      const dA = el("circle", { cx: ax, cy: ay, r: 6.5, fill: T.coral }, stage);
      const dB = el("circle", { cx: bx, cy: by, r: 6.5, fill: T.coral }, stage);
      const dP = el("circle", { r: 7, fill: T.teal }, stage);
      const lO = txt(`O (${central}°)`, cx, cy - 22, { fill: T.yellow, "font-size": 19, "font-weight": 700 }, stage);
      const lA = txt("A", ax - 20, ay + 12, { fill: T.coral, "font-size": 21, "font-weight": 700 }, stage);
      const lB = txt("B", bx + 20, by + 12, { fill: T.coral, "font-size": 21, "font-weight": 700 }, stage);
      const lP = txt(`P (${central / 2}°)`, cx, cy - r - 20, { fill: T.teal, "font-size": 20, "font-weight": 700 }, stage);

      return {
        update(u, sIdx = 0, sU = u, expVal = null) {
          drawStroke(circ, at(sIdx, sU, 0, 0.04, 0.50));
          pop(dO, cx, cy, at(sIdx, sU, 0, 0.30, 0.54));
          drawStroke(radA, at(sIdx, sU, 0, 0.42, 0.68));
          drawStroke(radB, at(sIdx, sU, 0, 0.50, 0.76));
          pop(dA, ax, ay, at(sIdx, sU, 0, 0.62, 0.80));
          pop(dB, bx, by, at(sIdx, sU, 0, 0.66, 0.84));
          fade(lO, at(sIdx, sU, 0, 0.55, 0.85));
          fade(lA, at(sIdx, sU, 0, 0.68, 0.88));
          fade(lB, at(sIdx, sU, 0, 0.72, 0.92));

          // Sweep P along major arc — angle stays locked at central/2!
          const pDeg = expVal !== null
            ? Number(expVal)
            : lerp(52, 128, easeInOut(at(sIdx, sU, 4, 0.08, 0.88)));
          const pAng = (pDeg * Math.PI) / 180;
          const px = cx + r * Math.cos(pAng), py = cy - r * Math.sin(pAng);
          radP.setAttribute("x2", px); radP.setAttribute("y2", py);
          chA.setAttribute("x2", px); chA.setAttribute("y2", py);
          chB.setAttribute("x2", px); chB.setAttribute("y2", py);
          dP.setAttribute("cx", px); dP.setAttribute("cy", py);
          lP.setAttribute("x", px); lP.setAttribute("y", py - 24);
          fade(radP, at(sIdx, sU, 2, 0.10, 0.58));
          fade(chA, at(sIdx, sU, 1, 0.12, 0.55));
          fade(chB, at(sIdx, sU, 1, 0.22, 0.65));
          fade(dP, at(sIdx, sU, 1, 0.08, 0.40));
          fade(lP, at(sIdx, sU, 1, 0.35, 0.70));
        },
        explore: {
          label: "Slide point P around major arc",
          min: 30, max: 150, step: 1, value: 90,
          format: () => `∠AOB = ${central}°  →  ∠APB is ALWAYS ${central / 2}°`,
        },
      };
    }

    // Keynote derivation board for custom Study Solver / Gemini / Groq questions
    const steps = (q.steps && q.steps.length) ? q.steps : [{ eq: q.answer_display || "", say: "" }];
    const count = steps.length;
    const rowH = Math.min(44, 300 / Math.max(1, count));
    const totalH = count * rowH;
    const startY = (VH - totalH) / 2 + rowH / 2;
    const rows = steps.map((st, i) => {
      const y = startY + i * rowH;
      const gRow = el("g", {}, stage);
      const box = el("rect", {
        x: 78, y: y - rowH * 0.41, width: 804, height: rowH * 0.82, rx: 7,
        fill: T.panel, stroke: T.panelBorder, "stroke-width": 1.4,
      }, gRow);
      const numBg = el("circle", { cx: 106, cy: y, r: 12, fill: T.dim }, gRow);
      const numTxt = txt(String(i + 1), 106, y, { fill: T.muted, "font-size": 12, "font-family": "Inter, sans-serif", "font-weight": 700 }, gRow);
      const eqText = String(st.eq || "").slice(0, 52);
      const eqNode = txt(eqText, 134, y, {
        "text-anchor": "start",
        fill: T.ink,
        "font-size": count > 6 ? 16 : 18,
        "font-weight": i === count - 1 ? 700 : 500,
      }, gRow);
      const beatTxt = st.visual_beat
        ? txt(String(st.visual_beat).toUpperCase().slice(0, 22), 864, y, {
            "text-anchor": "end",
            fill: T.muted,
            "font-size": 10.5,
            "font-family": "Inter, sans-serif",
            "font-weight": 600,
            "letter-spacing": 0.9,
          }, gRow)
        : null;
      return { gRow, box, numBg, numTxt, eqNode, beatTxt, isLast: i === count - 1 };
    });
    return {
      update(u, sIdx = 0, sU = u) {
        rows.forEach((r, i) => {
          const shown = at(sIdx, sU, i, 0.04, 0.34);
          fade(r.gRow, i < sIdx ? 0.62 : shown, 8);
          const active = i === sIdx;
          const accent = r.isLast ? T.green : T.yellow;
          r.box.setAttribute("stroke", active ? accent : T.panelBorder);
          r.box.setAttribute("stroke-width", active ? "2.2" : "1.2");
          r.numBg.setAttribute("fill", active ? accent : T.dim);
          r.numTxt.setAttribute("fill", active ? T.bg : T.muted);
          r.eqNode.setAttribute("fill", active ? accent : (r.isLast && i < sIdx ? T.green : T.ink));
          if (r.beatTxt) r.beatTxt.setAttribute("fill", active ? accent : T.muted);
        });
      },
    };
  }

  // -------------------------------------------------------------------------
  // Audio Engine — Neural TTS (edge-tts MP3 via /api/tts) + pre-fetching
  // -------------------------------------------------------------------------
  const audioEl = new Audio();
  audioEl.preload = "auto";
  const mp3Cache = new Map();
  let audioToken = 0;
  let waitingForAudioEnd = false;
  let holdTimer = null;

  function ttsUrl(text, voice, rate) {
    return "/api/tts?" + new URLSearchParams({
      text: String(text || "").trim(),
      voice: voice || "en-GB-RyanNeural",
      rate: String(rate || 1.0),
    }).toString();
  }

  function prefetchStepAudio(text, voice, rate) {
    const clean = String(text || "").trim();
    if (!clean) return Promise.resolve(null);
    const key = `${voice}|${rate}|${clean}`;
    if (mp3Cache.has(key)) return mp3Cache.get(key);
    const prom = fetch(ttsUrl(clean, voice, rate))
      .then((r) => {
        if (!r.ok) throw new Error("tts failed");
        return r.blob();
      })
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => null);
    mp3Cache.set(key, prom);
    return prom;
  }

  function prefetchAllSteps(q) {
    if (!q || !prefs.voiceEnabled) return;
    const voice = prefs.neuralVoice || "en-GB-RyanNeural";
    const rate = Number(prefs.voiceRate) || 1.0;
    (q.steps || []).forEach((s) => { if (s && s.say) prefetchStepAudio(s.say, voice, rate); });
  }

  function stopSpeech() {
    audioToken += 1;
    waitingForAudioEnd = false;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    try { audioEl.pause(); audioEl.currentTime = 0; } catch (_) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (_) {}
  }

  function fallbackBrowserSpeak(text, token) {
    if (!window.speechSynthesis) { waitingForAudioEnd = false; return; }
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = Number(prefs.voiceRate) || 1.0;
    const voices = window.speechSynthesis.getVoices() || [];
    const pref = voices.find((v) => /natural|neural|aria|ryan|samantha/i.test(v.name)) || voices.find((v) => /^en/i.test(v.lang));
    if (pref) utt.voice = pref;
    utt.onend = () => { if (token === audioToken) waitingForAudioEnd = false; };
    utt.onerror = () => { if (token === audioToken) waitingForAudioEnd = false; };
    window.speechSynthesis.speak(utt);
  }

  function speakCurrentStep() {
    if (!prefs.voiceEnabled || !activeQ) return;
    const s = (activeQ.steps || [])[activeStep];
    if (!s || !s.say) return;
    stopSpeech();
    const myToken = audioToken;
    const voice = prefs.neuralVoice || "en-GB-RyanNeural";
    const rate = Number(prefs.voiceRate) || 1.0;
    waitingForAudioEnd = true;

    prefetchStepAudio(s.say, voice, rate).then((objUrl) => {
      if (myToken !== audioToken || !playing || !prefs.voiceEnabled) return;
      if (!objUrl) { fallbackBrowserSpeak(s.say, myToken); return; }
      audioEl.src = objUrl;
      audioEl.onended = () => {
        if (myToken !== audioToken) return;
        holdTimer = setTimeout(() => { if (myToken === audioToken) waitingForAudioEnd = false; }, 480);
      };
      audioEl.onerror = () => { if (myToken === audioToken) fallbackBrowserSpeak(s.say, myToken); };
      audioEl.play().catch(() => { if (myToken === audioToken) waitingForAudioEnd = false; });
    });
  }

  // -------------------------------------------------------------------------
  // Controller State
  // -------------------------------------------------------------------------
  let rafId = null;
  let lastTs = 0;
  let playing = false;
  let curTime = 0;
  let totalTime = STEP_SEC;
  let speed = 1;
  let activeQ = null;
  let activeStep = -1;
  let scene = null;
  let prefs = { videoBg: "black", voiceEnabled: true, neuralVoice: "en-GB-RyanNeural", voiceRate: 1.0 };
  let fpsCount = 0;
  let fpsTimer = 0;
  let onPrefsChange = null;
  let exploreVal = null;

  const dom = {};
  function bindDom() {
    if (dom.bound) return;
    dom.modal = document.getElementById("videoModal");
    dom.stage = document.getElementById("playerStage");
    dom.svg = document.getElementById("playerSvg");
    dom.eqBox = document.getElementById("playerEquation");
    dom.caption = document.getElementById("playerCaption");
    dom.stepDots = document.getElementById("playerStepDots");
    dom.stepBadge = document.getElementById("playerStepBadge");
    dom.fpsBadge = document.getElementById("playerFpsBadge");
    dom.playBtn = document.getElementById("playerPlayBtn");
    dom.prevBtn = document.getElementById("playerPrevBtn");
    dom.nextBtn = document.getElementById("playerNextBtn");
    dom.scrub = document.getElementById("playerScrub");
    dom.timeLbl = document.getElementById("playerTime");
    dom.speedBtn = document.getElementById("playerSpeedBtn");
    dom.voiceBtn = document.getElementById("playerVoiceBtn");
    dom.bgBtn = document.getElementById("playerBgBtn");
    dom.fsBtn = document.getElementById("playerFsBtn");
    dom.title = document.getElementById("videoTitle");
    dom.statusTag = document.getElementById("videoStatusTag");
    dom.ansChip = document.getElementById("modalAnswerChip");
    dom.exploreBar = document.getElementById("playerExploreBar");
    dom.exploreLbl = document.getElementById("playerExploreLabel");
    dom.exploreInput = document.getElementById("playerExploreInput");
    dom.exploreVal = document.getElementById("playerExploreValue");
    dom.exploreReset = document.getElementById("playerExploreReset");

    dom.playBtn.addEventListener("click", togglePlay);
    dom.svg.parentElement.addEventListener("click", togglePlay);
    dom.svg.parentElement.title = "Click to play / pause (Space)";
    dom.prevBtn.addEventListener("click", () => jumpStep(-1));
    dom.nextBtn.addEventListener("click", () => jumpStep(1));
    dom.scrub.addEventListener("input", () => {
      stopSpeech();
      exploreVal = null;
      curTime = (Number(dom.scrub.value) / 1000) * totalTime;
      renderFrame(true);
    });
    if (dom.exploreInput) {
      dom.exploreInput.addEventListener("input", () => {
        if (!scene || !scene.explore) return;
        pauseLoop();
        exploreVal = Number(dom.exploreInput.value);
        dom.exploreVal.textContent = scene.explore.format(exploreVal);
        renderFrame(false);
      });
    }
    if (dom.exploreReset) {
      dom.exploreReset.addEventListener("click", () => {
        exploreVal = null;
        if (scene && scene.explore) {
          dom.exploreInput.value = String(scene.explore.value);
          dom.exploreVal.textContent = "Live animation mode";
        }
        renderFrame(false);
      });
    }
    const speeds = [0.75, 1, 1.25, 1.5, 2];
    dom.speedBtn.addEventListener("click", () => {
      speed = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
      dom.speedBtn.textContent = `${speed}×`;
    });
    dom.voiceBtn.addEventListener("click", () => {
      prefs.voiceEnabled = !prefs.voiceEnabled;
      syncQuickButtons();
      if (!prefs.voiceEnabled) stopSpeech();
      else speakCurrentStep();
      if (onPrefsChange) onPrefsChange(prefs);
    });
    dom.bgBtn.addEventListener("click", () => {
      prefs.videoBg = prefs.videoBg === "white" ? "black" : "white";
      applyTheme();
      if (activeQ) {
        scene = buildScene(dom.svg, activeQ.visual, activeQ, THEMES[prefs.videoBg] || THEMES.black);
        syncExploreBar();
        renderFrame(true);
      }
      if (onPrefsChange) onPrefsChange(prefs);
    });
    dom.fsBtn.addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (dom.stage.requestFullscreen) dom.stage.requestFullscreen().catch(() => {});
    });

    // Keyboard shortcuts while player modal is open
    window.addEventListener("keydown", (e) => {
      if (!dom.modal || dom.modal.classList.contains("hidden")) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); jumpStep(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); jumpStep(-1); }
      else if (e.key.toLowerCase() === "m") { dom.voiceBtn.click(); }
      else if (e.key.toLowerCase() === "b") { dom.bgBtn.click(); }
      else if (e.key.toLowerCase() === "f") { dom.fsBtn.click(); }
    });
    dom.bound = true;
  }

  function syncExploreBar() {
    if (!dom.exploreBar) return;
    if (!scene || !scene.explore) {
      dom.exploreBar.classList.add("hidden");
      return;
    }
    const cfg = scene.explore;
    dom.exploreLbl.textContent = cfg.label;
    dom.exploreInput.min = String(cfg.min);
    dom.exploreInput.max = String(cfg.max);
    dom.exploreInput.step = String(cfg.step);
    dom.exploreInput.value = String(exploreVal !== null ? exploreVal : cfg.value);
    dom.exploreVal.textContent = exploreVal !== null ? cfg.format(exploreVal) : "Drag to explore live";
    dom.exploreBar.classList.remove("hidden");
  }

  function applyTheme() {
    const mode = prefs.videoBg === "white" ? "white" : "black";
    dom.stage.classList.toggle("theme-white", mode === "white");
    dom.stage.classList.toggle("theme-black", mode === "black");
    syncQuickButtons();
  }

  function syncQuickButtons() {
    dom.voiceBtn.textContent = prefs.voiceEnabled ? "Voice On" : "Muted";
    dom.voiceBtn.classList.toggle("is-on", Boolean(prefs.voiceEnabled));
    dom.bgBtn.textContent = prefs.videoBg === "white" ? "White BG" : "Black BG";
  }

  function buildStepDots(count) {
    dom.stepDots.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "step-dot";
      b.title = `Jump to step ${i + 1}`;
      const fill = document.createElement("span");
      fill.className = "step-dot-fill";
      b.appendChild(fill);
      b.addEventListener("click", () => {
        exploreVal = null;
        curTime = (i / count) * totalTime + 0.02;
        activeStep = -1;
        renderFrame(true);
        if (playing) speakCurrentStep();
      });
      dom.stepDots.appendChild(b);
    }
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function animateSlideText() {
    dom.eqBox.classList.remove("slide-in");
    dom.caption.classList.remove("slide-in");
    void dom.eqBox.offsetWidth;
    dom.eqBox.classList.add("slide-in");
    dom.caption.classList.add("slide-in");
  }

  function renderFrame(forceText = false) {
    if (!activeQ || !scene) return;
    const progress = totalTime > 0 ? clamp(curTime / totalTime) : 1;
    const steps = (activeQ.steps && activeQ.steps.length) ? activeQ.steps : [{ eq: activeQ.answer_display || "", say: "" }];
    const idx = Math.min(steps.length - 1, Math.floor(progress * steps.length));

    // Sync local step animation progress directly to real Neural TTS playback!
    let stepLocal = clamp(progress * steps.length - idx);
    if (prefs.voiceEnabled && playing && idx === activeStep) {
      if (!audioEl.paused && audioEl.duration > 0 && isFinite(audioEl.duration)) {
        stepLocal = clamp(audioEl.currentTime / audioEl.duration);
      } else if (waitingForAudioEnd && audioEl.ended) {
        stepLocal = 1;
      }
    }
    scene.update(progress, idx, stepLocal, exploreVal);

    // Smooth real-time progress fill inside the active step pill!
    Array.from(dom.stepDots.children).forEach((dot, i) => {
      const fill = dot.querySelector(".step-dot-fill");
      if (!fill) return;
      if (i < idx) fill.style.width = "100%";
      else if (i === idx) fill.style.width = `${(stepLocal * 100).toFixed(1)}%`;
      else fill.style.width = "0%";
    });

    const T = THEMES[prefs.videoBg === "white" ? "white" : "black"];
    if (idx !== activeStep || forceText) {
      const changed = idx !== activeStep;
      activeStep = idx;
      const st = steps[idx];
      renderEquation(dom.eqBox, st.eq || "", T);
      dom.caption.textContent = st.say || "";
      dom.stepBadge.textContent = `Step ${idx + 1} of ${steps.length}`;
      Array.from(dom.stepDots.children).forEach((dot, i) => {
        dot.classList.toggle("active", i === idx);
        dot.classList.toggle("done", i < idx);
      });
      if (changed) animateSlideText();
      if (changed && playing) speakCurrentStep();
    }

    dom.scrub.value = String(Math.round(progress * 1000));
    dom.timeLbl.textContent = `${fmtTime(curTime)} / ${fmtTime(totalTime)}`;
  }

  function tick(ts) {
    if (!playing) { rafId = null; return; }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    fpsCount += 1;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      if (dom.fpsBadge) dom.fpsBadge.textContent = `${Math.round(fpsCount / fpsTimer)} fps`;
      fpsCount = 0;
      fpsTimer = 0;
    }

    const steps = (activeQ && activeQ.steps && activeQ.steps.length) ? activeQ.steps : [{}];
    const stepDur = totalTime / steps.length;
    const curStepEnd = (activeStep + 1) * stepDur - 0.04;
    let nextTime = curTime + dt * speed;
    if (prefs.voiceEnabled && waitingForAudioEnd && nextTime >= curStepEnd) {
      nextTime = Math.min(curTime, curStepEnd);
    }

    curTime = nextTime;
    if (curTime >= totalTime) {
      curTime = totalTime;
      playing = false;
      dom.playBtn.textContent = "Replay";
      renderFrame();
      rafId = null;
      return;
    }
    renderFrame();
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    playing = true;
    lastTs = 0;
    dom.playBtn.textContent = "Pause";
    rafId = requestAnimationFrame(tick);
  }

  function pauseLoop() {
    playing = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    stopSpeech();
    dom.playBtn.textContent = curTime >= totalTime ? "Replay" : "Play";
  }

  function togglePlay() {
    if (playing) pauseLoop();
    else {
      if (curTime >= totalTime) { curTime = 0; activeStep = -1; }
      startLoop();
      speakCurrentStep();
    }
  }

  function jumpStep(delta) {
    if (!activeQ) return;
    const steps = (activeQ.steps && activeQ.steps.length) ? activeQ.steps : [{}];
    const nextIdx = clamp(activeStep + delta, 0, steps.length - 1);
    curTime = (nextIdx / steps.length) * totalTime + 0.02;
    activeStep = -1;
    renderFrame(true);
    if (playing) speakCurrentStep();
  }

  window.MathlePlayer = {
    open(q, answerDisplay, userPrefs, opts = {}) {
      bindDom();
      prefs = Object.assign({}, prefs, userPrefs || {});
      if (opts.onPrefsChange) onPrefsChange = opts.onPrefsChange;
      activeQ = q;
      activeStep = -1;
      exploreVal = null;
      const steps = (q.steps && q.steps.length) ? q.steps : [{ eq: answerDisplay || "", say: "" }];
      totalTime = Math.max(MIN_VIDEO_SEC, steps.length * STEP_SEC);
      curTime = 0;
      dom.title.textContent = q.title || "Visual Walkthrough";
      dom.statusTag.textContent = `${q.chapter || "Mathle"} · Guided Proof`;
      dom.ansChip.textContent = answerDisplay ? `Answer: ${answerDisplay}` : "Walkthrough";
      dom.fpsBadge.textContent = "Live";
      buildStepDots(steps.length);
      applyTheme();
      scene = buildScene(dom.svg, q.visual, q, THEMES[prefs.videoBg === "white" ? "white" : "black"]);
      syncExploreBar();
      dom.modal.classList.remove("hidden");
      prefetchAllSteps(q);
      renderFrame(true);
      startLoop();
      speakCurrentStep();
    },
    close() {
      if (!dom.bound) return;
      pauseLoop();
      dom.modal.classList.add("hidden");
    },
    updatePrefs(newPrefs) {
      prefs = Object.assign({}, prefs, newPrefs || {});
      if (!dom.bound) return;
      applyTheme();
      if (activeQ && !dom.modal.classList.contains("hidden")) {
        scene = buildScene(dom.svg, activeQ.visual, activeQ, THEMES[prefs.videoBg === "white" ? "white" : "black"]);
        renderFrame(true);
      }
    },
  };
})();
