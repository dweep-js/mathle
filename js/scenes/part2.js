(function () {
  const E = window.DailyMath.engine;
  const { C, seg, lerp, clamp, smooth, hexToRgba, drawBackground, makePlane, drawLine, drawArrow, drawDot, drawPulse, drawCurve, drawPolygon, drawArc, drawRightAngle, drawLabel, drawBadge } = E;
  const S = window.DailyMath.scenes;

  // ---------- Day 8: Circles — Center, Radius & Perpendicular Tangent ----------
  S["circle-center"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const scale = Math.min(w / 24, h / 19);
    const plane = makePlane(w, h, { cx: w * 0.34, cy: h * 0.34, scaleX: scale, scaleY: scale, xMin: -5, xMax: 11, yMin: -11, yMax: 4 });
    plane.drawGrid(ctx, 0.7, 2);
    plane.drawAxes(ctx, interactive ? 1 : seg(t, 0, 1.0), { xLabel: "x", yLabel: "y", step: 3 });

    // Circle center animates from (0,0) -> (3,-4) during Act 3
    const shiftP = interactive ? 1 : seg(t, 10.5, 13.0);
    const hC = lerp(0, 3, shiftP);
    const kC = lerp(0, -4, shiftP);
    const rad = lerp(Math.sqrt(11), 6, interactive ? 1 : seg(t, 15.0, 17.5));

    const cx = plane.toX(hC);
    const cy = plane.toY(kC);
    const rPx = rad * scale;

    drawArc(ctx, cx, cy, rPx, 0, Math.PI * 2, C.blue, 3.2, interactive ? 1 : seg(t, 0.8, 2.5), hexToRgba(C.blue, 0.08));
    drawDot(ctx, cx, cy, C.yellow, 6, 1);
    drawLabel(ctx, `C(${hC.toFixed(1).replace(/\.0$/, "")}, ${kC.toFixed(1).replace(/\.0$/, "")})`, cx + 44, cy + 16, C.yellow, 14, 1, { bold: true });

    // Rotating point on circle + radius + perpendicular tangent
    const deg = interactive ? params.angle : 42 + Math.max(0, t - 20) * 18;
    const ang = (deg * Math.PI) / 180;
    const px = cx + rPx * Math.cos(ang);
    const py = cy - rPx * Math.sin(ang);
    const tx = -Math.sin(ang);
    const ty = -Math.cos(ang);

    drawLine(ctx, cx, cy, px, py, C.teal, 2.8, 1, { glow: 6 });
    drawLabel(ctx, `r = ${rad.toFixed(1).replace(/\.0$/, "")}`, (cx + px) / 2 - 14, (cy + py) / 2 - 12, C.teal, 15, 1, { bold: true });

    const tanA = interactive ? 1 : seg(t, 19.5, 20.8);
    if (tanA > 0) {
      drawLine(ctx, px - tx * 110, py - ty * 110, px + tx * 110, py + ty * 110, C.coral, 2.6, tanA, { glow: 6 });
      drawRightAngle(ctx, px, py, cx - px, cy - py, tx, ty, 11, C.yellow, tanA);
      drawLabel(ctx, "90° tangent", px + tx * 70, py + ty * 70 - 12, C.coral, 13, tanA);
    }
    drawDot(ctx, px, py, C.white, 5.5, 1);

    // Algebra derivation badges on right
    const rx = w * 0.78;
    drawBadge(ctx, "x² + y² − 6x + 8y − 11 = 0", rx, h * 0.24, C.blue, 1, { size: 15 });
    drawBadge(ctx, "(x − 3)² + (y + 4)² = 11 + 9 + 16", rx, h * 0.44, C.teal, interactive ? 1 : seg(t, 10.5, 12.2), { size: 14 });
    drawBadge(ctx, "Center = (3, −4)\nRadius = √36 = 6", rx, h * 0.68, C.yellow, interactive ? 1 : seg(t, 16.5, 18.0), { size: 18, bold: true, padX: 22, padY: 14 });
  };

  // ---------- Day 9: Binomial Theorem — Isometric Exploding (a + b)³ ----------
  S["binomial-cube"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const ratio = interactive ? params.ratio : 0.62;
    const explode = interactive ? params.explode : t < 10.5 ? 0 : seg(t, 11.0, 14.5) * 0.72;
    const a = ratio * 1.45;
    const b = (1 - ratio) * 1.45;

    // Simple isometric projection helper
    const ox = w * 0.36;
    const oy = h * 0.72;
    const sc = Math.min(w, h) * 0.24;
    const iso = (x, y, z) => [
      ox + (x - y) * 0.866 * sc,
      oy + (x + y) * 0.42 * sc - z * sc,
    ];

    function drawBox(x, y, z, dx, dy, dz, color) {
      const top = [iso(x, y, z + dz), iso(x + dx, y, z + dz), iso(x + dx, y + dy, z + dz), iso(x, y + dy, z + dz)];
      const left = [iso(x, y + dy, z), iso(x + dx, y + dy, z), iso(x + dx, y + dy, z + dz), iso(x, y + dy, z + dz)];
      const right = [iso(x + dx, y, z), iso(x + dx, y + dy, z), iso(x + dx, y + dy, z + dz), iso(x + dx, y, z + dz)];
      drawPolygon(ctx, left, hexToRgba(color, 0.68), "#070b14", 1.5, 1);
      drawPolygon(ctx, right, hexToRgba(color, 0.50), "#070b14", 1.5, 1);
      drawPolygon(ctx, top, hexToRgba(color, 0.90), "#070b14", 1.5, 1);
    }

    const gap = explode * 0.38;
    const xs = [[0, a], [a, b]];
    const ys = [[0, a], [a, b]];
    const zs = [[0, a], [a, b]];

    // Painter's order back-to-front
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        for (let k = 0; k < 2; k++) {
          const degB = i + j + k;
          const col = degB === 0 ? C.blue : degB === 1 ? C.teal : degB === 2 ? C.yellow : C.coral;
          drawBox(
            xs[i][0] + i * gap,
            ys[j][0] + j * gap,
            zs[k][0] + k * gap,
            xs[i][1],
            ys[j][1],
            zs[k][1],
            col
          );
        }
      }
    }

    // Legend / breakdown on right
    const rx = w * 0.78;
    const rows = [
      { col: C.blue, text: "1 × a³   (corner)" },
      { col: C.teal, text: "3 × a²b  (slabs)" },
      { col: C.yellow, text: "3 × ab²  (bars)" },
      { col: C.coral, text: "1 × b³   (corner)" },
    ];
    drawBadge(ctx, "(a + b)³ = 8 pieces", rx, h * 0.22, C.white, 1, { size: 17 });
    rows.forEach((r, idx) => {
      const y = h * 0.36 + idx * 34;
      ctx.fillStyle = r.col;
      E.roundRect(ctx, rx - 95, y - 8, 16, 16, 4);
      ctx.fill();
      drawLabel(ctx, r.text, rx - 70, y, r.col, 15, 1, { align: "left", bold: true });
    });

    if (!interactive && t >= 16.5) {
      drawBadge(ctx, "Row 4:  1  4  6  4  1\nC(4,2)(2x)²(3)² = 6 · 4 · 9 = 216", rx, h * 0.74, C.green, seg(t, 16.8, 18.2), { size: 15, bold: true, padX: 16, padY: 12 });
    } else {
      drawBadge(ctx, "Pascal Row 3:  1, 3, 3, 1", rx, h * 0.74, C.teal, 1, { size: 16 });
    }
  };

  // ---------- Day 10: Conditional Probability 6×6 Dice Grid ----------
  S["cond-prob"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const minSum = interactive ? Math.round(params.minSum) : 9;
    const filterP = interactive ? 1 : seg(t, 5.2, 6.8);
    const sixP = interactive ? 1 : seg(t, 11.2, 12.8);

    const cell = Math.min((w * 0.44) / 6, (h * 0.68) / 6);
    const ox = w * 0.14;
    const oy = h * 0.16;

    let condCount = 0;
    let bothCount = 0;

    for (let r = 1; r <= 6; r++) {
      // Axis headers
      drawLabel(ctx, String(r), ox - 20, oy + (r - 0.5) * cell, C.muted, 13, 1);
      drawLabel(ctx, String(r), ox + (r - 0.5) * cell, oy - 16, C.muted, 13, 1);
      for (let c = 1; c <= 6; c++) {
        const sum = r + c;
        const inCond = sum >= minSum;
        const hasSix = r === 6 || c === 6;
        if (inCond) {
          condCount++;
          if (hasSix) bothCount++;
        }

        const x = ox + (c - 1) * cell;
        const y = oy + (r - 1) * cell;
        let fill = "rgba(88, 196, 221, 0.14)";
        let stroke = "rgba(88, 196, 221, 0.25)";
        let txtCol = C.white;
        let alpha = 1;

        if (filterP > 0.01) {
          if (!inCond) {
            alpha = lerp(1, 0.16, filterP);
          } else if (hasSix && sixP > 0.01) {
            fill = hexToRgba(C.yellow, lerp(0.28, 0.85, sixP));
            stroke = C.yellow;
            txtCol = sixP > 0.5 ? "#070b14" : C.white;
          } else {
            fill = hexToRgba(C.teal, 0.36 * filterP + 0.14 * (1 - filterP));
            stroke = C.teal;
          }
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = fill;
        ctx.strokeStyle = stroke;
        ctx.lineWidth = inCond && filterP > 0.5 ? 2 : 1;
        E.roundRect(ctx, x + 2, y + 2, cell - 4, cell - 4, 6);
        ctx.fill();
        ctx.stroke();
        drawLabel(ctx, `${r},${c}`, x + cell / 2, y + cell / 2 - 4, txtCol, 11.5, 1, { bold: inCond && hasSix && sixP > 0.5, halo: false });
        drawLabel(ctx, `(${sum})`, x + cell / 2, y + cell / 2 + 10, inCond && hasSix && sixP > 0.5 ? "rgba(7,11,20,0.75)" : C.muted, 9.5, 1, { halo: false });
        ctx.restore();
      }
    }

    const rx = w * 0.77;
    drawBadge(ctx, `Total outcomes: 36\nSum ≥ ${minSum}:  ${condCount} tiles`, rx, h * 0.32, C.teal, 1, { size: 16, padX: 20, padY: 14 });
    drawBadge(ctx, `Tiles with at least one 6:\n${bothCount} / ${condCount}  =  ${condCount ? (bothCount / condCount).toFixed(3) : "0"}`, rx, h * 0.62, C.yellow, sixP > 0.05 ? sixP : 0.25, { size: 17, bold: true, padX: 20, padY: 14 });
  };

  // ---------- Day 11: Quadratic Roots & Complex Conjugates ----------
  S["quadratic-roots"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const k = interactive ? params.k : t < 5 ? 3 : t < 10.5 ? lerp(3, 9, seg(t, 5.2, 9.6)) : lerp(9, 14, seg(t, 15.0, 19.0));
    const disc = 36 - 4 * k;

    const plane = makePlane(w, h, { cx: w * 0.28, cy: h * 0.62, scaleX: Math.min(w / 14, 72), scaleY: Math.min(h / 18, 28), xMin: -1.5, xMax: 7.5, yMin: -6, yMax: 10 });
    plane.drawGrid(ctx, 0.75, 1);
    plane.drawAxes(ctx, 1, { xLabel: "x", yLabel: "y", step: 2 });

    // Axis of symmetry x = 3
    drawLine(ctx, plane.toX(3), plane.toY(-6), plane.toX(3), plane.toY(10), hexToRgba(C.yellow, 0.35), 1.6, 1, { dash: [5, 5] });
    drawLabel(ctx, "x = 3", plane.toX(3), plane.toY(9.2), C.yellow, 13, 0.9);

    // Parabola y = x^2 - 6x + k
    drawCurve(ctx, plane, (x) => x * x - 6 * x + k, -0.5, 6.5, C.blue, 3.2, 1);
    drawDot(ctx, plane.toX(3), plane.toY(k - 9), C.teal, 5.5, 1);

    // Real roots or ghost complex roots!
    if (disc > 0.05) {
      const s = Math.sqrt(disc) / 2;
      drawDot(ctx, plane.toX(3 - s), plane.toY(0), C.yellow, 7, 1);
      drawDot(ctx, plane.toX(3 + s), plane.toY(0), C.yellow, 7, 1);
    } else if (Math.abs(disc) <= 0.05) {
      drawDot(ctx, plane.toX(3), plane.toY(0), C.green, 8, 1);
      drawPulse(ctx, plane.toX(3), plane.toY(0), C.green, (t % 1.6) / 1.6, 30);
    } else {
      // Ghost flipped parabola illustrating complex conjugate split
      drawCurve(ctx, plane, (x) => -(x - 3) * (x - 3) + (k - 9), 0.2, 5.8, hexToRgba(C.coral, 0.5), 2.2, 1, { dash: [6, 5], glow: false });
      const im = Math.sqrt(-disc) / 2;
      drawLine(ctx, plane.toX(3), plane.toY(k - 9), plane.toX(3 - im), plane.toY(0), hexToRgba(C.coral, 0.5), 1.4, 1, { dash: [3, 3] });
      drawDot(ctx, plane.toX(3 - im), plane.toY(0), C.coral, 6.5, 1);
      drawDot(ctx, plane.toX(3 + im), plane.toY(0), C.coral, 6.5, 1);
      drawLabel(ctx, `3 ± ${im.toFixed(2)}i`, plane.toX(3), plane.toY(-1.8), C.coral, 14, 1, { bold: true });
    }

    const rx = w * 0.78;
    const status = disc > 0.05 ? "Two distinct REAL roots" : Math.abs(disc) <= 0.05 ? "EQUAL real roots (tangent!)" : "Two COMPLEX conjugate roots";
    const col = disc > 0.05 ? C.yellow : Math.abs(disc) <= 0.05 ? C.green : C.coral;
    drawBadge(ctx, `y = x² − 6x + ${k.toFixed(2)}\nΔ = 36 − 4k = ${disc.toFixed(1)}\n${status}`, rx, h * 0.44, col, 1, { size: 16, padX: 20, padY: 16 });
    if (!interactive && t >= 20.5) {
      drawBadge(ctx, "Δ = 0  ⇒  k = 9", rx, h * 0.72, C.green, seg(t, 20.5, 21.6), { size: 19, bold: true });
    }
  };

  // ---------- Day 12: Distance From Point to Line ----------
  S["point-line-dist"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const scale = Math.min(w / 16, h / 11.5);
    const plane = makePlane(w, h, { cx: w * 0.32, cy: h * 0.68, scaleX: scale, scaleY: scale, xMin: -2.5, xMax: 7, yMin: -2.2, yMax: 6.5 });
    plane.drawGrid(ctx, 0.75, 1);
    plane.drawAxes(ctx, 1, { xLabel: "x", yLabel: "y", step: 2 });

    // Line 3x + 4y - 10 = 0 => y = (10 - 3x) / 4
    drawCurve(ctx, plane, (x) => (10 - 3 * x) / 4, -2.5, 6.8, C.blue, 3.2, interactive ? 1 : seg(t, 0, 1.8));
    drawLabel(ctx, "3x + 4y − 10 = 0", plane.toX(4.2), plane.toY(-0.2), C.blue, 14, 1, { bold: true });

    const px = interactive ? params.px : 3;
    const py = interactive ? params.py : 4;
    const raw = 3 * px + 4 * py - 10;
    const d = Math.abs(raw) / 5;
    // Foot of perpendicular
    const fx = px - (3 * raw) / 25;
    const fy = py - (4 * raw) / 25;

    const pS = plane.toPt(px, py);
    const fS = plane.toPt(fx, fy);

    // Normal vector from line origin-intercept (2, 1)
    const nBase = plane.toPt(2, 1);
    const nTip = plane.toPt(2 + 0.9, 1 + 1.2);
    drawArrow(ctx, nBase[0], nBase[1], nTip[0], nTip[1], C.teal, 2.8, interactive ? 1 : seg(t, 4.8, 6.2));
    drawLabel(ctx, "n = (3, 4)", nTip[0] + 34, nTip[1] - 8, C.teal, 13, interactive ? 1 : seg(t, 5.2, 6.5));

    // Perpendicular segment PM
    const dropP = interactive ? 1 : seg(t, 10.5, 12.2);
    drawLine(ctx, pS[0], pS[1], fS[0], fS[1], C.yellow, 3.8, dropP, { glow: 8 });
    if (d > 0.25 && dropP > 0.8) {
      drawRightAngle(ctx, fS[0], fS[1], 4, 3, pS[0] - fS[0], pS[1] - fS[1], 11, C.yellow, dropP);
      drawLabel(ctx, `d = ${d.toFixed(2)}`, (pS[0] + fS[0]) / 2 + 34, (pS[1] + fS[1]) / 2 + 8, C.yellow, 15, dropP, { bold: true });
    }
    drawDot(ctx, fS[0], fS[1], C.teal, 5, dropP);
    drawDot(ctx, pS[0], pS[1], C.coral, 6.5, 1);
    drawLabel(ctx, `P(${px.toFixed(1)}, ${py.toFixed(1)})`, pS[0], pS[1] - 18, C.coral, 14, 1, { bold: true });

    drawBadge(ctx, 
      `d = |3(${px.toFixed(1)}) + 4(${py.toFixed(1)}) − 10| / √(3² + 4²)\n= |${raw.toFixed(1)}| / 5\n= ${d.toFixed(2)} units`,
      w * 0.77,
      h * 0.44,
      C.yellow,
      interactive ? 1 : seg(t, 11.0, 12.6),
      { size: 15, padX: 18, padY: 16 }
    );
  };

  // ---------- Day 13: Sets & Venn Diagrams ----------
  S["venn-overlap"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const total = 60;
    const nP = 35;
    const nC = 30;
    const both = interactive ? Math.round(params.both) : 15;
    const onlyP = nP - both;
    const onlyC = nC - both;
    const neither = total - (onlyP + both + onlyC);

    // Universe box
    const bx = w * 0.08;
    const by = h * 0.17;
    const bw = w * 0.56;
    const bh = h * 0.68;
    ctx.save();
    ctx.fillStyle = "rgba(13, 21, 38, 0.75)";
    ctx.strokeStyle = hexToRgba(C.muted, 0.45);
    ctx.lineWidth = 1.8;
    E.roundRect(ctx, bx, by, bw, bh, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawLabel(ctx, "U = 60 students", bx + 78, by + 22, C.muted, 13, 1);

    const cy = by + bh * 0.53;
    const rad = Math.min(bw * 0.25, bh * 0.36);
    const slideP = interactive ? 1 : seg(t, 9.8, 13.0);
    const sep = lerp(rad * 2.2, rad * 1.12, slideP);
    const lx = bx + bw * 0.5 - sep * 0.5;
    const rx = bx + bw * 0.5 + sep * 0.5;

    // Two overlapping circles
    ctx.save();
    ctx.fillStyle = hexToRgba(C.blue, 0.25);
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(lx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hexToRgba(C.teal, 0.25);
    ctx.strokeStyle = C.teal;
    ctx.beginPath();
    ctx.arc(rx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawLabel(ctx, "Physics (35)", lx - rad * 0.32, cy - rad - 16, C.blue, 14, 1, { bold: true });
    drawLabel(ctx, "CS (30)", rx + rad * 0.32, cy - rad - 16, C.teal, 14, 1, { bold: true });

    const numA = interactive ? 1 : seg(t, 12.6, 14.0);
    drawLabel(ctx, String(onlyP), lx - rad * 0.38, cy, C.white, 26, numA, { bold: true });
    drawLabel(ctx, String(both), (lx + rx) / 2, cy, C.yellow, 28, numA, { bold: true });
    drawLabel(ctx, String(onlyC), rx + rad * 0.38, cy, C.white, 26, numA, { bold: true });
    drawLabel(ctx, `Neither: ${neither}`, bx + bw - 68, by + bh - 22, C.coral, 14, 1, { bold: true });

    // Right math readout
    const tx = w * 0.81;
    drawBadge(ctx, `|P| + |C| = 35 + 30 = 65\n|P ∪ C| = ${onlyP + both + onlyC}`, tx, h * 0.34, C.blue, 1, { size: 16, padX: 18, padY: 14 });
    drawBadge(ctx, `Overlap  |P ∩ C|\n= ${both} students`, tx, h * 0.62, C.yellow, interactive ? 1 : seg(t, 15.8, 17.2), { size: 18, bold: true, padX: 20, padY: 14 });
  };

  // ---------- Day 14: Infinite Geometric Series ----------
  S["infinite-gp"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const r = interactive ? params.r : t < 16 ? 0.5 : 1 / 3;
    const nTerms = interactive ? Math.round(params.terms) : Math.max(1, Math.min(10, Math.floor(lerp(1, 10.5, seg(t, 0.5, 10.0)))));
    const palette = [C.blue, C.teal, C.yellow, C.coral, C.purple, C.green, C.gold, C.pink];

    // Unit square recursion (shows 1/2 + 1/4 + 1/8 + ... clearly)
    const size = Math.min(w * 0.36, h * 0.66);
    const sx = w * 0.08;
    const sy = h * 0.17;
    ctx.save();
    ctx.strokeStyle = hexToRgba(C.white, 0.45);
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, sy, size, size);
    ctx.restore();

    let rx = sx;
    let ry = sy;
    let rw = size;
    let rh = size;
    let partial = 0;
    const aTerm = interactive || t >= 16 ? 12 : 0.5;
    for (let i = 0; i < nTerms; i++) {
      const col = palette[i % palette.length];
      let fx, fy, fw, fh;
      if (i % 2 === 0) {
        fw = rw * r;
        fh = rh;
        fx = rx;
        fy = ry;
        rx += fw;
        rw -= fw;
      } else {
        fw = rw;
        fh = rh * r;
        fx = rx;
        fy = ry;
        ry += fh;
        rh -= fh;
      }
      ctx.fillStyle = hexToRgba(col, 0.72);
      ctx.strokeStyle = "#070b14";
      ctx.lineWidth = 1.6;
      ctx.fillRect(fx, fy, fw, fh);
      ctx.strokeRect(fx, fy, fw, fh);
      if (fw > 38 && fh > 28 && i < 4) {
        const lbl = interactive || t >= 16 ? `${(aTerm * Math.pow(r, i)).toFixed(i === 0 ? 0 : 1)}` : `1/${Math.pow(2, i + 1)}`;
        drawLabel(ctx, lbl, fx + fw / 2, fy + fh / 2, "#070b14", 13, 1, { bold: true, halo: false });
      }
      partial += aTerm * Math.pow(r, i);
    }

    // Horizontal convergence bar on right
    const bx = w * 0.52;
    const bw = w * 0.40;
    const by = h * 0.62;
    const sInf = interactive || t >= 16 ? aTerm / (1 - r) : 1;
    const sumShow = interactive || t >= 16 ? partial : 1 - Math.pow(0.5, nTerms);

    drawLabel(ctx, `Partial Sum (${nTerms} terms)`, bx + bw / 2, by - 46, C.muted, 14, 1);
    ctx.save();
    ctx.fillStyle = "#162138";
    E.roundRect(ctx, bx, by - 14, bw, 28, 8);
    ctx.fill();
    const fillW = clamp(sumShow / sInf, 0, 1) * bw;
    ctx.fillStyle = "rgba(88, 196, 221, 0.88)";
    E.roundRect(ctx, bx, by - 14, fillW, 28, 8);
    ctx.fill();
    ctx.restore();
    drawLine(ctx, bx + bw, by - 26, bx + bw, by + 26, C.yellow, 2.4, 1);
    drawLabel(ctx, `S∞ = ${sInf.toFixed(2)}`, bx + bw, by - 36, C.yellow, 14, 1, { bold: true });
    drawLabel(ctx, `Sₙ = ${sumShow.toFixed(2)}`, bx + clamp(fillW, 24, bw - 24), by + 34, C.blue, 14, 1, { bold: true });

    drawBadge(ctx, 
      interactive || t >= 16
        ? `a = 12,  r = ${r.toFixed(2)}\nS∞ = a / (1 − r) = ${sInf.toFixed(2)}`
        : "S∞ = a / (1 − r)\n1/2 + 1/4 + 1/8 + … = 1",
      bx + bw / 2,
      h * 0.31,
      C.yellow,
      1,
      { size: 17, padX: 20, padY: 14 }
    );
    if (!interactive && t >= 21) {
      drawBadge(ctx, "12 / (1 − 1/3)  =  18", bx + bw / 2, h * 0.81, C.green, seg(t, 21.0, 22.0), { size: 19, bold: true });
    }
  };
})();
