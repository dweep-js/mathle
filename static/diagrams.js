(function () {
  const AXIS = "#908caa";    /* neutral — gridlines and axes */
  const ACCENT = "#eb6f92";  /* accent — the line that matters */
  const SOLVED = "#56c271";  /* solved state */
  const INTERACTED = "#f6c177"; /* interacted / unknown value */
  const INK = "#e0def4";     /* primary text */

  function wrap(inner, viewW = 420, viewH = 210) {
    return `<svg viewBox="0 0 ${viewW} ${viewH}" class="q-diagram-svg" aria-hidden="true">
      <rect width="${viewW}" height="${viewH}" rx="10" fill="#14121f"/>
      ${inner}
    </svg>`;
  }

  window.renderQuestionDiagram = function (vis) {
    if (!vis || !vis.type) return "";
    const t = vis.type;

    if (t === "limit_sinc") {
      const a = vis.a || 3, b = vis.b || 2;
      const ratio = a / b;
      const cx = 210, cy = 148, sx = 54, sy = 76 / Math.max(1, ratio * 0.65);
      let d = "";
      for (let i = -100; i <= 100; i++) {
        const x = (i / 100) * 3.4;
        const y = Math.abs(x) < 1e-3 ? ratio : Math.sin(a * x) / (b * x);
        const px = (cx + x * sx).toFixed(1);
        const py = (cy - y * sy).toFixed(1);
        d += (i === -100 ? "M" : "L") + px + "," + py;
      }
      const hy = (cy - ratio * sy).toFixed(1);
      return wrap(`
        <line x1="28" y1="${cy}" x2="392" y2="${cy}" stroke="${AXIS}" stroke-width="1.3"/>
        <line x1="${cx}" y1="18" x2="${cx}" y2="192" stroke="${AXIS}" stroke-width="1.3"/>
        <line x1="150" y1="${hy}" x2="270" y2="${hy}" stroke="${INTERACTED}" stroke-dasharray="5 4" stroke-opacity="0.5"/>
        <path d="${d}" fill="none" stroke="${ACCENT}" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="${cx}" cy="${hy}" r="6" fill="#14121f" stroke="${INTERACTED}" stroke-width="2.6"/>
        <text x="${cx + 12}" y="${Number(hy) - 6}" fill="${ACCENT}" font-size="14" font-family="STIX Two Text, Georgia, serif">y = ?</text>
        <text x="386" y="${cy + 16}" fill="${AXIS}" font-size="12" text-anchor="end">x</text>
      `);
    }

    if (t === "derivative") {
      const a = vis.a || 1, b = vis.b || 0, c = vis.c || 0, x0 = vis.x0 || 1;
      const fn = (x) => a * x * x + b * x + c;
      const y0 = fn(x0);
      const slope = 2 * a * x0 + b;
      const cx = 210, cy = 148, sx = 34;
      const ys = [];
      for (let i = -3; i <= 3; i += 0.5) ys.push(fn(x0 + i));
      const yMin = Math.min(...ys), yMax = Math.max(...ys);
      const sy = 115 / Math.max(4, yMax - yMin);
      const mapX = (x) => cx + (x - x0) * sx;
      const mapY = (y) => cy - (y - yMin) * sy;
      let d = "";
      for (let i = -50; i <= 50; i++) {
        const x = x0 + (i / 50) * 3.0;
        d += (i === -50 ? "M" : "L") + mapX(x).toFixed(1) + "," + mapY(fn(x)).toFixed(1);
      }
      const tx1 = mapX(x0 - 1.5), ty1 = mapY(y0 - slope * 1.5);
      const tx2 = mapX(x0 + 1.5), ty2 = mapY(y0 + slope * 1.5);
      return wrap(`
        <path d="${d}" fill="none" stroke="${ACCENT}" stroke-width="2.8"/>
        <line x1="${tx1.toFixed(1)}" y1="${ty1.toFixed(1)}" x2="${tx2.toFixed(1)}" y2="${ty2.toFixed(1)}" stroke="${INTERACTED}" stroke-width="2.2" stroke-dasharray="6 4"/>
        <circle cx="${mapX(x0).toFixed(1)}" cy="${mapY(y0).toFixed(1)}" r="5.5" fill="${SOLVED}"/>
        <text x="${mapX(x0) + 10}" y="${mapY(y0) + 18}" fill="${ACCENT}" font-size="13" font-family="STIX Two Text, Georgia, serif">x = ${x0}, slope = ?</text>
      `);
    }

    if (t === "quadratic") {
      const m = vis.m || 3;
      const cx = 210, cy = 152;
      let d = "";
      for (let i = -40; i <= 40; i++) {
        const dx = (i / 40) * 2.7;
        const px = cx + dx * 48;
        const py = cy - dx * dx * 16;
        d += (i === -40 ? "M" : "L") + px.toFixed(1) + "," + py.toFixed(1);
      }
      return wrap(`
        <line x1="40" y1="${cy}" x2="380" y2="${cy}" stroke="${AXIS}" stroke-width="1.4"/>
        <line x1="${cx}" y1="22" x2="${cx}" y2="188" stroke="${INTERACTED}" stroke-dasharray="5 4" stroke-opacity="0.5"/>
        <path d="${d}" fill="none" stroke="${ACCENT}" stroke-width="2.9"/>
        <circle cx="${cx}" cy="${cy}" r="6" fill="${SOLVED}"/>
        <text x="${cx}" y="${cy + 20}" fill="${SOLVED}" font-size="13" text-anchor="middle" font-family="STIX Two Text, Georgia, serif">Vertex (${m}, 0) · k = ?</text>
      `);
    }

    if (t === "complex") {
      const cx = 210, cy = 108, r = 68;
      return wrap(`
        <line x1="90" y1="${cy}" x2="330" y2="${cy}" stroke="${AXIS}" stroke-width="1.3"/>
        <line x1="${cx}" y1="20" x2="${cx}" y2="195" stroke="${AXIS}" stroke-width="1.3"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ACCENT}" stroke-width="2.2" stroke-opacity="0.7"/>
        <circle cx="${cx + r}" cy="${cy}" r="4.5" fill="${INK}"/>
        <circle cx="${cx}" cy="${cy - r}" r="4.5" fill="${ACCENT}"/>
        <circle cx="${cx - r}" cy="${cy}" r="4.5" fill="${SOLVED}"/>
        <circle cx="${cx}" cy="${cy + r}" r="4.5" fill="${INTERACTED}"/>
        <path d="M ${cx + 42} ${cy} A 42 42 0 0 0 ${cx} ${cy - 42}" fill="none" stroke="${INTERACTED}" stroke-width="2"/>
        <text x="${cx + r + 10}" y="${cy + 4}" fill="${INK}" font-size="12">1</text>
        <text x="${cx + 8}" y="${cy - r - 8}" fill="${ACCENT}" font-size="13">i</text>
        <text x="${cx - r - 22}" y="${cy + 4}" fill="${SOLVED}" font-size="12">−1</text>
        <text x="${cx + 8}" y="${cy + r + 14}" fill="${INTERACTED}" font-size="13">−i</text>
        <text x="${cx + 28}" y="${cy - 30}" fill="${INTERACTED}" font-size="11">× i = 90°</text>
      `);
    }

    if (t === "parabola") {
      const a = vis.a || 3;
      const vx = 135, cy = 105, scale = 18;
      let d = "";
      for (let i = -40; i <= 40; i++) {
        const y = (i / 40) * 4.7;
        const x = (y * y) / 4.0;
        d += (i === -40 ? "M" : "L") + (vx + x * scale).toFixed(1) + "," + (cy - y * scale).toFixed(1);
      }
      const dx = vx - a * scale * 0.65;
      const fx = vx + a * scale * 0.65;
      const px = vx + 3.2 * scale, py = cy - Math.sqrt(4 * 3.2) * scale;
      return wrap(`
        <line x1="40" y1="${cy}" x2="380" y2="${cy}" stroke="${AXIS}" stroke-width="1.2"/>
        <line x1="${dx.toFixed(1)}" y1="20" x2="${dx.toFixed(1)}" y2="190" stroke="${SOLVED}" stroke-width="2" stroke-dasharray="6 4"/>
        <path d="${d}" fill="none" stroke="${ACCENT}" stroke-width="2.9"/>
        <line x1="${dx.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${SOLVED}" stroke-width="2.2"/>
        <line x1="${fx.toFixed(1)}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${INTERACTED}" stroke-width="2.2"/>
        <circle cx="${fx.toFixed(1)}" cy="${cy}" r="5.5" fill="${INTERACTED}"/>
        <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="${INK}"/>
        <text x="${dx.toFixed(1)}" y="18" fill="${SOLVED}" font-size="11" text-anchor="middle">x = −${a}</text>
        <text x="${fx.toFixed(1)}" y="${cy + 18}" fill="${INTERACTED}" font-size="12" text-anchor="middle">F(${a},0)</text>
        <text x="${px + 8}" y="${py - 4}" fill="${INK}" font-size="12">P(x, y)</text>
        <text x="${(dx + px) / 2}" y="${py - 7}" fill="${SOLVED}" font-size="11" text-anchor="middle">PM = PF</text>
      `);
    }

    if (t === "line_dist") {
      const bPart = vis.b >= 0 ? `+ ${vis.b}y` : `− ${Math.abs(vis.b)}y`;
      const cPart = vis.c === 0 ? "" : (vis.c > 0 ? ` + ${vis.c}` : ` − ${Math.abs(vis.c)}`);
      return wrap(`
        <line x1="55" y1="168" x2="345" y2="62" stroke="${ACCENT}" stroke-width="3"/>
        <line x1="210" y1="45" x2="232" y2="103" stroke="${INTERACTED}" stroke-width="2.6" stroke-dasharray="5 4"/>
        <rect x="220" y="90" width="10" height="10" fill="none" stroke="${INTERACTED}" stroke-width="1.4" transform="rotate(-20 225 95)"/>
        <circle cx="210" cy="45" r="6" fill="${SOLVED}"/>
        <circle cx="232" cy="103" r="4.5" fill="${INTERACTED}"/>
        <text x="222" y="42" fill="${SOLVED}" font-size="13">P(${vis.x1}, ${vis.y1})</text>
        <text x="234" y="79" fill="${INTERACTED}" font-size="14" font-weight="600" text-anchor="start">d = ?</text>
        <text x="285" y="102" fill="${ACCENT}" font-size="12">${vis.a}x ${bPart}${cPart} = 0</text>
      `);
    }

    if (t === "infinite_gp") {
      const r = vis.r || 0.5;
      const palette = [ACCENT, INTERACTED, SOLVED, INK, AXIS];
      let x = 135, y = 22, w = 150, h = 150, rects = "";
      for (let i = 0; i < 6; i++) {
        const col = palette[i % palette.length];
        if (i % 2 === 0) {
          const wi = w * r;
          rects += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${wi.toFixed(1)}" height="${h.toFixed(1)}" fill="${col}" fill-opacity="0.72" stroke="#060b14" stroke-width="1.6"/>`;
          x += wi; w -= wi;
        } else {
          const hi = h * r;
          rects += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${hi.toFixed(1)}" fill="${col}" fill-opacity="0.72" stroke="#060b14" stroke-width="1.6"/>`;
          y += hi; h -= hi;
        }
      }
      return wrap(`
        <rect x="135" y="22" width="150" height="150" fill="none" stroke="${AXIS}" stroke-width="1.5"/>
        ${rects}
        <text x="210" y="195" fill="${INTERACTED}" font-size="13" text-anchor="middle" font-family="STIX Two Text, Georgia, serif">a = ${vis.a},  r = ${r.toFixed(2)}  →  S∞ = ?</text>
      `);
    }

    if (t === "odd_squares") {
      const n = Math.min(vis.n || 5, 6);
      const cell = 148 / n;
      const ox = 210 - 74, oy = 172;
      const cols = [INTERACTED, SOLVED, INTERACTED, ACCENT, INK, SOLVED];
      let sqs = "";
      for (let k = 1; k <= n; k++) {
        for (let i = 0; i < k; i++) {
          for (let j = 0; j < k; j++) {
            if (Math.max(i, j) !== k - 1) continue;
            sqs += `<rect x="${(ox + i * cell + 1).toFixed(1)}" y="${(oy - (j + 1) * cell + 1).toFixed(1)}" width="${(cell - 2).toFixed(1)}" height="${(cell - 2).toFixed(1)}" rx="3" fill="${cols[(k - 1) % cols.length]}" fill-opacity="0.78"/>`;
          }
        }
      }
      return wrap(`${sqs}<text x="210" y="196" fill="${INTERACTED}" font-size="13" text-anchor="middle">1 + 3 + 5 + … (${vis.real_n} odd terms)</text>`);
    }

    if (t === "circle") {
      const cx = 210, cy = 104, r = 64;
      return wrap(`
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="rgba(235,111,146,0.12)" stroke="${ACCENT}" stroke-width="2.8"/>
        <line x1="${cx}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="${INTERACTED}" stroke-width="2.4" stroke-dasharray="5 3"/>
        <circle cx="${cx}" cy="${cy}" r="5" fill="${INTERACTED}"/>
        <circle cx="${cx + r}" cy="${cy}" r="4.5" fill="${INTERACTED}"/>
        <text x="${cx}" y="${cy + 20}" fill="${INTERACTED}" font-size="12" text-anchor="middle">(${vis.h}, ${vis.k})</text>
        <text x="${cx + r / 2}" y="${cy - 8}" fill="${INTERACTED}" font-size="13" text-anchor="middle">r = ?</text>
      `);
    }

    if (t === "trig_double") {
      return wrap(`
        <polygon points="105,165 295,165 295,62" fill="rgba(235,111,146,0.14)" stroke="${ACCENT}" stroke-width="2.6"/>
        <rect x="281" y="151" width="14" height="14" fill="none" stroke="${INTERACTED}" stroke-width="1.6"/>
        <path d="M 145 165 A 40 40 0 0 0 139 147" fill="none" stroke="${INTERACTED}" stroke-width="2.2"/>
        <text x="155" y="156" fill="${INTERACTED}" font-size="14">θ</text>
        <text x="308" y="118" fill="${SOLVED}" font-size="13">${vis.a}</text>
        <text x="200" y="185" fill="${INTERACTED}" font-size="13" text-anchor="middle">${vis.b} (?)</text>
        <text x="190" y="103" fill="${INK}" font-size="13" text-anchor="end">${vis.c}</text>
        <text x="210" y="34" fill="${INTERACTED}" font-size="13" text-anchor="middle">sin(2θ) = 2 sin(θ) cos(θ) = ?</text>
      `);
    }

    if (t === "binomial") {
      const rows = [
        [1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1],
      ];
      let cells = "";
      for (let i = 0; i <= Math.min(4, vis.n || 4); i++) {
        const y = 38 + i * 32;
        const row = rows[i];
        const startX = 210 - ((row.length - 1) * 44) / 2;
        row.forEach((val, j) => {
          const active = i === vis.n && j === vis.r;
          const x = startX + j * 44;
          cells += `<circle cx="${x}" cy="${y}" r="14" fill="${active ? SOLVED : "#26233a"}" stroke="${active ? INTERACTED : ACCENT}" stroke-width="${active ? 2.4 : 1.2}"/>`;
          cells += `<text x="${x}" y="${y + 4}" fill="${active ? "#191724" : INK}" font-size="12" font-weight="${active ? 600 : 400}" text-anchor="middle">${val}</text>`;
        });
      }
      return wrap(`${cells}<text x="210" y="196" fill="${INTERACTED}" font-size="12" text-anchor="middle">(${vis.a}x + ${vis.b})^${vis.n}  →  pick C(${vis.n},${vis.r})</text>`);
    }

    if (t === "cond_prob") {
      const ms = vis.min_sum || 9;
      let tiles = "";
      const cs = 25, ox = 135, oy = 24;
      for (let r = 1; r <= 6; r++) {
        for (let c = 1; c <= 6; c++) {
          const ok = r + c >= ms;
          const six = r === 6 || c === 6;
          const fill = ok ? (six ? INTERACTED : SOLVED) : "#26233a";
          tiles += `<rect x="${ox + (c - 1) * cs}" y="${oy + (r - 1) * cs}" width="22" height="22" rx="4" fill="${fill}" fill-opacity="${ok ? 0.85 : 0.45}"/>`;
        }
      }
      return wrap(`${tiles}<text x="210" y="194" fill="${INTERACTED}" font-size="12" text-anchor="middle">Sum ≥ ${ms} (${vis.cond} tiles) · Gold has a 6</text>`);
    }

    if (t === "venn_overlap") {
      return wrap(`
        <circle cx="172" cy="106" r="58" fill="rgba(235,111,146,0.22)" stroke="${ACCENT}" stroke-width="2.4"/>
        <circle cx="248" cy="106" r="58" fill="rgba(246,193,119,0.22)" stroke="${INTERACTED}" stroke-width="2.4"/>
        <text x="142" y="109" fill="${INK}" font-size="13" text-anchor="middle">P: ${vis.p}</text>
        <text x="278" y="109" fill="${INK}" font-size="13" text-anchor="middle">CS: ${vis.c}</text>
        <text x="210" y="110" fill="${INTERACTED}" font-size="16" font-weight="600" text-anchor="middle">?</text>
        <text x="210" y="192" fill="${AXIS}" font-size="12" text-anchor="middle">Total ${vis.total} · Neither ${vis.neither}</text>
      `);
    }

    if (t === "vieta_roots") {
      return wrap(`
        <line x1="50" y1="138" x2="370" y2="138" stroke="${AXIS}" stroke-width="1.3"/>
        <path d="M 90 36 Q 210 218 330 36" fill="none" stroke="${ACCENT}" stroke-width="2.8"/>
        <circle cx="145" cy="138" r="5.5" fill="${INTERACTED}"/>
        <circle cx="275" cy="138" r="5.5" fill="${INTERACTED}"/>
        <text x="145" y="160" fill="${INTERACTED}" font-size="14" text-anchor="middle">α</text>
        <text x="275" y="160" fill="${INTERACTED}" font-size="14" text-anchor="middle">β</text>
        <text x="210" y="42" fill="${SOLVED}" font-size="13" text-anchor="middle">α + β = ${vis.s},  αβ = ${vis.p}  →  α² + β² = ?</text>
      `);
    }

    if (t === "lattice") {
      const cols = vis.cols || 4, rows = vis.rows || 2;
      const gw = Math.min(280, cols * 62), gh = Math.min(130, rows * 44);
      const ox = (420 - gw) / 2, oy = 165;
      const dx = gw / cols, dy = gh / rows;
      let lines = "";
      for (let i = 0; i <= cols; i++) {
        lines += `<line x1="${(ox + i * dx).toFixed(1)}" y1="${oy}" x2="${(ox + i * dx).toFixed(1)}" y2="${(oy - gh).toFixed(1)}" stroke="${ACCENT}" stroke-opacity="0.55" stroke-width="2"/>`;
      }
      for (let j = 0; j <= rows; j++) {
        lines += `<line x1="${ox}" y1="${(oy - j * dy).toFixed(1)}" x2="${(ox + gw).toFixed(1)}" y2="${(oy - j * dy).toFixed(1)}" stroke="${ACCENT}" stroke-opacity="0.55" stroke-width="2"/>`;
      }
      return wrap(`
        ${lines}
        <circle cx="${ox}" cy="${oy}" r="6.5" fill="${SOLVED}"/>
        <circle cx="${ox + gw}" cy="${oy - gh}" r="7" fill="${INTERACTED}"/>
        <text x="${ox}" y="${oy + 20}" fill="${SOLVED}" font-size="12" text-anchor="middle">Start (0,0)</text>
        <text x="${ox + gw}" y="${oy - gh - 12}" fill="${INTERACTED}" font-size="12" text-anchor="middle">Goal (${cols},${rows})</text>
        <text x="210" y="196" fill="${AXIS}" font-size="12" text-anchor="middle">Move only → Right or ↑ Up</text>
      `);
    }

    if (t === "gauss_sum") {
      const n = 6, cw = 26, ch = 18, ox = 132, oy = 166;
      let blocks = "";
      for (let i = 1; i <= n; i++) {
        for (let j = 0; j < i; j++) {
          blocks += `<rect x="${ox + (i - 1) * cw + 1}" y="${oy - (j + 1) * ch + 1}" width="${cw - 2}" height="${ch - 2}" rx="3" fill="${ACCENT}" fill-opacity="0.8"/>`;
        }
      }
      return wrap(`${blocks}<text x="210" y="192" fill="${INTERACTED}" font-size="13" text-anchor="middle">1 + 2 + 3 + … + ${vis.real_n} = ?</text>`);
    }

    if (t === "pythag_area") {
      const a = vis.a || 3, b = vis.b || 4;
      const tot = a + b, s = 148, ox = 136, oy = 24;
      const pa = (a / tot) * s, pb = (b / tot) * s;
      return wrap(`
        <rect x="${ox}" y="${oy}" width="${s}" height="${s}" fill="none" stroke="${AXIS}" stroke-width="1.8"/>
        <polygon points="${ox},${oy + pb} ${ox + pa},${oy + s} ${ox + s},${oy + pa} ${ox + pb},${oy}" fill="rgba(246,193,119,0.22)" stroke="${INTERACTED}" stroke-width="2.4"/>
        <text x="210" y="${oy + s / 2 + 5}" fill="${INTERACTED}" font-size="15" font-weight="600" text-anchor="middle">c² = ?</text>
        <text x="${ox - 10}" y="${oy + pb / 2}" fill="${SOLVED}" font-size="12" text-anchor="end">${b}</text>
        <text x="${ox - 10}" y="${oy + pb + pa / 2}" fill="${INTERACTED}" font-size="12" text-anchor="end">${a}</text>
        <text x="210" y="194" fill="${AXIS}" font-size="12" text-anchor="middle">Outer square (${a}+${b}) × (${a}+${b})</text>
      `);
    }

    if (t === "inscribed_angle") {
      const cx = 210, cy = 104, r = 70;
      const rad = ((vis.central || 108) * Math.PI) / 180;
      const aAng = -Math.PI / 2 - rad / 2, bAng = -Math.PI / 2 + rad / 2;
      const pAng = Math.PI * 0.62;
      const ax = cx + r * Math.cos(aAng), ay = cy - r * Math.sin(aAng);
      const bx = cx + r * Math.cos(bAng), by = cy - r * Math.sin(bAng);
      const px = cx + r * Math.cos(pAng), py = cy - r * Math.sin(pAng);
      return wrap(`
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${ACCENT}" stroke-width="2.4"/>
        <line x1="${cx}" y1="${cy}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${INTERACTED}" stroke-width="2.2"/>
        <line x1="${cx}" y1="${cy}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${INTERACTED}" stroke-width="2.2"/>
        <line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" stroke="${SOLVED}" stroke-width="2.2"/>
        <line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${SOLVED}" stroke-width="2.2"/>
        <circle cx="${cx}" cy="${cy}" r="4.5" fill="${INTERACTED}"/>
        <circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="4.5" fill="${SOLVED}"/>
        <circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="4.5" fill="${SOLVED}"/>
        <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="5" fill="${INTERACTED}"/>
        <text x="${cx}" y="${cy + 20}" fill="${INTERACTED}" font-size="12" text-anchor="middle">${vis.central}°</text>
        <text x="${px - 10}" y="${py - 10}" fill="${INTERACTED}" font-size="12" text-anchor="middle">P (?°)</text>
        <text x="${ax - 12}" y="${ay + 6}" fill="${SOLVED}" font-size="12">A</text>
        <text x="${bx + 10}" y="${by + 6}" fill="${SOLVED}" font-size="12">B</text>
        <text x="210" y="196" fill="${AXIS}" font-size="12" text-anchor="middle">Center O · ∠AOB = ${vis.central}°</text>
      `);
    }

    return "";
  };
})();
