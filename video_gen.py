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
VENV_MANIM = BASE_DIR / ".venv" / "bin" / "manim"


def _ffprobe_duration(audio_path):
    cmd = [
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(audio_path),
    ]
    out = subprocess.check_output(cmd, text=True).strip()
    return max(0.9, float(out))


async def _synth_edge_tts_async(text, out_mp3, voice):
    import edge_tts
    comm = edge_tts.Communicate(text=text, voice=voice, rate="+0%", pitch="+0Hz")
    await comm.save(str(out_mp3))


def synthesize_step_audios(steps, job_dir, voice="en-US-AndrewMultilingualNeural"):
    durations = []
    audio_files = []
    tts_ok = True
    candidates = [voice, "en-IN-PrabhatNeural", "en-US-AriaNeural"]
    seen = set()
    voice_list = [v for v in candidates if not (v in seen or seen.add(v))]

    for i, step in enumerate(steps):
        mp3 = job_dir / f"step_{i}.mp3"
        say_text = str(step.get("say", "")).strip() or str(step.get("eq", ""))
        ok = False
        last_err = None
        for v in voice_list:
            for _ in range(2):
                try:
                    asyncio.run(_synth_edge_tts_async(say_text, mp3, v))
                    dur = _ffprobe_duration(mp3)
                    ok = True
                    break
                except Exception as e:
                    last_err = e
            if ok:
                break
        if not ok:
            print(f"[TTS] edge-tts failed on step {i} ({last_err}); silence fallback.", file=sys.stderr)
            tts_ok = False
            dur = max(3.0, min(7.0, len(say_text) * 0.065))
            subprocess.run(
                ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", f"{dur:.3f}", "-q:a", "9", str(mp3)],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
            )
        audio_files.append(mp3)
        durations.append(dur)
    return audio_files, durations, tts_ok


def build_manim_script(q, durations, pad=0.45):
    """
    True 3Blue1Brown-style choreographed Manim Community scene:
    - Full-frame dark stage (NO PowerPoint header line / wall of text)
    - Live ValueTrackers, labeled geometric points (A, B, C, O, P, F, M, V),
      right-angle markers, angle arcs, glowing dots, Circumscribe, Indicate,
      and smooth step-by-step equation transforms synced strictly to TTS.
    """
    durs = [round(d + pad, 3) for d in durations]
    meta_json = json.dumps({
        "title": q.get("title", "Mathle"),
        "chapter": q.get("chapter", "Mathematics"),
        "question": q.get("question", ""),
        "answer": q.get("answer_display", ""),
        "steps": q.get("steps", []),
        "visual": q.get("visual", {"type": "steps"}),
        "durations": durs,
    }, ensure_ascii=False)

    template = textwrap.dedent('''
        import json
        import math
        import numpy as np
        from manim import *

        DATA = json.loads(__META_JSON__)

        BG = "#080c17"
        BLUE_C = "#58C4DD"
        BLUE_E = "#1C758A"
        YELLOW_C = "#F7D060"
        TEAL_C = "#5CD0B3"
        GREEN_C = "#83C167"
        RED_C = "#FC6255"
        IRIS_C = "#C4A7E7"
        WHITE_C = "#EEF2FA"
        MUTED_C = "#7D91B5"
        FONT = "DejaVu Serif"

        def mtext(s, size=28, color=WHITE_C, weight=NORMAL):
            t = Text(str(s), font=FONT, font_size=size, color=color, weight=weight)
            return t

        def pt_dot(pos, color=YELLOW_C, radius=0.075):
            glow = Dot(pos, radius=radius * 2.1, color=color, fill_opacity=0.22, stroke_width=0)
            core = Dot(pos, radius=radius, color=color, stroke_width=1.2, stroke_color=BG)
            return VGroup(glow, core)

        def pt_label(letter, pos, direction=UR, color=WHITE_C, size=22):
            return mtext(letter, size=size, color=color, weight=BOLD).next_to(pos, direction, buff=0.14)

        def right_angle_sq(vertex, u_dir, v_dir, size=0.22, color=YELLOW_C):
            u = np.array(u_dir, dtype=float)
            v = np.array(v_dir, dtype=float)
            u = u / (np.linalg.norm(u) or 1.0) * size
            v = v / (np.linalg.norm(v) or 1.0) * size
            p1 = vertex + u
            p2 = vertex + u + v
            p3 = vertex + v
            return VMobject(color=color, stroke_width=2.0).set_points_as_corners([p1, p2, p3])

        class SolveScene(Scene):
            def construct(self):
                self.camera.background_color = BG
                durs = DATA["durations"]
                steps = DATA["steps"]
                vis = DATA["visual"]
                vtype = vis.get("type", "steps")

                # Subtle animated corner chapter watermark (stays understated)
                chap = Text(DATA["chapter"].upper(), font_size=13, color=BLUE_C, weight=BOLD).set_opacity(0.75)
                chap.to_corner(UL, buff=0.35)
                self.add(chap)

                # Bottom subtitle bar showing the CURRENT spoken equation (never a cluttered wall!)
                self.active_eq = None

                # Build and choreograph the dedicated full-frame 3B1B scene!
                fn = getattr(self, f"_scene_{vtype}", self._scene_generic)
                fn(vis, steps, durs)

            def _show_eq(self, text_str, d_avail, color=WHITE_C, is_final=False, pos=DOWN * 3.18):
                new_t = mtext(text_str, size=28 if is_final else 24, color=GREEN_C if is_final else color, weight=BOLD if is_final else NORMAL)
                if new_t.width > 12.2:
                    new_t.scale_to_fit_width(12.2)
                new_t.move_to(pos)
                pill = RoundedRectangle(
                    width=new_t.width + 0.56,
                    height=new_t.height + 0.28,
                    corner_radius=0.14,
                    fill_color="#0E1526",
                    fill_opacity=0.92,
                    stroke_color=GREEN_C if is_final else BLUE_E,
                    stroke_width=2.4 if is_final else 1.4,
                ).move_to(new_t)
                grp = VGroup(pill, new_t)

                anim_t = min(0.7, max(0.3, d_avail * 0.25))
                if self.active_eq is None:
                    self.play(FadeIn(pill, scale=0.95), Write(new_t), run_time=anim_t)
                else:
                    self.play(ReplacementTransform(self.active_eq, grp), run_time=anim_t)
                self.active_eq = grp
                if is_final:
                    self.play(Circumscribe(grp, color=YELLOW_C, fade_out=True, buff=0.08), run_time=0.8)
                    return anim_t + 0.8
                return anim_t

            def _hold(self, d_total, used):
                rem = d_total - used
                if rem > 0.05:
                    self.wait(rem)

            # ---- 1. Right Triangle Double-Angle Trigonometry (Labeled A, B, C!) ----
            def _scene_trig_double(self, vis, steps, durs):
                a, b, c = vis["a"], vis["b"], vis["c"]
                scale = 2.45 / max(a, b)
                B = np.array([1.35, 0.35, 0])
                A = B + LEFT * (b * scale)
                C = B + UP * (a * scale)

                # Step 0: Draw triangle ABC with glowing vertices, right angle, angle arc θ
                used = self._show_eq(steps[0]["eq"], durs[0], YELLOW_C)
                tri_ab = Line(A, B, color=TEAL_C, stroke_width=4)
                tri_bc = Line(B, C, color=RED_C, stroke_width=4)
                tri_ac = Line(A, C, color=BLUE_C, stroke_width=4)
                fill_tri = Polygon(A, B, C, fill_color=BLUE_C, fill_opacity=0.14, stroke_width=0)
                dotA, dotB, dotC = pt_dot(A, YELLOW_C), pt_dot(B, WHITE_C), pt_dot(C, RED_C)
                lblA = pt_label("A", A, DL, YELLOW_C)
                lblB = pt_label("B", B, DR, WHITE_C)
                lblC = pt_label("C", C, UR, RED_C)
                ra = right_angle_sq(B, LEFT, UP, 0.28, YELLOW_C)
                ang_val = math.atan2(a, b)
                arc = Arc(radius=0.72, start_angle=0, angle=ang_val, arc_center=A, color=YELLOW_C, stroke_width=3)
                lbl_th = mtext("θ", size=24, color=YELLOW_C).move_to(A + RIGHT * 0.96 * math.cos(ang_val / 2) + UP * 0.96 * math.sin(ang_val / 2))
                self.play(Create(tri_ab), Create(tri_bc), Create(tri_ac), run_time=1.0)
                self.play(FadeIn(fill_tri), FadeIn(dotA), FadeIn(dotB), FadeIn(dotC),
                          FadeIn(lblA), FadeIn(lblB), FadeIn(lblC), Create(ra), Create(arc), FadeIn(lbl_th), run_time=0.8)
                used += 1.8
                self._hold(durs[0], used)

                # Step 1: Side lengths pop in on AB, BC, AC
                used = self._show_eq(steps[1]["eq"], durs[1], BLUE_C) if len(steps) > 1 else 0
                l_a = mtext(f"{a}", size=28, color=RED_C, weight=BOLD).next_to(tri_bc, RIGHT, buff=0.22)
                l_b = mtext(f"{b}", size=28, color=TEAL_C, weight=BOLD).next_to(tri_ab, DOWN, buff=0.2)
                l_c = mtext(f"{c}", size=28, color=BLUE_C, weight=BOLD).move_to((A + C) / 2 + UL * 0.34)
                self.play(Indicate(tri_bc, color=RED_C), FadeIn(l_a, shift=RIGHT * 0.15),
                          FadeIn(l_b, shift=DOWN * 0.15), FadeIn(l_c, shift=UL * 0.15), run_time=1.1)
                self._hold(durs[1] if len(durs) > 1 else 2, used + 1.1)

                # Step 2: Mirror triangle across AB to visualize angle 2θ!
                if len(steps) > 2:
                    used = self._show_eq(steps[2]["eq"], durs[2], TEAL_C)
                    C2 = B + DOWN * (a * scale)
                    mirror = Polygon(A, B, C2, fill_color=IRIS_C, fill_opacity=0.14, stroke_color=IRIS_C, stroke_width=3)
                    dotC2 = pt_dot(C2, IRIS_C)
                    lblC2 = pt_label("C′", C2, DR, IRIS_C)
                    arc2 = Arc(radius=0.72, start_angle=-ang_val, angle=ang_val, arc_center=A, color=IRIS_C, stroke_width=3)
                    lbl_2th = mtext("2θ", size=24, color=YELLOW_C).move_to(A + RIGHT * 0.96 + UP * 0.30)
                    self.play(TransformFromCopy(fill_tri, mirror), FadeIn(dotC2), FadeIn(lblC2), Create(arc2), Transform(lbl_th, lbl_2th), run_time=1.2)
                    self._hold(durs[2], used + 1.2)

                # Step 3: Final boxed answer
                if len(steps) > 3:
                    used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                    self._hold(durs[3], used)

            # ---- 2. Conditional Probability (Animated 6x6 Dice Grid) ----
            def _scene_cond_prob(self, vis, steps, durs):
                ms = vis["min_sum"]
                cell = 0.68
                ox = -3 * cell
                oy = 2.65 * cell
                all_tiles = VGroup()
                keep = VGroup()
                kill = VGroup()
                six_hi = VGroup()

                for r in range(1, 7):
                    for c in range(1, 7):
                        s = r + c
                        ok = s >= ms
                        has6 = (r == 6 or c == 6)
                        sq = RoundedRectangle(width=cell * 0.88, height=cell * 0.88, corner_radius=0.07,
                                              fill_color="#1D2740", fill_opacity=0.95, stroke_color="#2D3E61", stroke_width=1.4)
                        sq.move_to([ox + (c - 0.5) * cell, oy - (r - 0.5) * cell, 0])
                        lbl = Text(f"{r},{c}", font_size=14, color=WHITE_C).move_to(sq)
                        tile = VGroup(sq, lbl)
                        all_tiles.add(tile)
                        if ok:
                            keep.add(tile)
                            if has6:
                                six_hi.add(tile)
                        else:
                            kill.add(tile)

                used = self._show_eq(steps[0]["eq"], durs[0], BLUE_C)
                self.play(LaggedStart(*[FadeIn(t, scale=0.85) for t in all_tiles], lag_ratio=0.018), run_time=1.4)
                self._hold(durs[0], used + 1.4)

                # Step 1: Dim the eliminated 26 tiles, glow survivors!
                if len(steps) > 1:
                    used = self._show_eq(steps[1]["eq"], durs[1], TEAL_C)
                    self.play(
                        kill.animate.set_opacity(0.14),
                        *[t[0].animate.set_fill(TEAL_C, 0.35).set_stroke(TEAL_C, 2.0) for t in keep],
                        run_time=1.1,
                    )
                    self._hold(durs[1], used + 1.1)

                # Step 2: Highlight tiles with at least one 6 in bright Manim yellow!
                if len(steps) > 2:
                    used = self._show_eq(steps[2]["eq"], durs[2], YELLOW_C)
                    self.play(
                        *[t[0].animate.set_fill(YELLOW_C, 0.92).set_stroke(YELLOW_C, 2.4) for t in six_hi],
                        *[t[1].animate.set_color(BG) for t in six_hi],
                        run_time=1.0,
                    )
                    self._hold(durs[2], used + 1.0)

                if len(steps) > 3:
                    used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                    self.play(Indicate(six_hi, color=YELLOW_C, scale_factor=1.04), run_time=0.7)
                    self._hold(durs[3], used + 0.7)

            # ---- 3. Complex Numbers (Live Rotating Argand Vector) ----
            def _scene_complex(self, vis, steps, durs):
                plane = NumberPlane(
                    x_range=[-2, 2, 1], y_range=[-2, 2, 1], x_length=4.6, y_length=4.6,
                    background_line_style={"stroke_color": BLUE_C, "stroke_opacity": 0.22, "stroke_width": 1.2},
                    axis_config={"color": MUTED_C, "stroke_width": 2},
                ).move_to(UP * 0.25)
                circ = Circle(radius=1.15, color=BLUE_C, stroke_width=2.4).move_to(plane.c2p(0, 0))
                labels = VGroup(
                    pt_label("1", plane.c2p(1, 0), RIGHT, WHITE_C, 20),
                    pt_label("i", plane.c2p(0, 1), UP, BLUE_C, 20),
                    pt_label("−1", plane.c2p(-1, 0), LEFT, RED_C, 20),
                    pt_label("−i", plane.c2p(0, -1), DOWN, TEAL_C, 20),
                )

                theta_tr = ValueTracker(0)
                rot_vec = always_redraw(lambda: Arrow(
                    plane.c2p(0, 0),
                    plane.c2p(math.cos(theta_tr.get_value()), math.sin(theta_tr.get_value())),
                    buff=0, color=YELLOW_C, stroke_width=5,
                ))
                tip_dot = always_redraw(lambda: pt_dot(
                    plane.c2p(math.cos(theta_tr.get_value()), math.sin(theta_tr.get_value())), YELLOW_C, 0.08
                ))

                used = self._show_eq(steps[0]["eq"], durs[0], BLUE_C)
                self.play(Create(plane), Create(circ), FadeIn(labels), run_time=1.0)
                self.add(rot_vec, tip_dot)
                self._hold(durs[0], used + 1.0)

                if len(steps) > 1:
                    used = self._show_eq(steps[1]["eq"], durs[1], YELLOW_C)
                    self.play(theta_tr.animate.set_value(2 * PI), run_time=2.2, rate_func=smooth)
                    self._hold(durs[1], used + 2.2)

                r1, r2, re_v, im_v = vis["r1"], vis["r2"], vis["re"], vis["im"]
                if len(steps) > 2:
                    used = self._show_eq(steps[2]["eq"], durs[2], TEAL_C)
                    self.remove(rot_vec, tip_dot)
                    p1 = plane.c2p(math.cos(r1 * PI / 2), math.sin(r1 * PI / 2))
                    p2 = plane.c2p(math.cos(r2 * PI / 2), math.sin(r2 * PI / 2))
                    a1 = Arrow(plane.c2p(0, 0), p1, buff=0, color=RED_C, stroke_width=4.5)
                    a2 = Arrow(plane.c2p(0, 0), p2, buff=0, color=TEAL_C, stroke_width=4.5)
                    self.play(GrowArrow(a1), GrowArrow(a2), run_time=1.0)
                    # Tip-to-tail slide!
                    self.play(a2.animate.shift(p1 - plane.c2p(0, 0)), run_time=0.9)
                    self._hold(durs[2], used + 1.9)

                if len(steps) > 3:
                    used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                    pf = plane.c2p(re_v, im_v)
                    res = Arrow(plane.c2p(0, 0), pf, buff=0, color=YELLOW_C, stroke_width=6)
                    self.play(GrowArrow(res), FadeIn(pt_dot(pf, YELLOW_C)), run_time=0.8)
                    self._hold(durs[3], used + 0.8)

            # ---- 4. Quadratic Roots Sliding Live Into Vertex V(m, 0) ----
            def _scene_quadratic(self, vis, steps, durs):
                m = vis["m"]
                k_target = vis["k"]
                ax = Axes(x_range=[m - 4, m + 4, 1], y_range=[-4, 10, 2], x_length=8.8, y_length=4.6,
                          axis_config={"color": MUTED_C, "stroke_width": 2}).move_to(UP * 0.25)
                k_tr = ValueTracker(k_target - 3.5)
                curve = always_redraw(lambda: ax.plot(
                    lambda x: (x - m) ** 2 + (k_tr.get_value() - k_target),
                    x_range=[m - 3.2, m + 3.2], color=BLUE_C, stroke_width=3.8,
                ))
                sym = DashedLine(ax.c2p(m, -4), ax.c2p(m, 9.5), color=YELLOW_C, stroke_opacity=0.45)
                lbl_sym = mtext(f"x = {m}", size=19, color=YELLOW_C).next_to(ax.c2p(m, 9.2), RIGHT, buff=0.1)

                used = self._show_eq(steps[0]["eq"], durs[0], BLUE_C)
                self.play(Create(ax), Create(sym), FadeIn(lbl_sym), run_time=0.9)
                self.add(curve)
                self._hold(durs[0], used + 0.9)

                if len(steps) > 1:
                    used = self._show_eq(steps[1]["eq"], durs[1], YELLOW_C)
                    self.play(k_tr.animate.set_value(k_target), run_time=1.8, rate_func=smooth)
                    self._hold(durs[1], used + 1.8)

                if len(steps) > 2:
                    used = self._show_eq(steps[2]["eq"], durs[2], TEAL_C)
                    v_dot = pt_dot(ax.c2p(m, 0), GREEN_C, 0.09)
                    v_lbl = pt_label(f"V({m}, 0)", ax.c2p(m, 0), DOWN, GREEN_C, 22)
                    self.play(FadeIn(v_dot), FadeIn(v_lbl), run_time=0.8)
                    self._hold(durs[2], used + 0.8)

                if len(steps) > 3:
                    used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                    self._hold(durs[3], used)

            # ---- 5. Limits (Unit Circle Squeeze + Graph) ----
            def _scene_limit_sinc(self, vis, steps, durs):
                a, b = vis["a"], vis["b"]
                ratio = a / b
                ax = Axes(x_range=[-3.5, 3.5, 1], y_range=[-0.8, ratio + 0.8, 0.5], x_length=8.6, y_length=4.5,
                          axis_config={"color": MUTED_C, "stroke_width": 2}).move_to(UP * 0.25)
                curve = ax.plot(lambda x: ratio if abs(x) < 1e-3 else math.sin(a * x) / (b * x),
                                x_range=[-3.3, 3.3], color=BLUE_C, stroke_width=3.6)
                hole_pos = ax.c2p(0, ratio)
                hole = Circle(radius=0.11, color=YELLOW_C, stroke_width=3.2).move_to(hole_pos).set_fill(BG, 1)
                x_tr = ValueTracker(2.2)
                dL = always_redraw(lambda: pt_dot(ax.c2p(-x_tr.get_value(), math.sin(-a * x_tr.get_value()) / (-b * x_tr.get_value())), TEAL_C, 0.07))
                dR = always_redraw(lambda: pt_dot(ax.c2p(x_tr.get_value(), math.sin(a * x_tr.get_value()) / (b * x_tr.get_value())), TEAL_C, 0.07))

                used = self._show_eq(steps[0]["eq"], durs[0], BLUE_C)
                self.play(Create(ax), Create(curve), FadeIn(hole), run_time=1.3)
                self._hold(durs[0], used + 1.3)

                if len(steps) > 1:
                    used = self._show_eq(steps[1]["eq"], durs[1], YELLOW_C)
                    self.add(dL, dR)
                    self.play(x_tr.animate.set_value(0.08), run_time=2.0, rate_func=smooth)
                    self._hold(durs[1], used + 2.0)

                if len(steps) > 2:
                    used = self._show_eq(steps[2]["eq"], durs[2], TEAL_C)
                    self.play(Indicate(hole, color=YELLOW_C, scale_factor=1.7), run_time=0.8)
                    self._hold(durs[2], used + 0.8)

                if len(steps) > 3:
                    used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                    hlbl = pt_label(f"P(0, {a}/{b})", hole_pos, UR, GREEN_C, 22)
                    self.play(FadeIn(hlbl), run_time=0.7)
                    self._hold(durs[3], used + 0.7)

            # ---- 6. Parabola Focus F, Directrix, Point P, Foot M ----
            def _scene_parabola(self, vis, steps, durs):
                a, xv = vis["a"], vis["x_val"]
                yv = math.sqrt(4 * a * xv)
                ax = Axes(x_range=[-a - 2, xv + 3, 2], y_range=[-yv - 2, yv + 2, 3], x_length=8.6, y_length=4.6,
                          axis_config={"color": MUTED_C, "stroke_width": 2}).move_to(UP * 0.25)
                top = ax.plot(lambda x: math.sqrt(max(0, 4 * a * x)), x_range=[0, xv + 2.2], color=BLUE_C, stroke_width=3.6)
                bot = ax.plot(lambda x: -math.sqrt(max(0, 4 * a * x)), x_range=[0, xv + 2.2], color=BLUE_C, stroke_width=3.6)
                directrix = DashedLine(ax.c2p(-a, -yv - 1.5), ax.c2p(-a, yv + 1.5), color=RED_C, stroke_width=2.6)
                focus_p = ax.c2p(a, 0)
                f_dot = pt_dot(focus_p, YELLOW_C, 0.09)
                f_lbl = pt_label(f"F({a}, 0)", focus_p, DR, YELLOW_C, 20)

                y_tr = ValueTracker(yv * 0.35)
                seg_pm = always_redraw(lambda: Line(ax.c2p(-a, y_tr.get_value()), ax.c2p(y_tr.get_value()**2 / (4 * a), y_tr.get_value()), color=RED_C, stroke_width=3.4))
                seg_pf = always_redraw(lambda: Line(focus_p, ax.c2p(y_tr.get_value()**2 / (4 * a), y_tr.get_value()), color=TEAL_C, stroke_width=3.4))
                p_dot = always_redraw(lambda: pt_dot(ax.c2p(y_tr.get_value()**2 / (4 * a), y_tr.get_value()), WHITE_C, 0.08))
                m_dot = always_redraw(lambda: pt_dot(ax.c2p(-a, y_tr.get_value()), RED_C, 0.07))

                used = self._show_eq(steps[0]["eq"], durs[0], BLUE_C)
                self.play(Create(ax), Create(top), Create(bot), Create(directrix), FadeIn(f_dot), FadeIn(f_lbl), run_time=1.3)
                self._hold(durs[0], used + 1.3)

                if len(steps) > 1:
                    used = self._show_eq(steps[1]["eq"], durs[1], TEAL_C)
                    self.add(seg_pm, seg_pf, p_dot, m_dot)
                    self.play(y_tr.animate.set_value(yv), run_time=1.8, rate_func=smooth)
                    self._hold(durs[1], used + 1.8)

                if len(steps) > 2:
                    used = self._show_eq(steps[2]["eq"], durs[2], YELLOW_C)
                    p_lbl = pt_label("P", ax.c2p(xv, yv), UR, WHITE_C, 22)
                    m_lbl = pt_label("M", ax.c2p(-a, yv), UL, RED_C, 22)
                    ra = right_angle_sq(ax.c2p(-a, yv), RIGHT, DOWN, 0.22, RED_C)
                    self.play(FadeIn(p_lbl), FadeIn(m_lbl), Create(ra), run_time=0.8)
                    self._hold(durs[2], used + 0.8)

                if len(steps) > 3:
                    used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                    self._hold(durs[3], used)

            # ---- 7. Clean Choreographed Fallback for remaining visual types ----
            def _scene_generic(self, vis, steps, durs):
                vtype = vis.get("type", "steps")
                if vtype == "venn_overlap":
                    c1 = Circle(radius=1.55, color=BLUE_C, fill_color=BLUE_C, fill_opacity=0.22, stroke_width=3.2).move_to(LEFT * 1.9 + UP * 0.3)
                    c2 = Circle(radius=1.55, color=TEAL_C, fill_color=TEAL_C, fill_opacity=0.22, stroke_width=3.2).move_to(RIGHT * 1.9 + UP * 0.3)
                    l1 = mtext(f"P ({vis['p']})", size=24, color=BLUE_C, weight=BOLD).next_to(c1, UP, buff=0.18)
                    l2 = mtext(f"CS ({vis['c']})", size=24, color=TEAL_C, weight=BOLD).next_to(c2, UP, buff=0.18)
                    used = self._show_eq(steps[0]["eq"], durs[0], BLUE_C)
                    self.play(Create(c1), Create(c2), FadeIn(l1), FadeIn(l2), run_time=1.0)
                    self._hold(durs[0], used + 1.0)
                    if len(steps) > 1:
                        used = self._show_eq(steps[1]["eq"], durs[1], YELLOW_C)
                        self.play(c1.animate.shift(RIGHT * 1.05), l1.animate.shift(RIGHT * 1.05),
                                  c2.animate.shift(LEFT * 1.05), l2.animate.shift(LEFT * 1.05), run_time=1.2)
                        self._hold(durs[1], used + 1.2)
                    if len(steps) > 2:
                        used = self._show_eq(steps[2]["eq"], durs[2], TEAL_C)
                        both_t = mtext(str(vis["both"]), size=42, color=YELLOW_C, weight=BOLD).move_to(UP * 0.3)
                        self.play(FadeIn(both_t, scale=1.3), run_time=0.8)
                        self._hold(durs[2], used + 0.8)
                    if len(steps) > 3:
                        used = self._show_eq(steps[3]["eq"], durs[3], GREEN_C, is_final=True)
                        self._hold(durs[3], used)
                    return

                if vtype == "odd_squares":
                    n = min(vis.get("n", 6), 6)
                    cell = 3.8 / n
                    pal = [YELLOW_C, RED_C, TEAL_C, BLUE_C, IRIS_C, GREEN_C]
                    ox, oy = -1.9, -1.6
                    used = self._show_eq(steps[0]["eq"], durs[0], YELLOW_C)
                    for k in range(1, n + 1):
                        layer = VGroup()
                        for i in range(k):
                            for j in range(k):
                                if max(i, j) == k - 1:
                                    sq = Square(side_length=cell * 0.91, fill_color=pal[(k - 1) % len(pal)], fill_opacity=0.82, stroke_color=BG, stroke_width=2)
                                    sq.move_to([ox + (i + 0.5) * cell, oy + (j + 0.5) * cell, 0])
                                    layer.add(sq)
                        self.play(FadeIn(layer, shift=DL * 0.18), run_time=0.38)
                        used += 0.38
                    self._hold(durs[0], used)
                    for idx in range(1, len(steps)):
                        is_last = idx == len(steps) - 1
                        used = self._show_eq(steps[idx]["eq"], durs[idx], GREEN_C if is_last else BLUE_C, is_final=is_last)
                        self._hold(durs[idx], used)
                    return

                # Centerpiece animated equation stage for LLM & remaining topics
                q_t = mtext(DATA["question"], size=28, color=YELLOW_C)
                if q_t.width > 11.4:
                    q_t.scale_to_fit_width(11.4)
                q_t.move_to(UP * 2.15)
                self.play(Write(q_t), run_time=0.9)
                y_positions = [0.85, -0.15, -1.15, -2.15, -2.95]
                for i, step in enumerate(steps):
                    is_last = (i == len(steps) - 1)
                    col = GREEN_C if is_last else (BLUE_C if i % 2 == 0 else WHITE_C)
                    tx = mtext(step.get("eq", ""), size=34 if is_last else 29, color=col, weight=BOLD if is_last else NORMAL)
                    if tx.width > 11.4:
                        tx.scale_to_fit_width(11.4)
                    tx.move_to(UP * y_positions[min(i, len(y_positions) - 1)])
                    t_anim = min(0.85, durs[i] * 0.3)
                    self.play(Write(tx), run_time=t_anim)
                    used = t_anim + (0.9 if i == 0 else 0.0)
                    if is_last:
                        box = SurroundingRectangle(tx, color=GREEN_C, buff=0.2, corner_radius=0.12, stroke_width=2.8)
                        self.play(Create(box), Circumscribe(tx, color=YELLOW_C, fade_out=True), run_time=0.85)
                        used += 0.85
                    self._hold(durs[i], used)
    ''')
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
    audio_files, durations, _ = synthesize_step_audios(steps, job_dir, voice=voice)
    pad = 0.45

    script_path = job_dir / "scene.py"
    script_path.write_text(build_manim_script(q, durations, pad=pad), encoding="utf-8")

    q_flag = "-qm" if quality == "m" else "-ql"
    manim_bin = str(VENV_MANIM) if VENV_MANIM.exists() else shutil.which("manim")
    if not manim_bin:
        raise RuntimeError("Manim executable not found.")

    media_dir = job_dir / "media"
    res = subprocess.run(
        [manim_bin, q_flag, "--media_dir", str(media_dir), "--disable_caching", "-o", "silent.mp4", str(script_path), "SolveScene"],
        capture_output=True, text=True,
    )
    if res.returncode != 0:
        raise RuntimeError(f"Manim failed:\n{res.stderr[-1200:]}")

    silent_matches = list(media_dir.rglob("silent.mp4"))
    if not silent_matches:
        raise RuntimeError("Manim finished but silent.mp4 was not produced.")
    silent_mp4 = silent_matches[0]

    padded_wavs = []
    for i, mp3 in enumerate(audio_files):
        wav = job_dir / f"step_{i}_pad.wav"
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(mp3), "-af", f"apad=pad_dur={pad}", "-ar", "24000", "-ac", "1", str(wav)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
        padded_wavs.append(wav)

    concat_txt = job_dir / "concat.txt"
    concat_txt.write_text("\n".join(f"file '{w.as_posix()}'" for w in padded_wavs), encoding="utf-8")
    merged_wav = job_dir / "narration.wav"
    subprocess.run(
        ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", str(concat_txt), "-c", "copy", str(merged_wav)],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
    )

    tmp_out = job_dir / "final.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y", "-i", str(silent_matches[0]), "-i", str(merged_wav),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "23",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-shortest",
            str(tmp_out),
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
    )
    shutil.move(str(tmp_out), str(out_mp4))
    return out_mp4, False
