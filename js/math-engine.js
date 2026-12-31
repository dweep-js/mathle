(function () {
  window.DailyMath = window.DailyMath || {};

  const C = {
    bg: "#070b14",
    bgInner: "#0c1426",
    grid: "rgba(88, 196, 221, 0.11)",
    gridStrong: "rgba(88, 196, 221, 0.22)",
    axis: "#a6b8d8",
    white: "#eef2fa",
    muted: "#8ea2c4",
    dim: "#4e6080",
    blue: "#58c4dd",
    blueDark: "#236b8e",
    teal: "#5cd0b3",
    green: "#83c167",
    yellow: "#f7d060",
    gold: "#ffaa33",
    coral: "#fc6255",
    pink: "#f472b6",
    purple: "#a78bfa",
  };

  const MATH_FONT = '"STIX Two Text", "STIX Two Math", "Cambria Math", "Liberation Serif", Georgia, serif';

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Manim's exact default quintic smoothstep
  function smooth(t) {
    const x = clamp(t, 0, 1);
    return x * x * x * (x * (x * 6 - 15) + 10);
  }

  function easeOutCubic(t) {
    const x = clamp(t, 0, 1);
    return 1 - Math.pow(1 - x, 3);
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutBack(t) {
    const x = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function thereAndBack(t) {
    const x = clamp(t, 0, 1);
    return smooth(x < 0.5 ? x * 2 : (1 - x) * 2);
  }

  // Returns smoothed 0..1 progress for window [t0, t1]
  function seg(t, t0, t1, easeFn) {
    if (t1 <= t0) return t >= t1 ? 1 : 0;
    const raw = clamp((t - t0) / (t1 - t0), 0, 1);
    return (easeFn || smooth)(raw);
  }

  function hexToRgba(hex, alpha) {
    if (!hex || hex.startsWith("rgba") || hex.startsWith("rgb")) return hex;
    let h = hex.replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const num = parseInt(h, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
  }

  function drawBackground(ctx, w, h) {
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, Math.min(w, h) * 0.05, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    grad.addColorStop(0, C.bgInner);
    grad.addColorStop(1, C.bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }

  // Coordinate plane with optional equal-aspect scaling
  function makePlane(w, h, opts) {
    const o = Object.assign(
      {
        cx: w * 0.5,
        cy: h * 0.52,
        scaleX: 70,
        scaleY: 70,
        xMin: -5,
        xMax: 5,
        yMin: -3,
        yMax: 3,
      },
      opts || {}
    );
    return {
      cx: o.cx,
      cy: o.cy,
      sx: o.scaleX,
      sy: o.scaleY,
      xMin: o.xMin,
      xMax: o.xMax,
      yMin: o.yMin,
      yMax: o.yMax,
      toX: (x) => o.cx + x * o.scaleX,
      toY: (y) => o.cy - y * o.scaleY,
      toPt: (x, y) => [o.cx + x * o.scaleX, o.cy - y * o.scaleY],
      drawGrid(ctx, alpha = 1, step = 1) {
        if (alpha <= 0.001) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1;
        for (let x = Math.ceil(this.xMin / step) * step; x <= this.xMax; x += step) {
          const px = this.toX(x);
          ctx.strokeStyle = Math.abs(x) < 1e-6 ? "transparent" : C.grid;
          ctx.beginPath();
          ctx.moveTo(px, this.toY(this.yMin));
          ctx.lineTo(px, this.toY(this.yMax));
          ctx.stroke();
        }
        for (let y = Math.ceil(this.yMin / step) * step; y <= this.yMax; y += step) {
          const py = this.toY(y);
          ctx.strokeStyle = Math.abs(y) < 1e-6 ? "transparent" : C.grid;
          ctx.beginPath();
          ctx.moveTo(this.toX(this.xMin), py);
          ctx.lineTo(this.toX(this.xMax), py);
          ctx.stroke();
        }
        ctx.restore();
      },
      drawAxes(ctx, progress = 1, opts = {}) {
        if (progress <= 0.001) return;
        const xLabel = opts.xLabel || "x";
        const yLabel = opts.yLabel || "y";
        const showTicks = opts.ticks !== false;
        const step = opts.step || 1;
        const color = opts.color || C.axis;
        const alpha = opts.alpha !== undefined ? opts.alpha : 1;

        ctx.save();
        ctx.globalAlpha = alpha;

        // X axis grows from origin outward
        const xLeft = lerp(0, this.xMin, progress);
        const xRight = lerp(0, this.xMax, progress);
        drawLine(ctx, this.toX(xLeft), this.toY(0), this.toX(xRight), this.toY(0), color, 1.7, 1);

        // Y axis grows from origin outward
        const yBot = lerp(0, this.yMin, progress);
        const yTop = lerp(0, this.yMax, progress);
        drawLine(ctx, this.toX(0), this.toY(yBot), this.toX(0), this.toY(yTop), color, 1.7, 1);

        if (progress > 0.72) {
          const la = seg(progress, 0.72, 1);
          drawArrowHead(ctx, this.toX(xRight), this.toY(0), 0, color, 8, la);
          drawArrowHead(ctx, this.toX(0), this.toY(yTop), -Math.PI / 2, color, 8, la);
          if (opts.showLabels !== false) {
            drawLabel(ctx, xLabel, this.toX(this.xMax) - 6, this.toY(0) + 18, color, 15, la, { italic: true, align: "right" });
            drawLabel(ctx, yLabel, this.toX(0) + 14, this.toY(this.yMax) + 10, color, 15, la, { italic: true, align: "left" });
          }
          if (showTicks) {
            ctx.font = "11px " + MATH_FONT;
            ctx.fillStyle = hexToRgba(C.muted, la);
            ctx.textAlign = "center";
            ctx.textBaseline = "top";
            for (let x = Math.ceil(this.xMin / step) * step; x <= Math.floor(this.xMax / step) * step; x += step) {
              if (Math.abs(x) < 1e-6) continue;
              const px = this.toX(x);
              drawLine(ctx, px, this.toY(0) - 3.5, px, this.toY(0) + 3.5, hexToRgba(color, la * 0.7), 1.2);
              if (opts.tickNumbers !== false && (this.sx * step >= 34)) {
                ctx.fillText(String(Number(x.toFixed(2))), px, this.toY(0) + 6);
              }
            }
            ctx.textAlign = "right";
            ctx.textBaseline = "middle";
            for (let y = Math.ceil(this.yMin / step) * step; y <= Math.floor(this.yMax / step) * step; y += step) {
              if (Math.abs(y) < 1e-6) continue;
              const py = this.toY(y);
              drawLine(ctx, this.toX(0) - 3.5, py, this.toX(0) + 3.5, py, hexToRgba(color, la * 0.7), 1.2);
              if (opts.tickNumbers !== false && (this.sy * step >= 32)) {
                ctx.fillText(String(Number(y.toFixed(2))), this.toX(0) - 7, py);
              }
            }
          }
        }
        ctx.restore();
      },
    };
  }

  function drawLine(ctx, x1, y1, x2, y2, color = C.white, width = 2, progress = 1, opts = {}) {
    if (progress <= 0.001) return;
    const p = clamp(progress, 0, 1);
    const ex = lerp(x1, x2, p);
    const ey = lerp(y1, y2, p);
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.dash) ctx.setLineDash(opts.dash);
    if (opts.glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = opts.glow === true ? 12 : opts.glow;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.restore();
  }

  function drawArrowHead(ctx, x, y, angle, color, size = 10, alpha = 1) {
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.48);
    ctx.lineTo(-size * 0.78, 0);
    ctx.lineTo(-size, size * 0.48);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawArrow(ctx, x1, y1, x2, y2, color = C.yellow, width = 2.6, progress = 1, opts = {}) {
    if (progress <= 0.001) return;
    const p = clamp(progress, 0, 1);
    const ex = lerp(x1, x2, p);
    const ey = lerp(y1, y2, p);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const head = opts.headSize || 11;
    const shorten = p > 0.05 ? head * 0.65 : 0;
    const lx = ex - Math.cos(angle) * shorten;
    const ly = ey - Math.sin(angle) * shorten;
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(lx, ly);
    ctx.stroke();
    drawArrowHead(ctx, ex, ey, angle, color, head, opts.alpha !== undefined ? opts.alpha : 1);
    ctx.restore();
  }

  function drawDot(ctx, x, y, color = C.yellow, radius = 5.5, alpha = 1, glow = true) {
    if (alpha <= 0.001 || radius <= 0.1) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = radius * 2.6;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.arc(x - radius * 0.28, y - radius * 0.28, radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPulse(ctx, x, y, color = C.yellow, p = 0, maxR = 28) {
    if (p <= 0 || p >= 1) return;
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.85;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4 * (1 - p * 0.5);
    ctx.beginPath();
    ctx.arc(x, y, 4 + easeOutCubic(p) * maxR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawCurve(ctx, plane, fn, x0, x1, color = C.blue, width = 2.8, progress = 1, opts = {}) {
    if (progress <= 0.001) return;
    const steps = opts.steps || 220;
    const endX = lerp(x0, x1, clamp(progress, 0, 1));
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
    if (opts.dash) ctx.setLineDash(opts.dash);
    if (opts.glow !== false) {
      ctx.shadowColor = color;
      ctx.shadowBlur = opts.glowBlur || 10;
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    let started = false;
    let prevY = null;
    for (let i = 0; i <= steps; i++) {
      const x = lerp(x0, endX, i / steps);
      const y = fn(x);
      if (!Number.isFinite(y) || Math.abs(y) > 1e4) {
        started = false;
        prevY = null;
        continue;
      }
      const px = plane.toX(x);
      const py = plane.toY(y);
      if (!started || (prevY !== null && Math.abs(py - prevY) > 260)) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        ctx.lineTo(px, py);
      }
      prevY = py;
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPolygon(ctx, pts, fillColor, strokeColor, strokeWidth = 1.8, alpha = 1) {
    if (!pts.length || alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fillColor) {
      ctx.fillStyle = fillColor;
      ctx.fill();
    }
    if (strokeColor) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawArc(ctx, cx, cy, r, a0, a1, color = C.yellow, width = 2.4, progress = 1, fill = null) {
    if (progress <= 0.001 || r <= 0.5) return;
    const end = lerp(a0, a1, clamp(progress, 0, 1));
    ctx.save();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, a0, end, end < a0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, end, end < a0);
    ctx.stroke();
    ctx.restore();
  }

  function drawRightAngle(ctx, vx, vy, ux, uy, wx, wy, size = 11, color = C.yellow, alpha = 1) {
    if (alpha <= 0.001) return;
    const lu = Math.hypot(ux, uy) || 1;
    const lw = Math.hypot(wx, wy) || 1;
    const p1x = vx + (ux / lu) * size;
    const p1y = vy + (uy / lu) * size;
    const p3x = vx + (wx / lw) * size;
    const p3y = vy + (wy / lw) * size;
    const p2x = p1x + (wx / lw) * size;
    const p2y = p1y + (wy / lw) * size;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(p1x, p1y);
    ctx.lineTo(p2x, p2y);
    ctx.lineTo(p3x, p3y);
    ctx.stroke();
    ctx.restore();
  }

  function drawLabel(ctx, text, x, y, color = C.white, size = 16, alpha = 1, opts = {}) {
    if (alpha <= 0.001 || !text) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const weight = opts.bold ? "700 " : opts.weight ? opts.weight + " " : "";
    const style = opts.italic ? "italic " : "";
    const family = opts.sans ? '"Inter", system-ui, sans-serif' : MATH_FONT;
    ctx.font = style + weight + size + "px " + family;
    ctx.textAlign = opts.align || "center";
    ctx.textBaseline = opts.baseline || "middle";
    if (opts.halo !== false) {
      ctx.strokeStyle = "rgba(5, 8, 16, 0.88)";
      ctx.lineWidth = opts.haloWidth || 4.5;
      ctx.lineJoin = "round";
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function drawBadge(ctx, text, x, y, accent = C.blue, alpha = 1, opts = {}) {
    if (alpha <= 0.001) return;
    const size = opts.size || 15;
    const padX = opts.padX || 12;
    const padY = opts.padY || 7;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = (opts.italic ? "italic " : "") + (opts.bold ? "600 " : "") + size + "px " + (opts.sans ? '"Inter", system-ui, sans-serif' : MATH_FONT);
    const lines = String(text).split("\n");
    const lineH = size * 1.32;
    let maxW = 0;
    for (const ln of lines) maxW = Math.max(maxW, ctx.measureText(ln).width);
    const bw = maxW + padX * 2;
    const bh = lines.length * lineH + padY * 2 - (lineH - size);
    const align = opts.align || "center";
    const bx = align === "left" ? x : align === "right" ? x - bw : x - bw / 2;
    const by = y - bh / 2;

    ctx.fillStyle = "rgba(8, 13, 26, 0.88)";
    ctx.strokeStyle = hexToRgba(accent, 0.55);
    ctx.lineWidth = 1.4;
    roundRect(ctx, bx, by, bw, bh, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = opts.color || C.white;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const startY = by + padY + size * 0.5;
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], bx + bw / 2, startY + i * lineH);
    }
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  window.DailyMath.engine = {
    C,
    MATH_FONT,
    clamp,
    lerp,
    smooth,
    easeOutCubic,
    easeInOutCubic,
    easeOutBack,
    thereAndBack,
    seg,
    hexToRgba,
    drawBackground,
    makePlane,
    drawLine,
    drawArrowHead,
    drawArrow,
    drawDot,
    drawPulse,
    drawCurve,
    drawPolygon,
    drawArc,
    drawRightAngle,
    drawLabel,
    drawBadge,
    roundRect,
  };
  window.DailyMath.scenes = window.DailyMath.scenes || {};
})();
