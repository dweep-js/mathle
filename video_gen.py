import asyncio
import json
import os
import shutil
import subprocess
import sys
import textwrap
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
CACHE_VIDEOS = BASE_DIR / "cache" / "videos"
WORK_DIR = BASE_DIR / "cache" / "work"
VENV_PY = BASE_DIR / ".venv" / "bin" / "python"
VENV_MANIM = BASE_DIR / ".venv" / "bin" / "manim"


def _ffprobe_duration(audio_path):
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(audio_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return max(0.8, float(out))


async def _synth_edge_tts_async(text, out_mp3, voice):
    import edge_tts
    comm = edge_tts.Communicate(text=text, voice=voice, rate="+0%", pitch="+0Hz")
    await comm.save(str(out_mp3))


def synthesize_step_audios(steps, job_dir, voice="en-US-AndrewMultilingualNeural"):
    durations = []
    audio_files = []
    tts_ok = True
    fallback_voices = [voice, "en-IN-PrabhatNeural", "en-US-AriaNeural"]
    seen = set()
    voice_list = [v for v in fallback_voices if not (v in seen or seen.add(v))]

    for i, step in enumerate(steps):
        mp3 = job_dir / f"step_{i}.mp3"
        say_text = str(step.get("say", "")).strip() or str(step.get("eq", ""))
        synthesized = False
        last_err = None
        for v in voice_list:
            for attempt in range(2):
                try:
                    asyncio.run(_synth_edge_tts_async(say_text, mp3, v))
                    dur = _ffprobe_duration(mp3)
                    synthesized = True
                    break
                except Exception as e:
                    last_err = e
            if synthesized:
                break
        if not synthesized:
            print(f"[TTS] edge-tts failed on step {i} ({last_err}); falling back to silence.", file=sys.stderr)
            tts_ok = False
            dur = max(3.0, min(7.0, len(say_text) * 0.065))
            subprocess.run(
                ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", f"{dur:.3f}", "-q:a", "9", str(mp3)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=True,
            )
        audio_files.append(mp3)
        durations.append(dur)
    return audio_files, durations, tts_ok


def build_manim_script(q, durations, pad=0.45):
    """Generates a real 3Blue1Brown-styled Manim Community Python Scene with exact TTS sync."""
    # Add breathing room after each step
    durs = [round(d + pad, 3) for d in durations]
    meta_json = json.dumps({
        "title": q.get("title", "Mathle"),
        "chapter": q.get("chapter", "Class 11 ISC"),
        "question": q.get("question", ""),
        "answer": q.get("answer_display", ""),
        "steps": q.get("steps", []),
        "visual": q.get("visual", {"type": "steps"}),
        "durations": durs,
    }, ensure_ascii=False)

    template = textwrap.dedent('''
        import json
        import math
        from manim import *

        DATA = json.loads(__META_JSON__)

        BG = "#070b14"
        BLUE_M = "#58C4DD"
        YELLOW_M = "#F7D060"
        TEAL_M = "#5CD0B3"
        GREEN_M = "#83C167"
        CORAL_M = "#FC6255"
        WHITE_M = "#EEF2FA"
        MUTED_M = "#8EA2C4"
        FONT_NAME = "DejaVu Serif"

        def mtext(s, size=30, color=WHITE_M, weight=NORMAL):
            return Text(str(s), font=FONT_NAME, font_size=size, color=color, weight=weight)

        class SolveScene(Scene):
            def construct(self):
                self.camera.background_color = BG
                durs = DATA["durations"]
                steps = DATA["steps"]
                vis = DATA["visual"]
                vtype = vis.get("type", "steps")

                # Subtle header
                chap = Text(DATA["chapter"].upper(), font_size=16, color=BLUE_M, weight=BOLD)
                title = mtext(DATA["title"], size=30, color=WHITE_M)
                header = VGroup(chap, title).arrange(DOWN, buff=0.1, aligned_edge=LEFT).to_corner(UL, buff=0.45)
                rule = Line(LEFT * 6.5, RIGHT * 6.5, stroke_width=1.2, color="#1E2942").next_to(header, DOWN, buff=0.16).set_x(0)
                self.add(header, rule)

                # Equation stack on right (or centered if no diagram)
                has_diagram = vtype in ("limit_sinc", "derivative", "quadratic", "complex", "parabola", "line_dist", "infinite_gp", "odd_squares", "circle", "lattice", "trig_double", "binomial", "cond_prob", "venn_overlap", "vieta_roots")
                eq_anchor_x = 3.25 if has_diagram else 0.0
                eq_max_w = 5.4 if has_diagram else 11.2

                # Question badge at top-right or top-center
                q_box_text = mtext(DATA["question"], size=22 if has_diagram else 26, color=YELLOW_M)
                if q_box_text.width > 12.2:
                    q_box_text.scale_to_fit_width(12.2)
                q_box_text.next_to(rule, DOWN, buff=0.22)
                self.play(FadeIn(q_box_text, shift=DOWN * 0.12), run_time=0.5)

                # Build chapter-specific Manim diagram on the left half
                diagram_group = VGroup()
                if has_diagram:
                    diagram_group = self._build_diagram(vis)
                    if diagram_group is not None and len(diagram_group) > 0:
                        self.play(Create(diagram_group[0]), run_time=0.7)
                        if len(diagram_group) > 1:
                            self.play(FadeIn(diagram_group[1:]), run_time=0.6)

                # Step-by-step animated derivation synced strictly to TTS audio length!
                prev_eqs = VGroup()
                y_start = 1.15
                y_step = 0.92
                for i, step in enumerate(steps):
                    t_total = durs[i] if i < len(durs) else 3.5
                    is_last = (i == len(steps) - 1)
                    col = GREEN_M if is_last else (YELLOW_M if i == len(steps) - 2 else WHITE_M)
                    txt = mtext(step.get("eq", ""), size=28 if is_last else 25, color=col, weight=BOLD if is_last else NORMAL)
                    if txt.width > eq_max_w:
                        txt.scale_to_fit_width(eq_max_w)
                    txt.move_to(RIGHT * eq_anchor_x + UP * (y_start - i * y_step))

                    anim_t = min(0.85, t_total * 0.32)
                    anims = [Write(txt)]
                    if is_last:
                        box = SurroundingRectangle(txt, color=GREEN_M, buff=0.16, corner_radius=0.1, stroke_width=2.4)
                        self.play(Write(txt), run_time=anim_t)
                        self.play(Create(box), Indicate(txt, color=YELLOW_M, scale_factor=1.06), run_time=0.65)
                        used = anim_t + 0.65
                    else:
                        self.play(*anims, run_time=anim_t)
                        used = anim_t

                    # Mid-step diagram highlight
                    used += self._animate_diagram_step(vtype, vis, i, diagram_group)

                    # Adjust exact first-step offset for the intro header animation
                    if i == 0:
                        used += 0.5 + (1.3 if has_diagram else 0.0)

                    remain = t_total - used
                    if remain > 0.05:
                        self.wait(remain)
                    prev_eqs.add(txt)

            def _build_diagram(self, vis):
                t = vis["type"]
                cx = -3.35
                cy = -0.75
                if t == "limit_sinc":
                    a, b = vis["a"], vis["b"]
                    ax = Axes(x_range=[-3.5, 3.5, 1], y_range=[-0.8, (a/b)+0.7, 0.5], x_length=5.6, y_length=3.7, tips=True,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}})
                    ax.move_to(RIGHT * cx + UP * cy)
                    curve = ax.plot(lambda x: (a/b) if abs(x) < 1e-3 else math.sin(a*x)/(b*x), x_range=[-3.2, 3.2], color=BLUE_M, stroke_width=3.2)
                    hole = Circle(radius=0.1, color=YELLOW_M, stroke_width=3).move_to(ax.c2p(0, a/b)).set_fill(BG, 1)
                    lbl = mtext(f"y = {a}/{b}", size=20, color=YELLOW_M).next_to(hole, UR, buff=0.1)
                    return VGroup(ax, curve, hole, lbl)

                if t == "derivative":
                    a, b, c, x0 = vis["a"], vis["b"], vis["c"], vis["x0"]
                    fn = lambda x: a*x*x + b*x + c
                    y0 = fn(x0)
                    slope = vis["slope"]
                    x_min, x_max = x0 - 3, x0 + 3
                    ys = [fn(x0 + dx) for dx in (-2.5, -1, 0, 1, 2.5)]
                    y_lo, y_hi = min(ys) - 2, max(ys) + 3
                    ax = Axes(x_range=[x_min, x_max, 1], y_range=[y_lo, y_hi, max(2, int((y_hi-y_lo)/5))], x_length=5.6, y_length=3.8,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}})
                    ax.move_to(RIGHT * cx + UP * cy)
                    curve = ax.plot(fn, x_range=[x_min+0.3, x_max-0.3], color=BLUE_M, stroke_width=3)
                    dot = Dot(ax.c2p(x0, y0), color=YELLOW_M, radius=0.09)
                    tan = ax.plot(lambda x: y0 + slope*(x - x0), x_range=[x0-1.6, x0+1.6], color=CORAL_M, stroke_width=2.8)
                    return VGroup(ax, curve, tan, dot)

                if t == "quadratic":
                    m, k = vis["m"], vis["k"]
                    ax = Axes(x_range=[m-4, m+4, 1], y_range=[-3, 10, 2], x_length=5.6, y_length=3.8,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}})
                    ax.move_to(RIGHT * cx + UP * cy)
                    curve = ax.plot(lambda x: (x - m)**2, x_range=[m-3.1, m+3.1], color=BLUE_M, stroke_width=3.2)
                    dot = Dot(ax.c2p(m, 0), color=GREEN_M, radius=0.1)
                    lbl = mtext(f"({m}, 0)", size=20, color=GREEN_M).next_to(dot, DOWN, buff=0.15)
                    return VGroup(ax, curve, dot, lbl)

                if t == "complex":
                    plane = NumberPlane(x_range=[-2, 2, 1], y_range=[-2, 2, 1], x_length=4.4, y_length=4.4,
                                        background_line_style={{"stroke_color": BLUE_M, "stroke_opacity": 0.25}})
                    plane.move_to(RIGHT * cx + UP * cy)
                    circ = Circle(radius=1.1, color=BLUE_M, stroke_width=2).move_to(plane.c2p(0, 0))
                    r1, r2 = vis["r1"], vis["r2"]
                    ang1, ang2 = r1 * PI / 2, r2 * PI / 2
                    p1 = plane.c2p(math.cos(ang1), math.sin(ang1))
                    p2 = plane.c2p(math.cos(ang2), math.sin(ang2))
                    arr1 = Arrow(plane.c2p(0,0), p1, buff=0, color=CORAL_M, stroke_width=4)
                    arr2 = Arrow(plane.c2p(0,0), p2, buff=0, color=TEAL_M, stroke_width=4)
                    res = Arrow(plane.c2p(0,0), plane.c2p(vis["re"], vis["im"]), buff=0, color=YELLOW_M, stroke_width=5)
                    return VGroup(plane, circ, arr1, arr2, res)

                if t == "parabola":
                    a, xv = vis["a"], vis["x_val"]
                    yv = math.sqrt(4 * a * xv)
                    ax = Axes(x_range=[-a-2, xv+3, 2], y_range=[-yv-2, yv+2, 3], x_length=5.6, y_length=3.8,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}})
                    ax.move_to(RIGHT * cx + UP * cy)
                    top = ax.plot(lambda x: math.sqrt(max(0, 4*a*x)), x_range=[0, xv+2], color=BLUE_M, stroke_width=3)
                    bot = ax.plot(lambda x: -math.sqrt(max(0, 4*a*x)), x_range=[0, xv+2], color=BLUE_M, stroke_width=3)
                    directrix = DashedLine(ax.c2p(-a, -yv-1.5), ax.c2p(-a, yv+1.5), color=CORAL_M)
                    focus = Dot(ax.c2p(a, 0), color=YELLOW_M, radius=0.09)
                    pt = Dot(ax.c2p(xv, yv), color=WHITE_M, radius=0.08)
                    seg_pm = Line(ax.c2p(-a, yv), ax.c2p(xv, yv), color=CORAL_M, stroke_width=3)
                    seg_pf = Line(ax.c2p(a, 0), ax.c2p(xv, yv), color=TEAL_M, stroke_width=3)
                    return VGroup(ax, top, bot, directrix, focus, pt, seg_pm, seg_pf)

                if t == "line_dist":
                    a, b, c, x1, y1 = vis["a"], vis["b"], vis["c"], vis["x1"], vis["y1"]
                    ax = Axes(x_range=[-4, 8, 2], y_range=[-4, 8, 2], x_length=5.4, y_length=3.8,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}})
                    ax.move_to(RIGHT * cx + UP * cy)
                    line = ax.plot(lambda x: (-a*x - c)/b, x_range=[-3, 7], color=BLUE_M, stroke_width=3)
                    raw = a*x1 + b*y1 + c
                    fx = x1 - a*raw/(a*a + b*b)
                    fy = y1 - b*raw/(a*a + b*b)
                    pdot = Dot(ax.c2p(x1, y1), color=CORAL_M, radius=0.09)
                    fdot = Dot(ax.c2p(fx, fy), color=TEAL_M, radius=0.07)
                    perp = Line(ax.c2p(x1, y1), ax.c2p(fx, fy), color=YELLOW_M, stroke_width=3.6)
                    return VGroup(ax, line, perp, pdot, fdot)

                if t == "infinite_gp":
                    r = vis["r"]
                    sq = Square(side_length=3.5, color=MUTED_M, stroke_width=2).move_to(RIGHT * cx + UP * cy)
                    rects = VGroup()
                    palette = [BLUE_M, TEAL_M, YELLOW_M, CORAL_M, GREEN_M]
                    lx = sq.get_left()[0]
                    by = sq.get_bottom()[1]
                    rw = 3.5
                    rh = 3.5
                    for i in range(6):
                        col = palette[i % len(palette)]
                        if i % 2 == 0:
                            w_i = rw * r
                            rc = Rectangle(width=w_i, height=rh, fill_color=col, fill_opacity=0.68, stroke_color=BG, stroke_width=2)
                            rc.move_to([lx + w_i/2, by + rh/2, 0])
                            lx += w_i
                            rw -= w_i
                        else:
                            h_i = rh * r
                            rc = Rectangle(width=rw, height=h_i, fill_color=col, fill_opacity=0.68, stroke_color=BG, stroke_width=2)
                            rc.move_to([lx + rw/2, by + h_i/2, 0])
                            by += h_i
                            rh -= h_i
                        rects.add(rc)
                    return VGroup(sq, rects)

                if t == "odd_squares":
                    n = min(vis["n"], 6)
                    cell = 3.2 / n
                    palette = [YELLOW_M, CORAL_M, TEAL_M, BLUE_M, "#A78BFA", GREEN_M]
                    origin_x = cx - 1.6
                    origin_y = cy - 1.6
                    layers = VGroup()
                    for k in range(1, n + 1):
                        grp = VGroup()
                        col = palette[(k - 1) % len(palette)]
                        for i in range(k):
                            for j in range(k):
                                if max(i, j) == k - 1:
                                    sq = Square(side_length=cell*0.92, fill_color=col, fill_opacity=0.78, stroke_color=BG, stroke_width=1.5)
                                    sq.move_to([origin_x + (i+0.5)*cell, origin_y + (j+0.5)*cell, 0])
                                    grp.add(sq)
                        layers.add(grp)
                    return VGroup(layers)

                if t == "circle":
                    h, k, r = vis["h"], vis["k"], vis["r"]
                    rng_x = max(abs(h) + r + 2, 8)
                    rng_y = max(abs(k) + r + 2, 8)
                    ax = Axes(x_range=[-rng_x, rng_x, 4], y_range=[-rng_y, rng_y, 4], x_length=5.2, y_length=4.0,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}})
                    ax.move_to(RIGHT * cx + UP * cy)
                    rad_len = abs(ax.c2p(r, 0)[0] - ax.c2p(0, 0)[0])
                    circ = Circle(radius=rad_len, color=BLUE_M, stroke_width=3).move_to(ax.c2p(h, k))
                    cdot = Dot(ax.c2p(h, k), color=YELLOW_M, radius=0.08)
                    rline = Line(ax.c2p(h, k), ax.c2p(h + r, k), color=TEAL_M, stroke_width=3)
                    return VGroup(ax, circ, cdot, rline)

                if t == "lattice":
                    cols, rows = vis["cols"], vis["rows"]
                    dx = 4.4 / cols
                    dy = 3.0 / rows
                    ox = cx - 2.2
                    oy = cy - 1.5
                    grid = VGroup()
                    for i in range(cols + 1):
                        grid.add(Line([ox + i*dx, oy, 0], [ox + i*dx, oy + rows*dy, 0], color=BLUE_M, stroke_opacity=0.45, stroke_width=2))
                    for j in range(rows + 1):
                        grid.add(Line([ox, oy + j*dy, 0], [ox + cols*dx, oy + j*dy, 0], color=BLUE_M, stroke_opacity=0.45, stroke_width=2))
                    start = Dot([ox, oy, 0], color=TEAL_M, radius=0.1)
                    goal = Dot([ox + cols*dx, oy + rows*dy, 0], color=YELLOW_M, radius=0.11)
                    path = VMobject(color=YELLOW_M, stroke_width=4.2)
                    pts = [[ox, oy, 0]]
                    x_c, y_c = 0, 0
                    while x_c < cols or y_c < rows:
                        if x_c < cols:
                            x_c += 1
                            pts.append([ox + x_c*dx, oy + y_c*dy, 0])
                        if y_c < rows:
                            y_c += 1
                            pts.append([ox + x_c*dx, oy + y_c*dy, 0])
                    path.set_points_as_corners(pts)
                    return VGroup(grid, start, goal, path)

                if t == "trig_double":
                    p0 = [cx - 1.8, cy - 1.1, 0]
                    p1 = [cx + 1.8, cy - 1.1, 0]
                    p2 = [cx + 1.8, cy + 1.2, 0]
                    tri = Polygon(p0, p1, p2, color=BLUE_M, fill_color=BLUE_M, fill_opacity=0.16, stroke_width=3)
                    la = mtext(f"{vis['a']}", size=24, color=CORAL_M).next_to(Line(p1, p2), RIGHT, buff=0.15)
                    lb = mtext(f"{vis['b']}", size=24, color=TEAL_M).next_to(Line(p0, p1), DOWN, buff=0.15)
                    lc = mtext(f"{vis['c']}", size=24, color=YELLOW_M).move_to([cx - 0.15, cy + 0.35, 0])
                    return VGroup(tri, la, lb, lc)

                if t == "binomial":
                    n = min(4, vis.get("n", 4))
                    r = vis.get("r", 2)
                    rows = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1]]
                    nodes = VGroup()
                    labels = VGroup()
                    for i in range(n + 1):
                        y = cy + 1.4 - i * 0.72
                        row = rows[i]
                        for j, val in enumerate(row):
                            x = cx + (j - (len(row) - 1) / 2.0) * 0.9
                            active = (i == n and j == r)
                            c = Circle(radius=0.27, color=YELLOW_M if active else BLUE_M,
                                       fill_color=CORAL_M if active else "#26233a", fill_opacity=0.95, stroke_width=2.2 if active else 1.4).move_to([x, y, 0])
                            tx = mtext(str(val), size=18, color=BG if active else WHITE_M, weight=BOLD if active else NORMAL).move_to([x, y, 0])
                            nodes.add(c)
                            labels.add(tx)
                    return VGroup(nodes, labels)

                if t == "cond_prob":
                    ms = vis.get("min_sum", 9)
                    tiles = VGroup()
                    hi = VGroup()
                    cell = 0.56
                    ox = cx - 3 * cell
                    oy = cy + 2.5 * cell
                    for d1 in range(1, 7):
                        for d2 in range(1, 7):
                            ok = (d1 + d2 >= ms)
                            six = (d1 == 6 or d2 == 6)
                            col = YELLOW_M if (ok and six) else (TEAL_M if ok else "#26233a")
                            sq = Square(side_length=cell * 0.88, fill_color=col, fill_opacity=0.88 if ok else 0.45, stroke_color=BG, stroke_width=1.4)
                            sq.move_to([ox + (d2 - 0.5) * cell, oy - (d1 - 0.5) * cell, 0])
                            if ok and six:
                                hi.add(sq)
                            else:
                                tiles.add(sq)
                    return VGroup(tiles, hi)

                if t == "venn_overlap":
                    c1 = Circle(radius=1.35, color=BLUE_M, fill_color=BLUE_M, fill_opacity=0.2, stroke_width=3).move_to([cx - 0.78, cy, 0])
                    c2 = Circle(radius=1.35, color=TEAL_M, fill_color=TEAL_M, fill_opacity=0.2, stroke_width=3).move_to([cx + 0.78, cy, 0])
                    lp = mtext(f"P: {vis['p']}", size=22, color=WHITE_M).move_to([cx - 1.25, cy, 0])
                    lc = mtext(f"CS: {vis['c']}", size=22, color=WHITE_M).move_to([cx + 1.25, cy, 0])
                    return VGroup(c1, c2, lp, lc)

                if t == "vieta_roots":
                    ax = Axes(x_range=[-1, 8, 1], y_range=[-4, 6, 2], x_length=5.4, y_length=3.6,
                              axis_config={{"color": MUTED_M, "stroke_width": 2}}).move_to(RIGHT * cx + UP * cy)
                    s, p = vis["s"], vis["p"]
                    curve = ax.plot(lambda x: x * x - s * x + p, x_range=[0.2, min(7.8, s - 0.2)], color=BLUE_M, stroke_width=3)
                    disc = math.sqrt(max(0, s * s - 4 * p))
                    d1 = Dot(ax.c2p((s - disc) / 2, 0), color=YELLOW_M, radius=0.09)
                    d2 = Dot(ax.c2p((s + disc) / 2, 0), color=YELLOW_M, radius=0.09)
                    return VGroup(ax, curve, d1, d2)
                return VGroup()

            def _animate_diagram_step(self, vtype, vis, idx, dg):
                if dg is None or len(dg) == 0:
                    return 0.0
                if idx == 1 and len(dg) >= 3:
                    self.play(Indicate(dg[2], color=YELLOW_M, scale_factor=1.08), run_time=0.55)
                    return 0.55
                if idx == 2 and len(dg) >= 2:
                    self.play(Indicate(dg[1], color=TEAL_M, scale_factor=1.03), run_time=0.5)
                    return 0.5
                return 0.0
    ''')
    template = template.replace("{{", "{").replace("}}", "}")
    return template.replace("__META_JSON__", repr(meta_json))


def render_question_video(q, voice="en-US-AndrewMultilingualNeural", quality="l", force=False):
    CACHE_VIDEOS.mkdir(parents=True, exist_ok=True)
    WORK_DIR.mkdir(parents=True, exist_ok=True)

    qid = q["id"]
    out_mp4 = CACHE_VIDEOS / f"{qid}.mp4"
    if out_mp4.exists() and not force:
        return out_mp4, True

    job_dir = WORK_DIR / qid
    if job_dir.exists():
        shutil.rmtree(job_dir)
    job_dir.mkdir(parents=True, exist_ok=True)

    steps = q.get("steps", [])
    # 1. Generate neural TTS per step
    audio_files, durations, tts_ok = synthesize_step_audios(steps, job_dir, voice=voice)
    pad = 0.45

    # 2. Write Manim script
    script_path = job_dir / "scene.py"
    script_path.write_text(build_manim_script(q, durations, pad=pad), encoding="utf-8")

    # 3. Render with real Manim
    q_flag = "-qm" if quality == "m" else "-ql"
    manim_bin = str(VENV_MANIM) if VENV_MANIM.exists() else shutil.which("manim")
    if not manim_bin:
        raise RuntimeError("Manim executable not found in .venv or PATH.")

    media_dir = job_dir / "media"
    cmd_manim = [
        manim_bin,
        q_flag,
        "--media_dir", str(media_dir),
        "--disable_caching",
        "-o", "silent.mp4",
        str(script_path),
        "SolveScene",
    ]
    res = subprocess.run(cmd_manim, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Manim failed:\n{res.stderr[-1200:]}")

    silent_matches = list(media_dir.rglob("silent.mp4"))
    if not silent_matches:
        raise RuntimeError("Manim finished but silent.mp4 was not produced.")
    silent_mp4 = silent_matches[0]

    # 4. Concatenate per-step audio with exact padding via ffmpeg filter
    padded_wavs = []
    for i, mp3 in enumerate(audio_files):
        wav = job_dir / f"step_{i}_pad.wav"
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(mp3),
                "-af", f"apad=pad_dur={pad}",
                "-ar", "24000", "-ac", "1",
                str(wav),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
        padded_wavs.append(wav)

    concat_txt = job_dir / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{w.as_posix()}'" for w in padded_wavs), encoding="utf-8")
    merged_wav = job_dir / "narration.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(merged_wav)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )

    # 5. Mux Manim video + Neural TTS audio into web-ready H.264/AAC MP4
    tmp_out = job_dir / "final.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", str(silent_mp4),
            "-i", str(merged_wav),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "24",
            "-c:a", "aac", "-b:a", "128k",
            "-movflags", "+faststart",
            "-shortest",
            str(tmp_out),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=True,
    )
    shutil.move(str(tmp_out), str(out_mp4))
    return out_mp4, False
