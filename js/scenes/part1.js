(function () {
  const E = window.DailyMath.engine;
  const { C, seg, lerp, clamp, smooth, easeOutBack, hexToRgba, drawBackground, makePlane, drawLine, drawArrow, drawDot, drawPulse, drawCurve, drawPolygon, drawArc, drawRightAngle, drawLabel, drawBadge } = E;
  const S = window.DailyMath.scenes;

  // ---------- Day 1: lim sin(3x) / (2x) via Unit Circle Squeeze ----------
  S["sinc-limit"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);

    // Phase weights
    const toCircle = interactive ? 1 : seg(t, 5.2, 6.2);
    const showRescale = !interactive && t >= 18;
    const rescaleP = showRescale ? seg(t, 18, 19) : 0;
    const resultP = interactive ? 0 : seg(t, 22.5, 23.5);

    // Split screen in middle acts: Left = unit circle, Right = ratio/graph
    const leftOpacity = toCircle * (1 - rescaleP * 0.55);
    const graphFull = 1 - toCircle;

    // --- Graph of sin(3x) / (2x) ---
    if (graphFull > 0.01 || rescaleP > 0.01) {
      const a = Math.max(graphFull, rescaleP);
      const plane = makePlane(w, h, {
        cx: lerp(w * 0.5, w * 0.62, rescaleP * 0.65),
        cy: h * 0.68,
        scaleX: lerp(w / 10, w / 11, rescaleP),
        scaleY: h * 0.25,
        xMin: -4.2,
        xMax: 4.2,
        yMin: -0.9,
        yMax: 2.2,
      });
      ctx.save();
      ctx.globalAlpha = a;
      plane.drawGrid(ctx, 0.85, 1);
      plane.drawAxes(ctx, seg(t, 0, 1.3), { xLabel: "x", yLabel: "y", step: 1 });
      drawCurve(
        ctx,
        plane,
        (x) => (Math.abs(x) < 1e-4 ? 1.5 : Math.sin(3 * x) / (2 * x)),
        -4,
        4,
        C.blue,
        3.2,
        interactive ? 1 : seg(t, 0.8, 3.0),
        { steps: 300 }
      );
      // Hollow hole at (0, 1.5)
      const hx = plane.toX(0);
      const hy = plane.toY(1.5);
      const holeA = seg(t, 2.7, 3.5);
      if (holeA > 0) {
        drawLine(ctx, plane.toX(-0.9), hy, plane.toX(0.9), hy, hexToRgba(C.yellow, 0.45 * holeA), 1.4, 1, { dash: [5, 5] });
        ctx.save();
        ctx.globalAlpha = holeA;
        ctx.fillStyle = C.bg;
        ctx.strokeStyle = C.yellow;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        drawPulse(ctx, hx, hy, C.yellow, (t % 2.4) / 2.4, 28);
        const label = showRescale ? "y = 3/2" : "y = ?";
        drawLabel(ctx, label, hx + 52, hy - 14, C.yellow, 18, holeA, { bold: true });
      }
      // Animated approaching dots in Act 1
      if (!showRescale && t > 2.2) {
        const dx = lerp(2.2, 0.08, seg(t, 2.5, 4.9));
        for (const sgn of [-1, 1]) {
          const x = sgn * dx;
          const y = Math.sin(3 * x) / (2 * x);
          drawDot(ctx, plane.toX(x), plane.toY(y), C.teal, 5, holeA);
        }
      }
      drawBadge(ctx, "f(x) = sin(3x) / (2x)", w * 0.5, 76, C.blue, graphFull * seg(t, 0.5, 1.4), { size: 17 });
      ctx.restore();
    }

    // --- Unit circle Squeeze Theorem ---
    if (leftOpacity > 0.01) {
      ctx.save();
      ctx.globalAlpha = leftOpacity;
      const r = Math.min(w, h) * 0.36;
      const cx = lerp(w * 0.38, w * 0.25, rescaleP);
      const cy = h * 0.72;

      let theta;
      if (interactive) {
        theta = params.theta;
      } else if (t < 11) {
        theta = 0.78;
      } else {
        theta = lerp(0.88, 0.07, seg(t, 11.4, 17.2));
      }

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const tanT = Math.tan(theta);

      // Axes & circle quadrant
      drawLine(ctx, cx - 26, cy, cx + r * 1.25, cy, C.axis, 1.6, 1);
      drawLine(ctx, cx, cy + 26, cx, cy - r * 1.18, C.axis, 1.6, 1);
      drawArc(ctx, cx, cy, r, -Math.PI / 2 - 0.1, 0.12, hexToRgba(C.blue, 0.45), 2, 1);

      const px = cx + r * cosT;
      const py = cy - r * sinT;
      const fx = cx + r * cosT;
      const tx = cx + r;
      const ty = cy - r * tanT;

      // Filled wedge / tangent triangle for squeeze intuition
      const areaA = interactive ? 0.24 : seg(t, 6.2, 7.6) * 0.24;
      drawPolygon(ctx, [[cx, cy], [tx, cy], [tx, ty]], hexToRgba(C.coral, 0.55), C.coral, 1.8, areaA);
      drawArc(ctx, cx, cy, r, -theta, 0, C.yellow, 3.6, interactive ? 1 : seg(t, 6.8, 8.2), hexToRgba(C.blue, 0.18));

      // Radius & extension to tangent
      drawLine(ctx, cx, cy, px, py, C.white, 2.2, 1);
      drawLine(ctx, px, py, tx, ty, hexToRgba(C.coral, 0.7), 1.6, 1, { dash: [4, 4] });

      // sin(θ) vertical bar
      drawLine(ctx, fx, cy, px, py, C.teal, 3.8, interactive ? 1 : seg(t, 6.0, 7.2), { glow: 8 });
      // tan(θ) vertical bar
      drawLine(ctx, tx, cy, tx, ty, C.coral, 3.4, interactive ? 1 : seg(t, 7.4, 8.8), { glow: 8 });
      drawRightAngle(ctx, tx, cy, -1, 0, 0, -1, 10, C.coral, 0.8);
      drawRightAngle(ctx, fx, cy, -1, 0, 0, -1, 9, C.teal, 0.8);

      // Angle arc
      drawArc(ctx, cx, cy, 34, -theta, 0, C.yellow, 2, 1);
      drawLabel(ctx, "θ", cx + 48, cy - Math.min(20, theta * 28), C.yellow, 17, 1, { italic: true });

      drawDot(ctx, px, py, C.white, 5.5, 1);
      drawDot(ctx, tx, ty, C.coral, 4.5, 1);
      drawLabel(ctx, "sin θ", fx - 26, (cy + py) / 2, C.teal, 15, interactive ? 1 : seg(t, 6.3, 7.4), { italic: true });
      drawLabel(ctx, "arc = θ", cx + r * Math.cos(theta / 2) + 28, cy - r * Math.sin(theta / 2) - 10, C.yellow, 14, interactive ? 1 : seg(t, 7.2, 8.2));
      drawLabel(ctx, "tan θ", tx + 28, (cy + ty) / 2, C.coral, 15, interactive ? 1 : seg(t, 7.6, 8.6), { italic: true });

      // Live readout card on right when in circle view
      if (!showRescale) {
        const rx = w * 0.72;
        const ratio = sinT / theta;
        drawBadge(ctx, 
          `θ  = ${theta.toFixed(3)} rad\ncos θ = ${cosT.toFixed(4)}\nsin θ / θ = ${ratio.toFixed(5)}`,
          rx,
          h * 0.36,
          C.teal,
          interactive ? 1 : seg(t, 8.0, 9.2),
          { size: 17, padX: 20, padY: 14 }
        );
        // Squeeze bar meter
        const bx = rx - 130;
        const bw = 260;
        const by = h * 0.62;
        const meterA = interactive ? 1 : seg(t, 11.0, 12.2);
        if (meterA > 0) {
          ctx.save();
          ctx.globalAlpha = meterA;
          drawLine(ctx, bx, by, bx + bw, by, C.dim, 3, 1);
          const toBar = (v) => bx + clamp((v - 0.5) / 0.52, 0, 1) * bw;
          drawLine(ctx, toBar(cosT), by, toBar(1), by, C.blue, 7, 1, { glow: 8 });
          drawDot(ctx, toBar(cosT), by, C.coral, 6, 1);
          drawDot(ctx, toBar(1), by, C.yellow, 6, 1);
          drawDot(ctx, toBar(ratio), by, C.teal, 7.5, 1);
          drawLabel(ctx, "cos θ", toBar(cosT), by + 22, C.coral, 13, 1);
          drawLabel(ctx, "1", toBar(1), by + 22, C.yellow, 14, 1);
          drawLabel(ctx, "sin θ / θ", toBar(ratio), by - 22, C.teal, 14, 1, { bold: true });
          drawLabel(ctx, "cos θ  ≤  sin θ / θ  ≤  1", rx, by + 56, C.white, 17, 1);
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // Final theorem card
    if (showRescale) {
      drawBadge(ctx, 
        "sin(3x) / (2x)  =  (3/2) · sin(3x) / (3x)",
        w * 0.5,
        82,
        C.yellow,
        seg(t, 18.4, 19.6),
        { size: 18 }
      );
      if (resultP > 0) {
        drawBadge(ctx, "lim (x → 0) sin(3x) / (2x)  =  3 / 2", w * 0.5, h - 54, C.green, resultP, { size: 19, bold: true });
      }
    }
  };

  // ---------- Day 2: Complex Numbers — Multiplying by i ----------
  S["complex-rotation"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const scale = Math.min(w, h) * 0.27;
    const plane = makePlane(w, h, { cx: w * 0.43, cy: h * 0.54, scaleX: scale, scaleY: scale, xMin: -2.1, xMax: 2.3, yMin: -1.45, yMax: 1.55 });

    plane.drawGrid(ctx, 0.9, 1);
    plane.drawAxes(ctx, interactive ? 1 : seg(t, 0, 1.1), { xLabel: "Re", yLabel: "Im", step: 1 });

    // Unit circle
    drawArc(ctx, plane.cx, plane.cy, scale, 0, Math.PI * 2, hexToRgba(C.blue, 0.45), 2, interactive ? 1 : seg(t, 0.8, 2.0));

    // Reference cardinal dots
    const pts = [
      { ang: 0, label: "i⁰ = 1", col: C.white, dx: 26, dy: 20 },
      { ang: Math.PI / 2, label: "i¹ = i", col: C.blue, dx: 26, dy: -16 },
      { ang: Math.PI, label: "i² = −1", col: C.coral, dx: -34, dy: 20 },
      { ang: 1.5 * Math.PI, label: "i³ = −i", col: C.teal, dx: 34, dy: 18 },
    ];
    pts.forEach((p, idx) => {
      const a = interactive ? 1 : seg(t, 1.5 + idx * 1.4, 2.3 + idx * 1.4);
      const sx = plane.toX(Math.cos(p.ang));
      const sy = plane.toY(Math.sin(p.ang));
      drawDot(ctx, sx, sy, p.col, 5.5, a);
      drawLabel(ctx, p.label, sx + p.dx, sy + p.dy, p.col, 14, a, { bold: true });
    });

    // Rotating main vector
    let angle = 0;
    if (interactive) {
      angle = params.n * (Math.PI / 2);
    } else if (t < 10.5) {
      angle = Math.min(4, (t - 1.2) / 1.9);
      angle = Math.max(0, Math.floor(angle) + smooth(clamp(angle - Math.floor(angle), 0, 1))) * (Math.PI / 2);
    } else {
      angle = 4 * Math.PI / 2 + seg(t, 10.8, 15.0) * 2 * Math.PI;
    }

    const vx = plane.toX(Math.cos(angle));
    const vy = plane.toY(Math.sin(angle));
    drawArc(ctx, plane.cx, plane.cy, scale * 0.34, 0, -angle, hexToRgba(C.yellow, 0.7), 2.2, 1);
    if (!interactive && t >= 16.5) {
      // Tip-to-tail addition of i^2026 (-1) and i^2027 (-i)
      const p1 = seg(t, 16.5, 18.2);
      const p2 = seg(t, 18.2, 19.8);
      const p3 = seg(t, 20.2, 21.5);
      drawArrow(ctx, plane.cx, plane.cy, plane.toX(-1), plane.toY(0), C.coral, 3.6, p1, { glow: true });
      drawArrow(ctx, plane.toX(-1), plane.toY(0), plane.toX(-1), plane.toY(-1), C.teal, 3.6, p2, { glow: true });
      drawArrow(ctx, plane.cx, plane.cy, plane.toX(-1), plane.toY(-1), C.yellow, 4.2, p3, { glow: true });
      if (p3 > 0.7) {
        drawDot(ctx, plane.toX(-1), plane.toY(-1), C.yellow, 7, 1);
        drawPulse(ctx, plane.toX(-1), plane.toY(-1), C.yellow, (t % 2) / 2, 26);
        drawLabel(ctx, "−1 − i", plane.toX(-1) - 36, plane.toY(-1) + 22, C.yellow, 18, seg(t, 20.8, 21.5), { bold: true });
      }
    } else {
      drawArrow(ctx, plane.cx, plane.cy, vx, vy, C.yellow, 3.8, 1, { glow: true });
      drawDot(ctx, vx, vy, C.yellow, 6.5, 1);
    }

    // Right info card
    const rx = w * 0.78;
    const modNames = ["1", "i", "−1", "−i"];
    if (interactive) {
      const n = Math.round(params.n);
      drawBadge(ctx, `i^${n}\n${n} ≡ ${n % 4} (mod 4)\n=  ${modNames[n % 4]}`, rx, h * 0.45, C.blue, 1, { size: 19, padX: 22, padY: 16 });
    } else {
      drawBadge(ctx, "× i  =  rotate 90° CCW", rx, h * 0.25, C.blue, seg(t, 0.4, 1.5), { size: 16 });
      drawBadge(ctx, "2026 = 4(506) + 2  ⇒  i²⁰²⁶ = −1\n2027 = 4(506) + 3  ⇒  i²⁰²⁷ = −i", rx, h * 0.50, C.teal, seg(t, 16.5, 17.8), { size: 15, padX: 18, padY: 14 });
      drawBadge(ctx, "i²⁰²⁷ + i²⁰²⁶  =  −1 − i", rx, h * 0.74, C.yellow, seg(t, 20.5, 21.6), { size: 18, bold: true });
    }
  };

  // ---------- Day 3: Odd Numbers Build Squares ----------
  S["odd-squares"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const maxN = interactive ? Math.round(params.n) : 7;
    const layerColors = [C.yellow, C.coral, C.teal, C.blue, C.purple, C.green, C.gold, C.pink, C.blue, C.coral, C.teal, C.yellow];
    const gridN = interactive ? maxN : Math.max(1, Math.min(7, Math.floor(lerp(1, 7.99, seg(t, 0.6, 14.5)))));
    const cellMax = Math.min((w * 0.46) / Math.max(gridN, 5), (h * 0.68) / Math.max(gridN, 5));
    const cell = clamp(cellMax, 22, 68);
    const startX = w * 0.14;
    const baseY = h * 0.84;

    for (let k = 1; k <= gridN; k++) {
      const col = layerColors[(k - 1) % layerColors.length];
      let lp = 1;
      if (!interactive) {
        const layerStart = 0.4 + (k - 1) * 1.9;
        lp = seg(t, layerStart, layerStart + 1.0, easeOutBack);
      }
      if (lp <= 0.01) continue;
      const slide = (1 - clamp(lp, 0, 1)) * 26;
      ctx.save();
      ctx.globalAlpha = clamp(lp, 0, 1);
      for (let i = 0; i < k; i++) {
        for (let j = 0; j < k; j++) {
          if (Math.max(i, j) !== k - 1) continue;
          const x = startX + i * cell + slide;
          const y = baseY - (j + 1) * cell - slide;
          ctx.fillStyle = hexToRgba(col, 0.72);
          ctx.strokeStyle = "#070b14";
          ctx.lineWidth = 2.2;
          E.roundRect(ctx, x + 1, y + 1, cell - 2, cell - 2, 5);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Side length brace labels
    const sidePx = gridN * cell;
    drawLine(ctx, startX, baseY + 12, startX + sidePx, baseY + 12, C.white, 1.6, 1);
    drawLabel(ctx, `n = ${gridN}`, startX + sidePx / 2, baseY + 30, C.yellow, 17, 1, { bold: true });
    drawLine(ctx, startX - 14, baseY, startX - 14, baseY - sidePx, C.white, 1.6, 1);
    drawLabel(ctx, `${gridN}`, startX - 30, baseY - sidePx / 2, C.yellow, 17, 1, { bold: true });

    // Right side equation breakdown
    const rx = w * 0.74;
    const sumTerms = [];
    for (let k = 1; k <= Math.min(gridN, 6); k++) sumTerms.push(2 * k - 1);
    const expr = gridN <= 6 ? sumTerms.join(" + ") : `${sumTerms.slice(0, 4).join(" + ")} + … + ${2 * gridN - 1}`;
    drawBadge(ctx, `${expr}\n=  ${gridN}²  =  ${gridN * gridN}`, rx, h * 0.36, C.blue, 1, { size: 19, padX: 22, padY: 16 });

    if (!interactive) {
      drawBadge(ctx, "1 + 3 + 5 + … + (2n − 1)  =  n²", rx, h * 0.56, C.teal, seg(t, 10.5, 11.8), { size: 17 });
      drawBadge(ctx, "2n − 1 = 49  ⇒  n = 25\nSum = 25² = 625", rx, h * 0.74, C.yellow, seg(t, 17.0, 20.6), { size: 19, bold: true, padX: 22, padY: 14 });
    } else {
      drawBadge(ctx, `Odd border added:  2(${gridN}) − 1 = ${2 * gridN - 1}\nTotal tiles:  ${gridN * gridN}`, rx, h * 0.62, C.teal, 1, { size: 17, padX: 20, padY: 14 });
    }
  };

  // ---------- Day 4: Visual Proof of sin(A + B) ----------
  S["sin-add"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const A = ((interactive ? params.angA : 45) * Math.PI) / 180;
    const B = ((interactive ? params.angB : 30) * Math.PI) / 180;

    const unit = Math.min(w * 0.42, h * 0.62);
    const ox = w * 0.22;
    const oy = h * 0.80;

    // Vertices of the classic nested rectangle proof (hypotenuse = 1 along OP)
    const cosB = Math.cos(B);
    const sinB = Math.sin(B);
    const P = [ox + unit * Math.cos(A + B), oy - unit * Math.sin(A + B)];
    const Q = [ox + unit * cosB * Math.cos(A), oy - unit * cosB * Math.sin(A)];
    const R = [Q[0], oy];
    const Spt = [P[0], Q[1]];
    const T = [P[0], oy];
    const U = [Q[0], P[1]];

    const p1 = interactive ? 1 : seg(t, 0, 2.2);
    const p2 = interactive ? 1 : seg(t, 2.2, 4.8);
    const pRect = interactive ? 1 : seg(t, 5.4, 7.6);
    const pSinAB = interactive ? 1 : seg(t, 11.2, 13.5);
    const pCosAB = interactive ? 1 : seg(t, 17.0, 19.2);

    // Bounding rectangle
    drawPolygon(ctx, [[ox, oy], [Q[0], oy], [Q[0], P[1]], [ox, P[1]]], hexToRgba(C.blue, 0.04), hexToRgba(C.muted, 0.45), 1.4, pRect);

    // Shaded bottom right triangle (angle A, hypotenuse cos B)
    drawPolygon(ctx, [[ox, oy], R, Q], hexToRgba(C.teal, 0.2), C.teal, 2.2, p1);
    // Shaded upper right triangle (angle B, hypotenuse 1)
    drawPolygon(ctx, [[ox, oy], Q, P], hexToRgba(C.blue, 0.22), C.blue, 2.2, p2);
    // Top-right corner triangle (angle A at P, hypotenuse sin B)
    drawPolygon(ctx, [Q, U, P], hexToRgba(C.coral, 0.2), C.coral, 2.0, pRect);

    // Right angle markers
    drawRightAngle(ctx, Q[0], Q[1], ox - Q[0], oy - Q[1], P[0] - Q[0], P[1] - Q[1], 11, C.yellow, p2);
    drawRightAngle(ctx, R[0], R[1], -1, 0, 0, -1, 10, C.teal, p1);
    drawRightAngle(ctx, U[0], U[1], -1, 0, 0, 1, 10, C.coral, pRect);

    // Angle arcs at O
    drawArc(ctx, ox, oy, 46, -A, 0, C.teal, 2.2, p1);
    drawLabel(ctx, "A", ox + 58, oy - 16, C.teal, 15, p1, { italic: true, bold: true });
    drawArc(ctx, ox, oy, 64, -(A + B), -A, C.yellow, 2.2, p2);
    drawLabel(ctx, "B", ox + 76 * Math.cos(A + B / 2), oy - 76 * Math.sin(A + B / 2), C.yellow, 15, p2, { italic: true, bold: true });

    // Angle A at P
    drawArc(ctx, P[0], P[1], 32, Math.PI / 2 - A, Math.PI / 2, C.coral, 2, pRect);
    drawLabel(ctx, "A", P[0] + 16, P[1] + 40, C.coral, 13, pRect, { italic: true });

    // Main hypotenuse = 1
    drawLine(ctx, ox, oy, P[0], P[1], C.white, 3.2, p2, { glow: 6 });
    drawLabel(ctx, "1", (ox + P[0]) / 2 - 14, (oy + P[1]) / 2 - 8, C.white, 17, p2, { bold: true });
    drawLabel(ctx, "cos B", (ox + Q[0]) / 2 + 12, (oy + Q[1]) / 2 + 16, C.blue, 14, p2, { italic: true });
    drawLabel(ctx, "sin B", (Q[0] + P[0]) / 2 + 22, (Q[1] + P[1]) / 2 - 10, C.coral, 14, p2, { italic: true });

    // Vertical split pieces highlighted on the RIGHT edge
    drawLine(ctx, Q[0], oy, Q[0], Q[1], C.teal, 5, pSinAB, { glow: 10 });
    drawLabel(ctx, "sin A · cos B", Q[0] + 58, (oy + Q[1]) / 2, C.teal, 15, pSinAB, { bold: true });

    drawLine(ctx, U[0], U[1], Q[0], Q[1], C.coral, 5, pCosAB, { glow: 10 });
    drawLabel(ctx, "cos A · sin B", Q[0] + 58, (U[1] + Q[1]) / 2, C.coral, 15, pCosAB, { bold: true });

    // Total left height = sin(A + B)
    drawLine(ctx, ox, oy, ox, P[1], C.yellow, 4, pRect, { glow: 8 });
    drawLabel(ctx, "sin(A + B)", ox - 46, (oy + P[1]) / 2, C.yellow, 15, pRect, { bold: true });

    // Right-side numeric card
    const degA = Math.round((A * 180) / Math.PI);
    const degB = Math.round((B * 180) / Math.PI);
    const val = Math.sin(A + B);
    drawBadge(ctx, 
      `A = ${degA}°,  B = ${degB}°\nsin(${degA + degB}°) = sin A cos B + cos A sin B\n= ${(Math.sin(A) * Math.cos(B)).toFixed(3)} + ${(Math.cos(A) * Math.sin(B)).toFixed(3)} = ${val.toFixed(3)}`,
      w * 0.76,
      h * 0.36,
      C.yellow,
      interactive ? 1 : seg(t, 12.0, 14.0),
      { size: 15, padX: 18, padY: 14 }
    );
    if (!interactive && t > 21.5) {
      drawBadge(ctx, "sin 75° = (√6 + √2) / 4 ≈ 0.966", w * 0.76, h * 0.64, C.green, seg(t, 21.8, 22.8), { size: 17, bold: true });
    }
    void Spt;
    void T;
  };

  // ---------- Day 5: Parabola Focus, Directrix & Reflection ----------
  S["parabola-focus"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const a = 3; // y^2 = 12x
    const scale = Math.min(w / 18, h / 14);
    const plane = makePlane(w, h, { cx: w * 0.34, cy: h * 0.52, scaleX: scale, scaleY: scale, xMin: -5.5, xMax: 10.5, yMin: -6.5, yMax: 6.5 });
    plane.drawGrid(ctx, 0.7, 2);
    plane.drawAxes(ctx, interactive ? 1 : seg(t, 0, 1.1), { xLabel: "x", yLabel: "y", step: 3 });

    // Directrix x = -3
    const dA = interactive ? 1 : seg(t, 0.8, 2.0);
    drawLine(ctx, plane.toX(-a), plane.toY(-6.5), plane.toX(-a), plane.toY(6.5), C.coral, 2.6, dA, { dash: [7, 5] });
    drawLabel(ctx, "directrix  x = −3", plane.toX(-a), plane.toY(6.2) + 8, C.coral, 13, dA, { bold: true });

    // Parabola y^2 = 12x (x = y^2 / 12)
    const pDraw = interactive ? 1 : seg(t, 0.8, 2.8);
    ctx.save();
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 3.2;
    ctx.shadowColor = C.blue;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    const yMaxDraw = 8.6 * pDraw;
    for (let y = -yMaxDraw; y <= yMaxDraw; y += 0.15) {
      const x = (y * y) / 12;
      const sx = plane.toX(x);
      const sy = plane.toY(y);
      if (y === -yMaxDraw) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();

    // Focus F(3, 0)
    const fx = plane.toX(a);
    const fy = plane.toY(0);
    drawDot(ctx, fx, fy, C.yellow, 6.5, 1);
    drawLabel(ctx, "F(3, 0)", fx, fy + 20, C.yellow, 14, 1, { bold: true });

    // Moving point P
    let pyVal;
    if (interactive) {
      pyVal = params.py;
    } else if (t < 16.5) {
      pyVal = lerp(-6, 6 * Math.sqrt(2), seg(t, 5.2, 14.0));
    } else {
      pyVal = 6 * Math.sqrt(2); // exact point where x = 6, PF = 9!
    }
    const pxVal = (pyVal * pyVal) / 12;
    const Px = plane.toX(pxVal);
    const Py = plane.toY(pyVal);
    const Mx = plane.toX(-a);
    const My = Py;
    const dist = pxVal + a;

    // Equal distance segments PF and PM
    drawLine(ctx, Px, Py, Mx, My, C.coral, 2.8, 1, { glow: 6 });
    drawLine(ctx, Px, Py, fx, fy, C.teal, 2.8, 1, { glow: 6 });
    drawRightAngle(ctx, Mx, My, 1, 0, 0, pyVal >= 0 ? 1 : -1, 10, C.coral, 0.9);
    drawDot(ctx, Mx, My, C.coral, 4.5, 1);
    drawDot(ctx, Px, Py, C.white, 6, 1);

    drawLabel(ctx, `PM = ${dist.toFixed(1)}`, (Px + Mx) / 2, Py - 14, C.coral, 14, 1, { bold: true });
    drawLabel(ctx, `PF = ${dist.toFixed(1)}`, (Px + fx) / 2 + 12, (Py + fy) / 2 - 12, C.teal, 14, 1, { bold: true });

    // Reflected parallel rays in Act 4
    if (!interactive && t >= 16.0) {
      const rayProg = clamp((t - 16.2) / 3.2, 0, 1);
      const rays = [-6, -3.5, 3.5, 6];
      rays.forEach((ry) => {
        const rx = (ry * ry) / 12;
        const startX = plane.toX(10.5);
        const hitX = plane.toX(rx);
        const hitY = plane.toY(ry);
        if (rayProg < 0.5) {
          drawLine(ctx, startX, hitY, lerp(startX, hitX, rayProg * 2), hitY, hexToRgba(C.yellow, 0.65), 2, 1);
        } else {
          drawLine(ctx, startX, hitY, hitX, hitY, hexToRgba(C.yellow, 0.55), 1.8, 1);
          drawLine(ctx, hitX, hitY, lerp(hitX, fx, (rayProg - 0.5) * 2), lerp(hitY, fy, (rayProg - 0.5) * 2), hexToRgba(C.yellow, 0.9), 2.2, 1, { glow: 6 });
        }
      });
      if (rayProg > 0.9) drawPulse(ctx, fx, fy, C.yellow, (t % 1.4) / 1.4, 34);
    }

    drawBadge(ctx, 
      `y² = 12x  (a = 3)\nP = (${pxVal.toFixed(2)}, ${pyVal.toFixed(1)})\nPF = PM = x + 3 = ${dist.toFixed(2)}`,
      w * 0.77,
      h * 0.25,
      C.blue,
      1,
      { size: 15, padX: 18, padY: 12 }
    );
    if (!interactive && t >= 20.8) {
      drawBadge(ctx, "x + 3 = 9  ⇒  x = 6", w * 0.77, h * 0.76, C.green, seg(t, 21.0, 22.0), { size: 18, bold: true });
    }
  };

  // ---------- Day 6: Zooming Into a Derivative ----------
  S["derivative-zoom"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const fn = (x) => x * x;
    const x0 = interactive ? params.x0 : 1.0;
    const stepH = interactive ? params.h : t < 5 ? 1.4 : lerp(1.4, 0.03, seg(t, 5.4, 15.5));
    const zoom = !interactive && t > 11.2 && t < 17 ? lerp(1, 3.2, seg(t, 11.2, 14.5)) : 1;

    const plane = makePlane(w, h, {
      cx: w * 0.36 - (zoom - 1) * x0 * 75,
      cy: h * 0.78 + (zoom - 1) * fn(x0) * 65,
      scaleX: 78 * zoom,
      scaleY: 56 * zoom,
      xMin: -2.6,
      xMax: 3.4,
      yMin: -0.8,
      yMax: 5.5,
    });
    plane.drawGrid(ctx, 0.85, 1);
    plane.drawAxes(ctx, 1, { xLabel: "x", yLabel: "y", step: 1 });

    // Curve y = x^2
    drawCurve(ctx, plane, fn, -2.5, 2.8, C.blue, 3.2, interactive ? 1 : seg(t, 0, 2.0));

    const y0 = fn(x0);
    const x1 = x0 + stepH;
    const y1 = fn(x1);
    const slope = (y1 - y0) / stepH;
    const trueSlope = 2 * x0;

    // Secant line extended
    const lx0 = x0 - 2.2;
    const lx1 = x0 + 2.2;
    drawLine(ctx, plane.toX(lx0), plane.toY(y0 + slope * (lx0 - x0)), plane.toX(lx1), plane.toY(y0 + slope * (lx1 - x0)), C.yellow, 2.8, 1, { glow: 8 });

    // Rise / run right triangle
    drawLine(ctx, plane.toX(x0), plane.toY(y0), plane.toX(x1), plane.toY(y0), C.teal, 2.4, 1);
    drawLine(ctx, plane.toX(x1), plane.toY(y0), plane.toX(x1), plane.toY(y1), C.coral, 2.4, 1);
    if (stepH > 0.28) {
      drawLabel(ctx, "dx = " + stepH.toFixed(2), plane.toX((x0 + x1) / 2), plane.toY(y0) + 18, C.teal, 13, 1);
      drawLabel(ctx, "dy", plane.toX(x1) + 18, plane.toY((y0 + y1) / 2), C.coral, 13, 1);
    }

    drawDot(ctx, plane.toX(x0), plane.toY(y0), C.yellow, 6, 1);
    drawDot(ctx, plane.toX(x1), plane.toY(y1), C.coral, 5.5, 1);

    // Mini geometric square proof for (x + dx)^2 in right column
    const rx = w * 0.76;
    const sqA = interactive ? 1 : seg(t, 16.5, 18.0);
    if (sqA > 0) {
      ctx.save();
      ctx.globalAlpha = sqA;
      const sx = rx - 66;
      const sy = h * 0.42;
      const L = 96;
      const d = 26;
      ctx.fillStyle = hexToRgba(C.blue, 0.4);
      ctx.fillRect(sx, sy, L, L);
      ctx.fillStyle = hexToRgba(C.teal, 0.55);
      ctx.fillRect(sx + L, sy, d, L);
      ctx.fillRect(sx, sy + L, L, d);
      ctx.fillStyle = hexToRgba(C.coral, 0.85);
      ctx.fillRect(sx + L, sy + L, d, d);
      ctx.strokeStyle = C.bg;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx, sy, L, L);
      ctx.strokeRect(sx + L, sy, d, L);
      ctx.strokeRect(sx, sy + L, L, d);
      ctx.strokeRect(sx + L, sy + L, d, d);
      drawLabel(ctx, "x²", sx + L / 2, sy + L / 2, C.white, 20, 1, { italic: true });
      drawLabel(ctx, "x·dx", sx + L + d + 24, sy + L / 2, C.teal, 13, 1);
      drawLabel(ctx, "x·dx", sx + L / 2, sy + L + d + 16, C.teal, 13, 1);
      drawLabel(ctx, "(dx)²", sx + L + d + 26, sy + L + d + 8, C.coral, 12, 1);
      ctx.restore();
    }

    drawBadge(ctx, 
      `f(x) = x²  at x₀ = ${x0.toFixed(1)}\nSecant slope = ${slope.toFixed(3)}\nTrue f′(x₀) = ${trueSlope.toFixed(3)}`,
      rx,
      h * 0.23,
      C.yellow,
      1,
      { size: 15, padX: 18, padY: 12 }
    );
    if (!interactive && t >= 20.8) {
      drawBadge(ctx, "y = x² + 3x  ⇒  y′ = 2x + 3\nAt x = 2:  y′(2) = 7", rx, h * 0.78, C.green, seg(t, 21.0, 22.0), { size: 16, bold: true });
    }
  };

  // ---------- Day 7: Pascal's Triangle Lattice Paths ----------
  S["pascal-paths"] = function (ctx, w, h, t, params, interactive) {
    drawBackground(ctx, w, h);
    const cols = interactive ? Math.round(params.cols) : 4;
    const rows = interactive ? Math.round(params.rows) : 3;

    const gw = Math.min(w * 0.56, cols * 105);
    const gh = Math.min(h * 0.58, rows * 95);
    const dx = gw / cols;
    const dy = gh / rows;
    const ox = w * 0.14;
    const oy = h * 0.78;

    // Binomial DP table
    const dp = Array.from({ length: cols + 1 }, () => Array(rows + 1).fill(1));
    for (let i = 1; i <= cols; i++) {
      for (let j = 1; j <= rows; j++) {
        dp[i][j] = dp[i - 1][j] + dp[i][j - 1];
      }
    }

    // Grid lines
    for (let i = 0; i <= cols; i++) {
      drawLine(ctx, ox + i * dx, oy, ox + i * dx, oy - gh, hexToRgba(C.blue, 0.35), 2, 1);
    }
    for (let j = 0; j <= rows; j++) {
      drawLine(ctx, ox, oy - j * dy, ox + gw, oy - j * dy, hexToRgba(C.blue, 0.35), 2, 1);
    }

    // Animated glowing sample path (R, U, R, R, U, R, U)
    const sampleMoves = [
      [1, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 0], [0, 1],
    ];
    if (!interactive && t < 16) {
      const pLoop = ((t * 0.32) % 1);
      const total = Math.min(cols + rows, Math.floor(pLoop * (cols + rows + 1.5)));
      let cx = 0;
      let cy = 0;
      for (let k = 0; k < total; k++) {
        const mv = sampleMoves[k % sampleMoves.length];
        let nx = cx + mv[0];
        let ny = cy + mv[1];
        if (nx > cols) { nx = cx; ny = cy + 1; }
        if (ny > rows) { ny = cy; nx = cx + 1; }
        if (nx <= cols && ny <= rows) {
          drawLine(ctx, ox + cx * dx, oy - cy * dy, ox + nx * dx, oy - ny * dy, C.yellow, 4, 1, { glow: 10 });
          cx = nx;
          cy = ny;
        }
      }
    }

    // Corner node badges with Pascal wave reveal
    for (let sum = 0; sum <= cols + rows; sum++) {
      const revealA = interactive ? 1 : seg(t, 5.4 + sum * 1.15, 6.4 + sum * 1.15);
      for (let i = 0; i <= cols; i++) {
        const j = sum - i;
        if (j < 0 || j > rows) continue;
        const px = ox + i * dx;
        const py = oy - j * dy;
        const isGoal = i === cols && j === rows;
        const isStart = i === 0 && j === 0;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, isGoal ? 22 : 17, 0, Math.PI * 2);
        ctx.fillStyle = isGoal ? C.yellow : isStart ? C.teal : "#101a30";
        ctx.strokeStyle = isGoal ? C.yellow : revealA > 0.2 ? C.blue : C.dim;
        ctx.lineWidth = isGoal ? 2.6 : 1.8;
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        if (revealA > 0.05 || isStart || isGoal) {
          drawLabel(ctx, 
            String(dp[i][j]),
            px,
            py,
            isGoal || isStart ? "#070b14" : C.white,
            isGoal ? 16 : 14,
            isStart || isGoal ? 1 : revealA,
            { bold: true, halo: false }
          );
        }
      }
    }
    if (!interactive && t > 18) drawPulse(ctx, ox + gw, oy - gh, C.yellow, (t % 1.8) / 1.8, 36);

    drawLabel(ctx, "Start (0,0)", ox, oy + 32, C.teal, 13, 1, { bold: true });
    drawLabel(ctx, `Goal (${cols},${rows})`, ox + gw, oy - gh - 34, C.yellow, 14, 1, { bold: true });

    const totalMoves = cols + rows;
    const ans = dp[cols][rows];
    drawBadge(ctx, 
      `Total moves:  ${cols} R + ${rows} U = ${totalMoves}\nC(${totalMoves}, ${rows})  =  ${ans} paths`,
      w * 0.82,
      h * 0.44,
      C.yellow,
      interactive ? 1 : seg(t, 16.0, 17.5),
      { size: 17, padX: 20, padY: 16 }
    );
    drawBadge(ctx, "Each node = Left + Below", w * 0.82, h * 0.24, C.blue, interactive ? 1 : seg(t, 5.2, 6.4), { size: 14 });
  };
})();
