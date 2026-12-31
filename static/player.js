/**
 * Mathle Animation Player — Instant 3Blue1Brown-style Vector SVG + KaTeX Engine
 * Runs natively at full display refresh rate (60 / 120 / 144 / 240 FPS) via
 * requestAnimationFrame + geometricPrecision SVG, zero server wait, 100% offline.
 */
(function () {
  const VW = 960;
  const VH = 540;
  const STEP_SEC = 8.5; // unhurried, deep 3B1B-style pacing (~50–68s per walkthrough)

  const THEMES = {
    black: {
      bg: "#000000",
      panel: "rgba(18, 18, 22, 0.86)",
      panelBorder: "rgba(255, 255, 255, 0.12)",
      ink: "#f2f2f7",
      muted: "#9499ad",
      grid: "rgba(255, 255, 255, 0.08)",
      axis: "#7f869d",
      blue: "#58c4dd",
      yellow: "#f7d969",
      teal: "#5cd0b3",
      coral: "#fc6255",
      green: "#83c167",
      purple: "#c4a7e7",
      dim: "#2a2b36",
      fillAlpha: 0.2,
    },
    white: {
      bg: "#ffffff",
      panel: "rgba(248, 249, 252, 0.92)",
      panelBorder: "rgba(17, 19, 24, 0.12)",
      ink: "#111318",
      muted: "#5b6275",
      grid: "rgba(17, 19, 24, 0.07)",
      axis: "#6c7387",
      blue: "#0b6e99",
      yellow: "#b56f00",
      teal: "#0a7a64",
      coral: "#c9342b",
      green: "#2b7a21",
      purple: "#6b4699",
      dim: "#e2e5ee",
      fillAlpha: 0.14,
    },
  };

  // Easing helpers (Manim-like smooth curves)
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const seg = (t, a, b) => clamp((t - a) / Math.max(0.0001, b - a));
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

  function drawStroke(node, p) {
    const v = easeInOut(p);
    if (!node._len) {
      try { node._len = node.getTotalLength(); } catch (_) { node._len = 1000; }
      node.style.strokeDasharray = `${node._len}`;
    }
    node.style.strokeDashoffset = `${node._len * (1 - v)}`;
    node.style.opacity = v > 0.005 ? "1" : "0";
  }

  function fade(node, p, dy = 0) {
    const v = easeOut(p);
    node.style.opacity = `${v}`;
    if (dy !== 0) node.setAttribute("transform", `translate(0 ${(1 - v) * dy})`);
  }

  function pop(node, cx, cy, p) {
    const v = easeOutBack(p);
    node.style.opacity = `${clamp(p * 3)}`;
    node.setAttribute("transform", `translate(${cx} ${cy}) scale(${Math.max(0.001, v)}) translate(${-cx} ${-cy})`);
  }

  function addGrid(g, T, step = 60, opacity = 1) {
    const gg = el("g", { opacity }, g);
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
    el("line", { x1: xMin, y1: cy, x2: xMax, y2: cy, stroke: T.axis, "stroke-width": 2.2, "stroke-linecap": "round" }, ag);
    el("line", { x1: cx, y1: yMax, x2: cx, y2: yMin, stroke: T.axis, "stroke-width": 2.2, "stroke-linecap": "round" }, ag);
    el("polygon", { points: `${xMax + 8},${cy} ${xMax - 5},${cy - 5} ${xMax - 5},${cy + 5}`, fill: T.axis }, ag);
    el("polygon", { points: `${cx},${yMin - 8} ${cx - 5},${yMin + 5} ${cx + 5},${yMin + 5}`, fill: T.axis }, ag);
    return ag;
  }

  function rightAngle(g, x, y, dx1, dy1, dx2, dy2, s, color) {
    const p1 = `${x + dx1 * s},${y + dy1 * s}`;
    const p2 = `${x + (dx1 + dx2) * s},${y + (dy1 + dy2) * s}`;
    const p3 = `${x + dx2 * s},${y + dy2 * s}`;
    return el("polyline", { points: `${p1} ${p2} ${p3}`, fill: "none", stroke: color, "stroke-width": 2 }, g);
  }

  function arcPath(cx, cy, r, a0, a1) {
    const x0 = cx + r * Math.cos(a0), y0 = cy - r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1), y1 = cy - r * Math.sin(a1);
    const large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    const sweep = a1 > a0 ? 0 : 1;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  function toTex(raw) {
    if (!raw) return "";
    let s = String(raw)
      .replace(/−/g, "-")
      .replace(/→/g, "\\to ")
      .replace(/⇒/g, "\\implies ")
      .replace(/≥/g, "\\ge ")
      .replace(/≤/g, "\\le ")
      .replace(/≠/g, "\\ne ")
      .replace(/≡/g, "\\equiv ")
      .replace(/∞/g, "\\infty ")
      .replace(/·/g, "\\cdot ")
      .replace(/×/g, "\\times ")
      .replace(/Δ/g, "\\Delta ")
      .replace(/θ/g, "\\theta ")
      .replace(/α/g, "\\alpha ")
      .replace(/β/g, "\\beta ")
      .replace(/π/g, "\\pi ")
      .replace(/√\(([^)]+)\)/g, "\\sqrt{$1}")
      .replace(/√([0-9a-zA-Z]+)/g, "\\sqrt{$1}")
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
      .replace(/\bunits\b/g, "\\text{ units}");
    return s;
  }

  function renderEquation(container, rawEq, color) {
    container.innerHTML = "";
    container.style.color = color;
    if (!rawEq) return;
    if (window.katex && window.katex.render) {
      try {
        window.katex.render(toTex(rawEq), container, {
          displayMode: false,
          throwOnError: false,
          strict: false,
        });
        return;
      } catch (_) {}
    }
    container.textContent = rawEq;
  }

  // -------------------------------------------------------------------------
  // Scene Builders — each returns { update(progress01) }
  // -------------------------------------------------------------------------
  function buildScene(svg, vis, q, T) {
    svg.innerHTML = "";
    const root = el("g", {}, svg);
    el("rect", { x: 0, y: 0, width: VW, height: VH, fill: T.bg }, root);
    const t = (vis && vis.type) || "generic";

    // Top-right subtle coordinate grid (fades smoothly in)
    const grid = addGrid(root, T, 60, 0.85);
    const stage = el("g", {}, root);

    // Subtle scene-specific top margin center area (keeps bottom clear for eq + caption!)
    // Safe drawing box: x in [70..890], y in [42..382]

    if (t === "trig_double") {
      const a = vis.a || 3, b = vis.b || 4, c = vis.c || 5;
      const maxS = Math.max(a, b);
      const sc = 195 / maxS;
      const Bx = 480, By = 232;
      const Ax = Bx - b * sc * 0.92;
      const Cy = By - a * sc * 0.66;
      const C2y = By + a * sc * 0.66;
      const theta = Math.atan2(By - Cy, Bx - Ax);

      const tri1 = el("polygon", { points: `${Ax},${By} ${Bx},${By} ${Bx},${Cy}`, fill: T.blue, "fill-opacity": 0 }, stage);
      const tri2 = el("polygon", { points: `${Ax},${By} ${Bx},${By} ${Bx},${C2y}`, fill: T.purple, "fill-opacity": 0 }, stage);
      const sAB = el("line", { x1: Ax, y1: By, x2: Bx, y2: By, stroke: T.teal, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const sBC = el("line", { x1: Bx, y1: By, x2: Bx, y2: Cy, stroke: T.coral, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const sAC = el("line", { x1: Ax, y1: By, x2: Bx, y2: Cy, stroke: T.ink, "stroke-width": 4, "stroke-linecap": "round" }, stage);
      const sBC2 = el("line", { x1: Bx, y1: By, x2: Bx, y2: C2y, stroke: T.coral, "stroke-width": 3.2, "stroke-dasharray": "8 6" }, stage);
      const sAC2 = el("line", { x1: Ax, y1: By, x2: Bx, y2: C2y, stroke: T.purple, "stroke-width": 3.5, "stroke-dasharray": "8 6" }, stage);
      const ra = rightAngle(stage, Bx, By, -1, 0, 0, -1, 18, T.yellow);
      const arc1 = el("path", { d: arcPath(Ax, By, 52, 0, theta), fill: "none", stroke: T.yellow, "stroke-width": 3.2 }, stage);
      const arc2 = el("path", { d: arcPath(Ax, By, 70, -theta, theta), fill: "none", stroke: T.yellow, "stroke-width": 3.2 }, stage);

      const dA = el("circle", { cx: Ax, cy: By, r: 6.5, fill: T.yellow }, stage);
      const dB = el("circle", { cx: Bx, cy: By, r: 6, fill: T.teal }, stage);
      const dC = el("circle", { cx: Bx, cy: Cy, r: 6, fill: T.coral }, stage);
      const dC2 = el("circle", { cx: Bx, cy: C2y, r: 6, fill: T.purple }, stage);

      const lA = txt("A", Ax - 24, By + 2, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);
      const lB = txt("B", Bx + 24, By + 2, { fill: T.teal, "font-size": 24, "font-weight": 700 }, stage);
      const lC = txt("C", Bx + 24, Cy - 8, { fill: T.coral, "font-size": 24, "font-weight": 700 }, stage);
      const lC2 = txt("C′", Bx + 26, C2y + 8, { fill: T.purple, "font-size": 24, "font-weight": 700 }, stage);
      const lSideA = txt(`a = ${a}`, Bx + 54, (By + Cy) / 2, { fill: T.coral, "font-size": 20 }, stage);
      const lSideB = txt(`b = ${b}`, (Ax + Bx) / 2, By + 28, { fill: T.teal, "font-size": 20 }, stage);
      const lSideC = txt(`c = ${c}`, (Ax + Bx) / 2 - 30, (By + Cy) / 2 - 18, { fill: T.ink, "font-size": 20 }, stage);
      const lTh = txt("θ", Ax + 72, By - 22, { fill: T.yellow, "font-size": 22, "font-style": "italic" }, stage);
      const l2Th = txt("2θ", Ax + 96, By + 2, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, stage);

      const badge = el("g", {}, stage);
      el("rect", { x: 640, y: 120, width: 250, height: 112, rx: 10, fill: T.panel, stroke: T.panelBorder, "stroke-width": 1.5 }, badge);
      txt(`sin θ = ${a}/${c}`, 765, 152, { fill: T.coral, "font-size": 21 }, badge);
      txt(`cos θ = ${b}/${c}`, 765, 184, { fill: T.teal, "font-size": 21 }, badge);
      txt("Area(ACC′) = ½·c²·sin 2θ", 765, 214, { fill: T.yellow, "font-size": 16 }, badge);

      return {
        update(u) {
          drawStroke(sAB, seg(u, 0.02, 0.14));
          drawStroke(sBC, seg(u, 0.10, 0.22));
          drawStroke(sAC, seg(u, 0.18, 0.30));
          fade(ra, seg(u, 0.24, 0.32));
          pop(dA, Ax, By, seg(u, 0.06, 0.16));
          pop(dB, Bx, By, seg(u, 0.12, 0.22));
          pop(dC, Bx, Cy, seg(u, 0.20, 0.30));
          fade(lA, seg(u, 0.10, 0.20), 6);
          fade(lB, seg(u, 0.16, 0.26), 6);
          fade(lC, seg(u, 0.24, 0.34), 6);
          fade(lSideA, seg(u, 0.28, 0.38));
          fade(lSideB, seg(u, 0.30, 0.40));
          fade(lSideC, seg(u, 0.32, 0.42));
          drawStroke(arc1, seg(u, 0.32, 0.42));
          fade(lTh, seg(u, 0.38, 0.46));
          tri1.setAttribute("fill-opacity", `${T.fillAlpha * easeOut(seg(u, 0.28, 0.42))}`);

          // Unfold mirror triangle ACC′
          drawStroke(sBC2, seg(u, 0.48, 0.62));
          drawStroke(sAC2, seg(u, 0.54, 0.68));
          pop(dC2, Bx, C2y, seg(u, 0.60, 0.70));
          fade(lC2, seg(u, 0.62, 0.72), 6);
          tri2.setAttribute("fill-opacity", `${T.fillAlpha * easeOut(seg(u, 0.62, 0.76))}`);
          drawStroke(arc2, seg(u, 0.66, 0.80));
          fade(l2Th, seg(u, 0.74, 0.84));
          fade(badge, seg(u, 0.55, 0.72), 10);
        },
      };
    }

    if (t === "limit_sinc") {
      const a = vis.a || 3, b = vis.b || 2;
      const ratio = a / b;
      const cx = 480, cy = 290, sx = 115, sy = 155 / Math.max(1, ratio * 0.8);
      addAxes(stage, T, cx, cy, 130, 830, 62, 355);
      let d = "";
      for (let i = -180; i <= 180; i++) {
        const x = (i / 180) * 3.0;
        const y = Math.abs(x) < 1e-3 ? ratio : Math.sin(a * x) / (b * x);
        d += (i === -180 ? "M" : "L") + (cx + x * sx).toFixed(2) + "," + (cy - y * sy).toFixed(2);
      }
      const hy = cy - ratio * sy;
      const guide = el("line", { x1: 250, y1: hy, x2: 710, y2: hy, stroke: T.yellow, "stroke-width": 2, "stroke-dasharray": "7 6", opacity: 0 }, stage);
      const curve = el("path", { d, fill: "none", stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const hole = el("circle", { cx, cy: hy, r: 9, fill: T.bg, stroke: T.yellow, "stroke-width": 3.5 }, stage);
      const ring = el("circle", { cx, cy: hy, r: 22, fill: "none", stroke: T.yellow, "stroke-width": 2.4, opacity: 0 }, stage);
      const dotL = el("circle", { cx: cx - 180, cy, r: 7, fill: T.coral }, stage);
      const dotR = el("circle", { cx: cx + 180, cy, r: 7, fill: T.teal }, stage);
      const lbl = txt(`y → ${a}/${b}`, cx + 78, hy - 22, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);
      const xLbl = txt("x", 848, cy + 2, { fill: T.muted, "font-size": 20, "font-style": "italic" }, stage);

      return {
        update(u) {
          fade(xLbl, seg(u, 0, 0.12));
          drawStroke(curve, seg(u, 0.06, 0.36));
          fade(guide, seg(u, 0.30, 0.44));
          pop(hole, cx, hy, seg(u, 0.34, 0.46));

          // Slide left & right dots toward x = 0 hole
          const slide = easeInOut(seg(u, 0.42, 0.80));
          const xl = lerp(-2.2, -0.06, slide);
          const xr = lerp(2.2, 0.06, slide);
          const yl = Math.sin(a * xl) / (b * xl);
          const yr = Math.sin(a * xr) / (b * xr);
          dotL.setAttribute("cx", cx + xl * sx);
          dotL.setAttribute("cy", cy - yl * sy);
          dotR.setAttribute("cx", cx + xr * sx);
          dotR.setAttribute("cy", cy - yr * sy);
          dotL.style.opacity = `${easeOut(seg(u, 0.38, 0.46))}`;
          dotR.style.opacity = `${easeOut(seg(u, 0.38, 0.46))}`;

          const pulse = seg(u, 0.78, 0.96);
          ring.setAttribute("r", `${14 + easeOut(pulse) * 24}`);
          ring.style.opacity = `${pulse > 0 ? (1 - pulse) * 0.95 : 0}`;
          fade(lbl, seg(u, 0.70, 0.86), 8);
        },
      };
    }

    if (t === "derivative") {
      const a = vis.a || 1, b = vis.b || 0, c = vis.c || 0, x0 = vis.x0 || 1;
      const fn = (x) => a * x * x + b * x + c;
      const y0 = fn(x0);
      const slope = 2 * a * x0 + b;
      const cx = 480, cy = 320, sx = 76;
      const ys = [];
      for (let i = -3; i <= 3; i += 0.25) ys.push(fn(x0 + i));
      const yMin = Math.min(...ys), yMax = Math.max(...ys);
      const sy = 225 / Math.max(4, yMax - yMin);
      const mx = (x) => cx + (x - x0) * sx;
      const my = (y) => cy - (y - yMin) * sy;

      addAxes(stage, T, mx(0) > 160 && mx(0) < 800 ? mx(0) : 220, Math.min(345, Math.max(95, my(0))), 130, 830, 62, 355);
      let d = "";
      for (let i = -100; i <= 100; i++) {
        const x = x0 + (i / 100) * 3.1;
        d += (i === -100 ? "M" : "L") + mx(x).toFixed(2) + "," + my(fn(x)).toFixed(2);
      }
      const curve = el("path", { d, fill: "none", stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const secLine = el("line", { stroke: T.yellow, "stroke-width": 3.2, "stroke-linecap": "round" }, stage);
      const triH = el("line", { stroke: T.teal, "stroke-width": 2.4, "stroke-dasharray": "6 5" }, stage);
      const triV = el("line", { stroke: T.coral, "stroke-width": 2.4, "stroke-dasharray": "6 5" }, stage);
      const dotP = el("circle", { cx: mx(x0), cy: my(y0), r: 7.5, fill: T.coral }, stage);
      const dotQ = el("circle", { cx: mx(x0 + 1.5), cy: my(fn(x0 + 1.5)), r: 6.5, fill: T.yellow }, stage);
      const lP = txt(`P (${x0}, ${y0})`, mx(x0) - 56, my(y0) - 18, { fill: T.coral, "font-size": 19, "font-weight": 700 }, stage);
      const lQ = txt("Q", mx(x0 + 1.5) + 18, my(fn(x0 + 1.5)) - 14, { fill: T.yellow, "font-size": 19, "font-style": "italic" }, stage);
      const lSlope = txt(`slope = ${slope}`, mx(x0) + 110, my(y0) + 28, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);

      return {
        update(u) {
          drawStroke(curve, seg(u, 0.04, 0.30));
          pop(dotP, mx(x0), my(y0), seg(u, 0.24, 0.34));
          fade(lP, seg(u, 0.28, 0.38));

          // Animate Q sliding toward P so secant rotates smoothly into the tangent!
          const h = lerp(1.6, 0.001, easeInOut(seg(u, 0.40, 0.78)));
          const qx = x0 + h, qy = fn(qx);
          const mCur = (qy - y0) / h;
          const x1 = x0 - 1.9, x2 = x0 + 1.9;
          secLine.setAttribute("x1", mx(x1));
          secLine.setAttribute("y1", my(y0 + mCur * (x1 - x0)));
          secLine.setAttribute("x2", mx(x2));
          secLine.setAttribute("y2", my(y0 + mCur * (x2 - x0)));
          secLine.style.opacity = `${easeOut(seg(u, 0.34, 0.42))}`;

          dotQ.setAttribute("cx", mx(qx));
          dotQ.setAttribute("cy", my(qy));
          dotQ.style.opacity = `${seg(u, 0.34, 0.42) * (1 - seg(u, 0.74, 0.82))}`;
          lQ.setAttribute("x", mx(qx) + 16);
          lQ.setAttribute("y", my(qy) - 16);
          lQ.style.opacity = dotQ.style.opacity;

          const showTri = seg(u, 0.40, 0.48) * (1 - seg(u, 0.70, 0.78));
          triH.setAttribute("x1", mx(x0)); triH.setAttribute("y1", my(y0));
          triH.setAttribute("x2", mx(qx)); triH.setAttribute("y2", my(y0));
          triV.setAttribute("x1", mx(qx)); triV.setAttribute("y1", my(y0));
          triV.setAttribute("x2", mx(qx)); triV.setAttribute("y2", my(qy));
          triH.style.opacity = `${showTri}`;
          triV.style.opacity = `${showTri}`;

          fade(lSlope, seg(u, 0.74, 0.90), 8);
        },
      };
    }

    if (t === "quadratic") {
      const m = vis.m || 3, k = vis.k || m * m;
      const cx = 480, cy = 285;
      addAxes(stage, T, cx - 180, cy, 120, 840, 58, 358);
      const axisSym = el("line", { x1: cx, y1: 68, x2: cx, y2: 345, stroke: T.yellow, "stroke-width": 1.8, "stroke-dasharray": "6 6", opacity: 0 }, stage);
      let baseD = "";
      for (let i = -80; i <= 80; i++) {
        const dx = (i / 80) * 3.1;
        baseD += (i === -80 ? "M" : "L") + (cx + dx * 72).toFixed(2) + "," + (cy - dx * dx * 24).toFixed(2);
      }
      const curve = el("path", { d: baseD, fill: "none", stroke: T.blue, "stroke-width": 4.4, "stroke-linecap": "round" }, stage);
      const vDot = el("circle", { cx, cy, r: 8, fill: T.green }, stage);
      const ring = el("circle", { cx, cy, r: 20, fill: "none", stroke: T.green, "stroke-width": 2.4, opacity: 0 }, stage);
      const vLbl = txt(`Vertex (${m}, 0)  ·  k = ${k}`, cx, cy + 36, { fill: T.green, "font-size": 22, "font-weight": 700 }, stage);
      const dLbl = txt("Δ = b² − 4ac = 0", cx + 220, 120, { fill: T.yellow, "font-size": 22 }, stage);

      return {
        update(u) {
          drawStroke(curve, seg(u, 0.04, 0.28));
          // Slide parabola smoothly up/down to kiss x-axis at tangent point!
          const slide = easeInOut(seg(u, 0.28, 0.68));
          const offsetY = lerp(-56, 0, slide);
          curve.setAttribute("transform", `translate(0 ${offsetY})`);
          vDot.setAttribute("cy", cy + offsetY);
          vDot.style.opacity = `${easeOut(seg(u, 0.24, 0.34))}`;
          fade(axisSym, seg(u, 0.36, 0.50));
          const pulse = seg(u, 0.68, 0.90);
          ring.setAttribute("r", `${10 + easeOut(pulse) * 26}`);
          ring.style.opacity = `${pulse > 0 ? (1 - pulse) * 0.9 : 0}`;
          fade(vLbl, seg(u, 0.66, 0.82), 8);
          fade(dLbl, seg(u, 0.44, 0.60), 8);
        },
      };
    }

    if (t === "complex") {
      const cx = 480, cy = 225, r = 115;
      addAxes(stage, T, cx, cy, 240, 720, 62, 365);
      const unit = el("circle", { cx, cy, r, fill: "none", stroke: T.blue, "stroke-width": 2.4, "stroke-opacity": 0.6 }, stage);
      const rotArc = el("path", { d: arcPath(cx, cy, r * 0.55, 0, Math.PI / 2), fill: "none", stroke: T.yellow, "stroke-width": 2.8 }, stage);
      const vec = el("line", { x1: cx, y1: cy, x2: cx + r, y2: cy, stroke: T.coral, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const tip = el("circle", { cx: cx + r, cy, r: 7, fill: T.coral }, stage);
      const pts = [[1, 0, "1", T.ink, 24, 0], [0, 1, "i", T.blue, 0, -24], [-1, 0, "−1", T.coral, -28, 0], [0, -1, "−i", T.purple, 0, 26]];
      const labels = pts.map(([px, py, s, col, ox, oy]) => {
        el("circle", { cx: cx + px * r, cy: cy - py * r, r: 4.5, fill: col }, stage);
        return txt(s, cx + px * r + ox, cy - py * r + oy, { fill: col, "font-size": 21, "font-weight": 700 }, stage);
      });
      const r1 = vis.r1 ?? 0, r2 = vis.r2 ?? 1;
      const re = vis.re ?? 1, im = vis.im ?? 1;
      const sumLine = el("line", { x1: cx, y1: cy, x2: cx + re * r, y2: cy - im * r, stroke: T.green, "stroke-width": 4.4, "stroke-linecap": "round" }, stage);
      const sumDot = el("circle", { cx: cx + re * r, cy: cy - im * r, r: 8.5, fill: T.green }, stage);
      const resLbl = txt(`i^${r1} + i^${r2}`, cx + 235, 118, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, stage);

      return {
        update(u) {
          drawStroke(unit, seg(u, 0.04, 0.24));
          labels.forEach((l, i) => fade(l, seg(u, 0.14 + i * 0.06, 0.28 + i * 0.06)));
          drawStroke(rotArc, seg(u, 0.26, 0.40));
          const ang = easeInOut(seg(u, 0.30, 0.68)) * (Math.PI / 2) * (r1 + 4);
          const vx = cx + r * Math.cos(ang);
          const vy = cy - r * Math.sin(ang);
          vec.setAttribute("x2", vx); vec.setAttribute("y2", vy);
          tip.setAttribute("cx", vx); tip.setAttribute("cy", vy);
          vec.style.opacity = `${easeOut(seg(u, 0.22, 0.32))}`;
          tip.style.opacity = vec.style.opacity;
          drawStroke(sumLine, seg(u, 0.66, 0.84));
          pop(sumDot, cx + re * r, cy - im * r, seg(u, 0.78, 0.90));
          fade(resLbl, seg(u, 0.64, 0.80), 8);
        },
      };
    }

    if (t === "parabola") {
      const a = vis.a || 3;
      const vx = 390, cy = 220, sc = 28;
      const fx = vx + a * sc * 0.75, dx = vx - a * sc * 0.75;
      addAxes(stage, T, vx, cy, 140, 820, 58, 360);
      const dir = el("line", { x1: dx, y1: 62, x2: dx, y2: 356, stroke: T.coral, "stroke-width": 2.6, "stroke-dasharray": "8 6" }, stage);
      let d = "";
      for (let i = -70; i <= 70; i++) {
        const y = (i / 70) * 4.9;
        const x = (y * y) / (4 * 0.75 * a) * (a * 0.75);
        d += (i === -70 ? "M" : "L") + (vx + x * sc * 0.36).toFixed(2) + "," + (cy - y * sc).toFixed(2);
      }
      const curve = el("path", { d, fill: "none", stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const segPM = el("line", { stroke: T.coral, "stroke-width": 3.4, "stroke-linecap": "round" }, stage);
      const segPF = el("line", { stroke: T.teal, "stroke-width": 3.4, "stroke-linecap": "round" }, stage);
      const dotF = el("circle", { cx: fx, cy, r: 7, fill: T.yellow }, stage);
      const dotP = el("circle", { r: 7.5, fill: T.ink }, stage);
      const dotM = el("circle", { r: 6, fill: T.coral }, stage);
      const lF = txt(`F (${a}, 0)`, fx, cy + 28, { fill: T.yellow, "font-size": 19, "font-weight": 700 }, stage);
      const lDir = txt(`x = −${a}`, dx, 48, { fill: T.coral, "font-size": 18 }, stage);
      const lEq = txt("PF = PM = x + a", 695, 118, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, stage);

      return {
        update(u) {
          drawStroke(curve, seg(u, 0.04, 0.30));
          fade(dir, seg(u, 0.16, 0.32));
          fade(lDir, seg(u, 0.22, 0.36));
          pop(dotF, fx, cy, seg(u, 0.24, 0.36));
          fade(lF, seg(u, 0.28, 0.40));
          // Sweep point P smoothly along the parabola
          const sweep = easeInOut(seg(u, 0.34, 0.90));
          const y = lerp(-3.6, 3.8, sweep);
          const x = (y * y) / (4 * 0.75 * a) * (a * 0.75);
          const px = vx + x * sc * 0.36, py = cy - y * sc;
          segPM.setAttribute("x1", dx); segPM.setAttribute("y1", py);
          segPM.setAttribute("x2", px); segPM.setAttribute("y2", py);
          segPF.setAttribute("x1", fx); segPF.setAttribute("y1", cy);
          segPF.setAttribute("x2", px); segPF.setAttribute("y2", py);
          dotP.setAttribute("cx", px); dotP.setAttribute("cy", py);
          dotM.setAttribute("cx", dx); dotM.setAttribute("cy", py);
          const visP = easeOut(seg(u, 0.32, 0.42));
          [segPM, segPF, dotP, dotM].forEach((n) => (n.style.opacity = `${visP}`));
          fade(lEq, seg(u, 0.50, 0.68), 8);
        },
      };
    }

    if (t === "infinite_gp") {
      const r = vis.r || 0.5;
      const palette = [T.blue, T.teal, T.yellow, T.coral, T.purple, T.green];
      const ox = 330, oy = 66, size = 300;
      const frame = el("rect", { x: ox, y: oy, width: size, height: size, fill: "none", stroke: T.axis, "stroke-width": 2.4 }, stage);
      let x = ox, y = oy, w = size, h = size;
      const rects = [];
      for (let i = 0; i < 8; i++) {
        const col = palette[i % palette.length];
        let rx, ry, rw, rh;
        if (i % 2 === 0) {
          rw = w * r; rh = h; rx = x; ry = y;
          x += rw; w -= rw;
        } else {
          rw = w; rh = h * r; rx = x; ry = y;
          y += rh; h -= rh;
        }
        const rn = el("rect", { x: rx, y: ry, width: rw, height: rh, fill: col, "fill-opacity": 0.72, stroke: T.bg, "stroke-width": 2 }, stage);
        rects.push({ node: rn, i });
      }
      const lbl = txt(`S∞ = ${vis.a} / (1 − ${r.toFixed(2)}) = ${vis.s_inf}`, 480, 392, { fill: T.yellow, "font-size": 24, "font-weight": 700 }, stage);
      return {
        update(u) {
          drawStroke(frame, seg(u, 0.02, 0.16));
          rects.forEach(({ node, i }) => {
            fade(node, seg(u, 0.16 + i * 0.08, 0.28 + i * 0.08));
          });
          fade(lbl, seg(u, 0.74, 0.90), 8);
        },
      };
    }

    if (t === "odd_squares") {
      const n = Math.min(vis.n || 6, 7);
      const cell = 290 / n;
      const ox = 480 - 145, oy = 352;
      const cols = [T.yellow, T.coral, T.teal, T.blue, T.purple, T.green, T.yellow];
      const layers = [];
      for (let k = 1; k <= n; k++) {
        const lg = el("g", {}, stage);
        for (let i = 0; i < k; i++) {
          for (let j = 0; j < k; j++) {
            if (Math.max(i, j) !== k - 1) continue;
            el("rect", {
              x: ox + i * cell + 2,
              y: oy - (j + 1) * cell + 2,
              width: cell - 4,
              height: cell - 4,
              rx: 5,
              fill: cols[(k - 1) % cols.length],
              "fill-opacity": 0.82,
            }, lg);
          }
        }
        layers.push(lg);
      }
      const lbl = txt(`${vis.real_n}² = ${vis.ans}`, 760, 210, { fill: T.yellow, "font-size": 30, "font-weight": 700 }, stage);
      return {
        update(u) {
          layers.forEach((lg, idx) => {
            const p = seg(u, 0.06 + idx * 0.095, 0.20 + idx * 0.095);
            fade(lg, p, -12);
          });
          fade(lbl, seg(u, 0.72, 0.88), 8);
        },
      };
    }

    if (t === "cond_prob") {
      const ms = vis.min_sum || 9;
      const cs = 46, ox = 342, oy = 70;
      const tiles = [];
      for (let r = 1; r <= 6; r++) {
        for (let c = 1; c <= 6; c++) {
          const ok = r + c >= ms;
          const six = r === 6 || c === 6;
          const node = el("rect", {
            x: ox + (c - 1) * cs,
            y: oy + (r - 1) * cs,
            width: cs - 6,
            height: cs - 6,
            rx: 7,
            fill: ok ? (six ? T.yellow : T.teal) : T.dim,
          }, stage);
          const lb = txt(`${r + c}`, ox + (c - 1) * cs + (cs - 6) / 2, oy + (r - 1) * cs + (cs - 6) / 2, {
            fill: ok ? T.bg : T.muted,
            "font-size": 15,
            "font-weight": 700,
          }, stage);
          tiles.push({ node, lb, ok, six, idx: (r - 1) * 6 + (c - 1) });
        }
      }
      const legend = txt(`Sum ≥ ${ms}  →  Gold has a 6`, 748, 210, { fill: T.yellow, "font-size": 20, "font-weight": 700 }, stage);
      return {
        update(u) {
          tiles.forEach(({ node, lb, ok, six, idx }) => {
            const appear = easeOut(seg(u, 0.02 + idx * 0.008, 0.14 + idx * 0.008));
            const shrink = easeInOut(seg(u, 0.42, 0.64));
            const op = ok ? (six ? 1 : lerp(0.95, 0.78, shrink)) : lerp(0.85, 0.14, shrink);
            node.style.opacity = `${appear * op}`;
            lb.style.opacity = `${appear * op}`;
          });
          fade(legend, seg(u, 0.62, 0.78), 8);
        },
      };
    }

    if (t === "circle") {
      const cx = 480, cy = 220, r = 128;
      const circ = el("circle", { cx, cy, r, fill: T.blue, "fill-opacity": 0, stroke: T.blue, "stroke-width": 4.2 }, stage);
      const rad = el("line", { x1: cx, y1: cy, x2: cx + r, y2: cy, stroke: T.yellow, "stroke-width": 3.6, "stroke-linecap": "round" }, stage);
      const dC = el("circle", { cx, cy, r: 7.5, fill: T.yellow }, stage);
      const dP = el("circle", { cx: cx + r, cy, r: 6.5, fill: T.teal }, stage);
      const lC = txt(`(${vis.h}, ${vis.k})`, cx, cy + 28, { fill: T.yellow, "font-size": 21, "font-weight": 700 }, stage);
      const lR = txt(`r = ${vis.r || "?"}`, cx + r * 0.5, cy - 18, { fill: T.yellow, "font-size": 22, "font-weight": 700 }, stage);
      return {
        update(u) {
          pop(dC, cx, cy, seg(u, 0.04, 0.14));
          fade(lC, seg(u, 0.10, 0.22));
          drawStroke(circ, seg(u, 0.18, 0.60));
          circ.setAttribute("fill-opacity", `${T.fillAlpha * easeOut(seg(u, 0.50, 0.72))}`);
          const a = easeInOut(seg(u, 0.18, 0.60)) * Math.PI * 2;
          rad.setAttribute("x2", cx + Math.cos(a) * r);
          rad.setAttribute("y2", cy - Math.sin(a) * r);
          dP.setAttribute("cx", cx + Math.cos(a) * r);
          dP.setAttribute("cy", cy - Math.sin(a) * r);
          rad.style.opacity = `${easeOut(seg(u, 0.14, 0.22))}`;
          dP.style.opacity = rad.style.opacity;
          fade(lR, seg(u, 0.62, 0.78), 8);
        },
      };
    }

    if (t === "line_dist") {
      const lx1 = 190, ly1 = 330, lx2 = 770, ly2 = 120;
      const line = el("line", { x1: lx1, y1: ly1, x2: lx2, y2: ly2, stroke: T.blue, "stroke-width": 4.4, "stroke-linecap": "round" }, stage);
      const px = 440, py = 100, hx = 483, hy = 224;
      const perp = el("line", { x1: px, y1: py, x2: hx, y2: hy, stroke: T.yellow, "stroke-width": 3.4, "stroke-dasharray": "8 6" }, stage);
      const ra = el("rect", { x: hx - 14, y: hy - 14, width: 14, height: 14, fill: "none", stroke: T.yellow, "stroke-width": 2, transform: `rotate(-20 ${hx} ${hy})` }, stage);
      const dP = el("circle", { cx: px, cy: py, r: 8, fill: T.coral }, stage);
      const dH = el("circle", { cx: hx, cy: hy, r: 6, fill: T.teal }, stage);
      const lP = txt(`P (${vis.x1}, ${vis.y1})`, px - 72, py - 6, { fill: T.coral, "font-size": 21, "font-weight": 700 }, stage);
      const lD = txt(`d = ${vis.d}`, hx + 52, (py + hy) / 2, { fill: T.yellow, "font-size": 26, "font-weight": 700 }, stage);
      return {
        update(u) {
          drawStroke(line, seg(u, 0.04, 0.28));
          pop(dP, px, py, seg(u, 0.22, 0.34));
          fade(lP, seg(u, 0.26, 0.38));
          drawStroke(perp, seg(u, 0.38, 0.62));
          pop(dH, hx, hy, seg(u, 0.56, 0.66));
          fade(ra, seg(u, 0.60, 0.72));
          fade(lD, seg(u, 0.68, 0.84), 8);
        },
      };
    }

    if (t === "venn_overlap") {
      const c1 = el("circle", { cx: 360, cy: 220, r: 120, fill: T.blue, "fill-opacity": T.fillAlpha * 1.4, stroke: T.blue, "stroke-width": 3.4 }, stage);
      const c2 = el("circle", { cx: 600, cy: 220, r: 120, fill: T.purple, "fill-opacity": T.fillAlpha * 1.4, stroke: T.purple, "stroke-width": 3.4 }, stage);
      const l1 = txt(`P: ${vis.p}`, 335, 220, { fill: T.ink, "font-size": 24, "font-weight": 700 }, stage);
      const l2 = txt(`CS: ${vis.c}`, 625, 220, { fill: T.ink, "font-size": 24, "font-weight": 700 }, stage);
      const lMid = txt("Both", 480, 220, { fill: T.yellow, "font-size": 26, "font-weight": 700 }, stage);
      const lMeta = txt(`Total ${vis.total}  ·  Neither ${vis.neither}`, 480, 370, { fill: T.muted, "font-size": 20 }, stage);
      return {
        update(u) {
          const slide = easeInOut(seg(u, 0.14, 0.58));
          c1.setAttribute("cx", lerp(290, 412, slide));
          c2.setAttribute("cx", lerp(670, 548, slide));
          fade(c1, seg(u, 0.04, 0.18));
          fade(c2, seg(u, 0.08, 0.22));
          fade(l1, seg(u, 0.20, 0.36));
          fade(l2, seg(u, 0.20, 0.36));
          fade(lMid, seg(u, 0.56, 0.74), 6);
          fade(lMeta, seg(u, 0.30, 0.46));
        },
      };
    }

    if (t === "vieta_roots") {
      const cy = 278;
      addAxes(stage, T, 480, cy, 130, 830, 62, 355);
      const curve = el("path", { d: "M 240 82 Q 480 420 720 82", fill: "none", stroke: T.blue, "stroke-width": 4.2, "stroke-linecap": "round" }, stage);
      const d1 = el("circle", { cx: 344, cy, r: 8, fill: T.yellow }, stage);
      const d2 = el("circle", { cx: 616, cy, r: 8, fill: T.yellow }, stage);
      const l1 = txt("α", 344, cy + 30, { fill: T.yellow, "font-size": 26, "font-style": "italic" }, stage);
      const l2 = txt("β", 616, cy + 30, { fill: T.yellow, "font-size": 26, "font-style": "italic" }, stage);
      const info = txt(`α + β = ${vis.s}   ·   αβ = ${vis.p}`, 480, 96, { fill: T.coral, "font-size": 25, "font-weight": 700 }, stage);
      return {
        update(u) {
          drawStroke(curve, seg(u, 0.04, 0.34));
          pop(d1, 344, cy, seg(u, 0.30, 0.44));
          pop(d2, 616, cy, seg(u, 0.34, 0.48));
          fade(l1, seg(u, 0.40, 0.54));
          fade(l2, seg(u, 0.42, 0.56));
          fade(info, seg(u, 0.56, 0.76), 8);
        },
      };
    }

    if (t === "lattice") {
      const cols = vis.cols || 4, rows = vis.rows || 2;
      const gw = Math.min(540, cols * 118), gh = Math.min(240, rows * 92);
      const ox = (VW - gw) / 2, oy = 328;
      const dx = gw / cols, dy = gh / rows;
      const gLines = [];
      for (let i = 0; i <= cols; i++) gLines.push(el("line", { x1: ox + i * dx, y1: oy, x2: ox + i * dx, y2: oy - gh, stroke: T.blue, "stroke-opacity": 0.42, "stroke-width": 2.6 }, stage));
      for (let j = 0; j <= rows; j++) gLines.push(el("line", { x1: ox, y1: oy - j * dy, x2: ox + gw, y2: oy - j * dy, stroke: T.blue, "stroke-opacity": 0.42, "stroke-width": 2.6 }, stage));
      // One highlighted sample shortest path
      let pd = `M ${ox} ${oy}`;
      for (let i = 0; i < cols; i++) pd += ` L ${ox + (i + 1) * dx} ${oy}`;
      for (let j = 0; j < rows; j++) pd += ` L ${ox + gw} ${oy - (j + 1) * dy}`;
      const pathA = el("path", { d: pd, fill: "none", stroke: T.yellow, "stroke-width": 5, "stroke-linecap": "round", "stroke-linejoin": "round" }, stage);
      const dS = el("circle", { cx: ox, cy: oy, r: 9, fill: T.teal }, stage);
      const dG = el("circle", { cx: ox + gw, cy: oy - gh, r: 9.5, fill: T.yellow }, stage);
      txt("Start (0,0)", ox, oy + 32, { fill: T.teal, "font-size": 19, "font-weight": 700 }, stage);
      txt(`Goal (${cols},${rows})`, ox + gw, oy - gh - 26, { fill: T.yellow, "font-size": 19, "font-weight": 700 }, stage);
      return {
        update(u) {
          gLines.forEach((ln, i) => drawStroke(ln, seg(u, 0.02 + i * 0.03, 0.24 + i * 0.03)));
          pop(dS, ox, oy, seg(u, 0.20, 0.30));
          pop(dG, ox + gw, oy - gh, seg(u, 0.26, 0.36));
          drawStroke(pathA, seg(u, 0.42, 0.84));
        },
      };
    }

    if (t === "binomial") {
      const rows = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1], [1, 5, 10, 10, 5, 1]];
      const maxRow = Math.min(rows.length - 1, Math.max(4, vis.n || 4));
      const cells = [];
      for (let i = 0; i <= maxRow; i++) {
        const y = 78 + i * 54;
        const row = rows[i];
        const startX = 480 - ((row.length - 1) * 78) / 2;
        row.forEach((val, j) => {
          const active = i === vis.n && j === vis.r;
          const x = startX + j * 78;
          const cg = el("g", {}, stage);
          el("circle", { cx: x, cy: y, r: 22, fill: active ? T.coral : T.dim, stroke: active ? T.yellow : T.blue, "stroke-width": active ? 3 : 1.6 }, cg);
          txt(String(val), x, y, { fill: active ? T.bg : T.ink, "font-size": 18, "font-weight": active ? 700 : 500 }, cg);
          cells.push({ cg, row: i, active, x, y });
        });
      }
      return {
        update(u) {
          cells.forEach(({ cg, row, active, x, y }) => {
            pop(cg, x, y, seg(u, 0.04 + row * 0.11, 0.22 + row * 0.11));
            if (active && u > 0.65) {
              const pulse = 1 + 0.08 * Math.sin((u - 0.65) * 18);
              cg.setAttribute("transform", `translate(${x} ${y}) scale(${pulse}) translate(${-x} ${-y})`);
            }
          });
        },
      };
    }

    // Generic elegant geometric frame (for any custom Gemini/Groq puzzle)
    grid.setAttribute("opacity", "1");
    const frame = el("rect", { x: 140, y: 74, width: 680, height: 280, rx: 14, fill: T.panel, stroke: T.panelBorder, "stroke-width": 1.6 }, stage);
    const big = txt(q.chapter || "Mathle Proof", 480, 148, { fill: T.blue, "font-size": 22, "font-weight": 700, "letter-spacing": 2 }, stage);
    const title = txt(q.title || "Solution", 480, 214, { fill: T.ink, "font-size": 36, "font-weight": 700 }, stage);
    const deco = el("line", { x1: 310, y1: 262, x2: 650, y2: 262, stroke: T.yellow, "stroke-width": 3, "stroke-linecap": "round" }, stage);
    return {
      update(u) {
        fade(frame, seg(u, 0, 0.20), 10);
        fade(big, seg(u, 0.08, 0.26), 8);
        fade(title, seg(u, 0.16, 0.34), 10);
        drawStroke(deco, seg(u, 0.26, 0.56));
      },
    };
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
  let prefs = { videoBg: "black", voiceEnabled: true, voiceURI: "", voiceRate: 1.0 };
  let fpsCount = 0;
  let fpsTimer = 0;
  let measuredFps = 0;
  let onPrefsChange = null;

  const dom = {};
  function bindDom() {
    if (dom.bound) return;
    dom.modal = document.getElementById("videoModal");
    dom.stage = document.getElementById("playerStage");
    dom.svg = document.getElementById("playerSvg");
    dom.eqBox = document.getElementById("playerEquation");
    dom.caption = document.getElementById("playerCaption");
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

    dom.playBtn.addEventListener("click", togglePlay);
    dom.prevBtn.addEventListener("click", () => jumpStep(-1));
    dom.nextBtn.addEventListener("click", () => jumpStep(1));
    dom.scrub.addEventListener("input", () => {
      stopSpeech();
      curTime = (Number(dom.scrub.value) / 1000) * totalTime;
      renderFrame(true);
    });
    const speeds = [0.75, 1, 1.25, 1.5, 2];
    dom.speedBtn.addEventListener("click", () => {
      const i = (speeds.indexOf(speed) + 1) % speeds.length;
      speed = speeds[i];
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
        renderFrame(true);
      }
      if (onPrefsChange) onPrefsChange(prefs);
    });
    dom.fsBtn.addEventListener("click", () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else if (dom.stage.requestFullscreen) dom.stage.requestFullscreen().catch(() => {});
    });
    dom.bound = true;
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

  // -------------------------------------------------------------------------
  // Audio Engine — Real Neural TTS (edge-tts MP3 via /api/tts) + pre-fetching
  // Automatically falls back to browser speechSynthesis when offline.
  // -------------------------------------------------------------------------
  const audioEl = new Audio();
  audioEl.preload = "auto";
  const mp3Cache = new Map(); // cacheKey -> Promise<objectUrl|null>
  let audioToken = 0;
  let waitingForAudioEnd = false;
  let holdTimer = null;

  function ttsUrl(text, voice, rate) {
    const p = new URLSearchParams({
      text: String(text || "").trim(),
      voice: voice || "en-GB-RyanNeural",
      rate: String(rate || 1.0),
    });
    return "/api/tts?" + p.toString();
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
    (q.steps || []).forEach((s) => {
      if (s && s.say) prefetchStepAudio(s.say, voice, rate);
    });
  }

  function stopSpeech() {
    audioToken += 1;
    waitingForAudioEnd = false;
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
    try {
      audioEl.pause();
      audioEl.currentTime = 0;
    } catch (_) {}
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_) {}
  }

  function fallbackBrowserSpeak(text, token) {
    if (!window.speechSynthesis) { waitingForAudioEnd = false; return; }
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = Number(prefs.voiceRate) || 1.0;
    const voices = window.speechSynthesis.getVoices() || [];
    const preferred =
      voices.find((v) => /natural|neural|google uk english male|samantha|aria|ryan/i.test(v.name)) ||
      voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utt.voice = preferred;
    utt.onend = () => {
      if (token !== audioToken) return;
      waitingForAudioEnd = false;
    };
    utt.onerror = () => {
      if (token !== audioToken) return;
      waitingForAudioEnd = false;
    };
    window.speechSynthesis.speak(utt);
  }

  function speakCurrentStep() {
    if (!prefs.voiceEnabled || !activeQ) return;
    const steps = activeQ.steps || [];
    const s = steps[activeStep];
    if (!s || !s.say) return;

    stopSpeech();
    const myToken = audioToken;
    const voice = prefs.neuralVoice || "en-GB-RyanNeural";
    const rate = Number(prefs.voiceRate) || 1.0;
    waitingForAudioEnd = true;

    prefetchStepAudio(s.say, voice, rate).then((objUrl) => {
      if (myToken !== audioToken || !playing || !prefs.voiceEnabled) return;
      if (!objUrl) {
        fallbackBrowserSpeak(s.say, myToken);
        return;
      }
      audioEl.src = objUrl;
      audioEl.playbackRate = 1.0; // rate already applied by Neural TTS prosody for natural pitch!
      audioEl.onended = () => {
        if (myToken !== audioToken) return;
        holdTimer = setTimeout(() => {
          if (myToken !== audioToken) return;
          waitingForAudioEnd = false;
        }, 480);
      };
      audioEl.onerror = () => {
        if (myToken !== audioToken) return;
        fallbackBrowserSpeak(s.say, myToken);
      };
      audioEl.play().catch(() => {
        if (myToken !== audioToken) return;
        waitingForAudioEnd = false;
      });
    });
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  }

  function renderFrame(forceText = false) {
    if (!activeQ || !scene) return;
    const progress = totalTime > 0 ? clamp(curTime / totalTime) : 1;
    scene.update(progress);

    const steps = (activeQ.steps && activeQ.steps.length) ? activeQ.steps : [{ eq: activeQ.answer_display || "", say: "" }];
    const idx = Math.min(steps.length - 1, Math.floor(progress * steps.length));
    const T = THEMES[prefs.videoBg === "white" ? "white" : "black"];

    if (idx !== activeStep || forceText) {
      const changed = idx !== activeStep;
      activeStep = idx;
      const st = steps[idx];
      renderEquation(dom.eqBox, st.eq || "", T.yellow);
      dom.caption.textContent = st.say || "";
      dom.stepBadge.textContent = `Step ${idx + 1} / ${steps.length}`;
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

    // Live FPS measurement (matches monitor refresh rate: 60 / 120 / 144 / 240 FPS)
    fpsCount += 1;
    fpsTimer += dt;
    if (fpsTimer >= 0.5) {
      measuredFps = Math.round(fpsCount / fpsTimer);
      if (dom.fpsBadge) dom.fpsBadge.textContent = `Vector SVG · ${measuredFps} fps`;
      fpsCount = 0;
      fpsTimer = 0;
    }

    // Never cut narration off mid-sentence: hold gently at end of step until voice finishes!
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
    if (playing) {
      pauseLoop();
    } else {
      if (curTime >= totalTime) {
        curTime = 0;
        activeStep = -1;
      }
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
      const steps = (q.steps && q.steps.length) ? q.steps : [{ eq: answerDisplay || "", say: "" }];
      totalTime = Math.max(8, steps.length * STEP_SEC);
      curTime = 0;
      dom.title.textContent = q.title || "Visual Walkthrough";
      dom.statusTag.textContent = "Instant Vector Animation · KaTeX";
      dom.ansChip.textContent = answerDisplay ? `Answer: ${answerDisplay}` : "Walkthrough";
      dom.fpsBadge.textContent = "Vector SVG · Live FPS";
      applyTheme();
      scene = buildScene(dom.svg, q.visual, q, THEMES[prefs.videoBg === "white" ? "white" : "black"]);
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
