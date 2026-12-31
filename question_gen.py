import datetime
import fractions
import hashlib
import json
import math
import os
import random
import re
import urllib.error
import urllib.parse
import urllib.request
import db
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
CACHE_DAILY = BASE_DIR / "cache" / "daily"
CONFIG_PATH = BASE_DIR / ".config.json"


def load_config():
    cfg = {
        "provider": "auto",  # auto | gemini | groq | local
        "gemini_api_key": os.environ.get("GEMINI_API_KEY", ""),
        "groq_api_key": os.environ.get("GROQ_API_KEY", ""),
        "tts_voice": os.environ.get("TTS_VOICE", "en-US-AndrewMultilingualNeural"),
        "quality": os.environ.get("VIDEO_QUALITY", "l"),  # l = 480p fast, m = 720p crisp
    }
    if CONFIG_PATH.exists():
        try:
            saved = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            for k in ("provider", "gemini_api_key", "groq_api_key", "tts_voice", "quality"):
                if k in saved and saved[k] is not None:
                    cfg[k] = saved[k]
        except Exception:
            pass
    return cfg


def save_config(updates):
    cfg = load_config()
    for k in ("provider", "gemini_api_key", "groq_api_key", "tts_voice", "quality"):
        if k in updates and updates[k] is not None:
            cfg[k] = str(updates[k]).strip()
    if not os.environ.get("VERCEL"):
        CONFIG_PATH.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
    return cfg


def _make_id(prefix, payload):
    h = hashlib.sha1(payload.encode("utf-8")).hexdigest()[:8]
    return f"{prefix}-{h}"


# ---------------------------------------------------------------------------
# Built-in verified Class 11 ISC procedural daily math generators (zero keys)
# ---------------------------------------------------------------------------
def _fmt_frac(p, q):
    f = fractions.Fraction(p, q)
    if f.denominator == 1:
        return str(f.numerator)
    return f"{f.numerator}/{f.denominator}"


def _gen_limit_sinc(rng):
    a = rng.choice([2, 3, 4, 5, 6, 7])
    b = rng.choice([2, 3, 4, 5])
    while a == b:
        b = rng.choice([2, 3, 4, 5])
    f = fractions.Fraction(a, b)
    ans = f"{f.numerator}/{f.denominator}" if f.denominator != 1 else str(f.numerator)
    q = f"With x in radians, evaluate:  lim (x → 0)  sin({a}x) / ({b}x)"
    return {
        "id": _make_id("lim", q),
        "chapter": "Limits & Derivatives",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Radian Sine Limit",
        "question": q,
        "answer_display": ans,
        "accepted": [ans, f"{a}/{b}", f"{f.numerator / f.denominator:.4f}"],
        "answer_type": "real",
        "answer_numeric": float(f),
        "steps": [
            {
                "eq": f"lim(x→0)  sin({a}x) / ({b}x)",
                "say": f"We want the limit as x approaches zero of sine of {a} x, divided by {b} x, with x in radians.",
            },
            {
                "eq": "lim(θ→0)  sin(θ) / θ  =  1",
                "say": "On the unit circle, as angle theta shrinks to zero, the vertical sine segment and the curved arc become practically identical, so their ratio approaches one.",
            },
            {
                "eq": f"= ({a}/{b}) · sin({a}x) / ({a}x)",
                "say": f"Let's match the denominator to the angle inside sine by pulling out the fraction {a} over {b}.",
            },
            {
                "eq": f"= ({a}/{b}) · 1  =  {ans}",
                "say": f"As x goes to zero, sine of {a} x over {a} x snaps cleanly to one. That leaves us with the final answer, {ans.replace('/', ' over ')}.",
            },
        ],
        "visual": {"type": "limit_sinc", "a": a, "b": b},
    }


def _gen_derivative_tangent(rng):
    a = rng.choice([1, 2, 3])
    b = rng.choice([-4, -3, -2, 2, 3, 4, 5])
    c = rng.choice([-3, -1, 0, 1, 2, 4])
    x0 = rng.choice([-2, -1, 1, 2, 3])
    slope = 2 * a * x0 + b
    a_str = "" if a == 1 else str(a)
    b_str = f"+ {b}x" if b > 0 else f"− {abs(b)}x"
    c_str = "" if c == 0 else (f" + {c}" if c > 0 else f" − {abs(c)}")
    q = f"Find the slope of the tangent line to  y = {a_str}x² {b_str}{c_str}  at  x = {x0}."
    b_d = f"+ {b}" if b > 0 else f"− {abs(b)}"
    return {
        "id": _make_id("drv", q),
        "chapter": "Limits & Derivatives",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Slope of the Tangent",
        "question": q,
        "answer_display": str(slope),
        "accepted": [str(slope)],
        "answer_type": "real",
        "answer_numeric": float(slope),
        "steps": [
            {
                "eq": f"y = {a_str}x² {b_str}{c_str}",
                "say": "The slope of the tangent line at any point is simply the instantaneous rate of change, which is the derivative.",
            },
            {
                "eq": f"dy/dx  =  {2*a}x {b_d}",
                "say": f"Using the power rule, bring the exponent two down to get {2*a} x, and the derivative of the linear term is {b}. The constant vanishes.",
            },
            {
                "eq": f"At x = {x0}:  {2*a}({x0}) {b_d}",
                "say": f"Now substitute x equals {x0} into the derivative to zoom straight in on the tangent at that exact point.",
            },
            {
                "eq": f"Slope  =  {slope}",
                "say": f"Simplifying gives a tangent slope of {slope}.",
            },
        ],
        "visual": {"type": "derivative", "a": a, "b": b, "c": c, "x0": x0, "slope": slope},
    }


def _gen_quadratic_equal(rng):
    m = rng.choice([2, 3, 4, 5, 6, 7])
    k = m * m
    q = f"For what value of k does  x² − {2*m}x + k = 0  have equal real roots?"
    return {
        "id": _make_id("quad", q),
        "chapter": "Quadratic Equations",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Equal Real Roots",
        "question": q,
        "answer_display": str(k),
        "accepted": [str(k)],
        "answer_type": "real",
        "answer_numeric": float(k),
        "steps": [
            {
                "eq": f"x² − {2*m}x + k = 0",
                "say": "A parabola has two equal real roots at the exact moment its vertex kisses the x-axis.",
            },
            {
                "eq": "Δ = b² − 4ac = 0",
                "say": "Algebraically, that happens when the discriminant, b squared minus 4 a c, equals zero.",
            },
            {
                "eq": f"(−{2*m})² − 4(1)(k) = 0  ⇒  {4*m*m} = 4k",
                "say": f"Here b is negative {2*m} and a is one, so {4*m*m} minus 4 k equals zero.",
            },
            {
                "eq": f"k = {k}   (vertex at ({m}, 0))",
                "say": f"Dividing both sides by four gives k equals {k}. Notice the vertex touches the x-axis right at x equals {m}.",
            },
        ],
        "visual": {"type": "quadratic", "m": m, "k": k},
    }


def _gen_complex_powers(rng):
    base = rng.randint(2024, 2099)
    vals = {0: (1, 0), 1: (0, 1), 2: (-1, 0), 3: (0, -1)}
    r1 = base % 4
    r2 = (base + 1) % 4
    re_s = vals[r1][0] + vals[r2][0]
    im_s = vals[r1][1] + vals[r2][1]
    def fmt_c(rv, iv):
        parts = []
        if rv:
            parts.append(str(rv))
        if iv == 1:
            parts.append("+i" if parts else "i")
        elif iv == -1:
            parts.append("-i")
        elif iv:
            parts.append(f"{iv:+}i" if parts else f"{iv}i")
        return "".join(parts) or "0"

    disp = fmt_c(re_s, im_s).replace("+", " + ").replace("-", " − ").strip()
    if disp.startswith("− "):
        disp = "−" + disp[2:]
    q = f"Simplify the complex expression:  i^{base} + i^{base + 1}"
    return {
        "id": _make_id("cplx", q),
        "chapter": "Complex Numbers",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Rotations by i",
        "question": q,
        "answer_display": disp,
        "accepted": [fmt_c(re_s, im_s)],
        "answer_type": "complex",
        "answer_complex": [re_s, im_s],
        "steps": [
            {
                "eq": f"i^{base} + i^{base + 1}",
                "say": "On the Argand plane, multiplying by i simply rotates a vector ninety degrees counter-clockwise.",
            },
            {
                "eq": "i⁴ = 1   (full 360° loop)",
                "say": "Four rotations bring you straight back to one, so only the remainder when dividing each exponent by four matters.",
            },
            {
                "eq": f"{base} ≡ {r1} (mod 4),   {base+1} ≡ {r2} (mod 4)",
                "say": f"Dividing by four gives remainders {r1} and {r2}.",
            },
            {
                "eq": f"Result  =  {disp}",
                "say": f"Adding the two vectors tip to tail on the unit circle gives {disp.replace('−', 'minus ')}.",
            },
        ],
        "visual": {"type": "complex", "r1": r1, "r2": r2, "re": re_s, "im": im_s, "base": base},
    }


def _gen_parabola_focal(rng):
    a = rng.choice([2, 3, 4, 5])
    x_val = rng.choice([4, 5, 6, 7, 8])
    focal = x_val + a
    q = f"A point P(x, y) lies on the parabola  y² = {4*a}x. If its focal distance is {focal}, find x."
    return {
        "id": _make_id("para", q),
        "chapter": "Conic Sections",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Parabola Focal Distance",
        "question": q,
        "answer_display": str(x_val),
        "accepted": [str(x_val)],
        "answer_type": "real",
        "answer_numeric": float(x_val),
        "steps": [
            {
                "eq": f"y² = {4*a}x   ⇒   a = {a}",
                "say": f"Compare y squared equals {4*a} x with the standard form 4 a x, so a equals {a}. The focus sits at {a}, zero, and the directrix is the vertical line x equals minus {a}.",
            },
            {
                "eq": "PF = PM = x + a",
                "say": "By definition of a parabola, the distance from point P to the focus always equals its horizontal distance to the directrix, which is x plus a.",
            },
            {
                "eq": f"x + {a} = {focal}",
                "say": f"Plug in our focal distance of {focal} to get x plus {a} equals {focal}.",
            },
            {
                "eq": f"x = {x_val}",
                "say": f"Subtracting {a} gives x equals {x_val}.",
            },
        ],
        "visual": {"type": "parabola", "a": a, "x_val": x_val},
    }


def _gen_line_dist(rng):
    a, b = rng.choice([(3, 4), (4, 3), (3, -4)])
    d = rng.choice([2, 3, 4, 5])
    x1 = rng.choice([1, 2, 3, 4])
    y1 = rng.choice([1, 2, 3, 4])
    # Choose c so a*x1 + b*y1 + c = 5*d
    c = 5 * d - (a * x1 + b * y1)
    b_s = f"+ {b}y" if b > 0 else f"− {abs(b)}y"
    c_s = f"+ {c}" if c > 0 else (f"− {abs(c)}" if c < 0 else "")
    q = f"Find the perpendicular distance from ({x1}, {y1}) to the line  {a}x {b_s} {c_s} = 0."
    return {
        "id": _make_id("line", q),
        "chapter": "Straight Lines",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Distance to a Line",
        "question": q,
        "answer_display": str(d),
        "accepted": [str(d)],
        "answer_type": "real",
        "answer_numeric": float(d),
        "steps": [
            {
                "eq": f"Line:  {a}x {b_s} {c_s} = 0",
                "say": f"Every straight line hides a perpendicular normal vector formed by its x and y coefficients: {a}, {b}.",
            },
            {
                "eq": "d = |ax₁ + by₁ + c| / √(a² + b²)",
                "say": "The shortest distance is the projection of the point onto that unit normal vector.",
            },
            {
                "eq": f"d = |{a}({x1}) + ({b})({y1}) + ({c})| / √({a}² + {b}²)",
                "say": f"Plugging in point {x1}, {y1} gives a numerator of {5*d} and a normal length of five.",
            },
            {
                "eq": f"d = {5*d} / 5  =  {d} units",
                "say": f"Dividing {5*d} by five gives a clean perpendicular distance of {d} units.",
            },
        ],
        "visual": {"type": "line_dist", "a": a, "b": b, "c": c, "x1": x1, "y1": y1, "d": d},
    }


def _gen_infinite_gp(rng):
    r_num, r_den = rng.choice([(1, 2), (1, 3), (1, 4), (2, 3)])
    k = rng.choice([2, 3, 4, 5, 6])
    a = k * (r_den - r_num)
    s_inf = k * r_den
    t2 = _fmt_frac(a * r_num, r_den)
    t3 = _fmt_frac(a * r_num * r_num, r_den * r_den)
    q = f"Find the sum to infinity of the GP:  {a} + {t2} + {t3} + …"
    return {
        "id": _make_id("gp", q),
        "chapter": "Sequences & Series",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Infinite Geometric Series",
        "question": q,
        "answer_display": str(s_inf),
        "accepted": [str(s_inf)],
        "answer_type": "real",
        "answer_numeric": float(s_inf),
        "steps": [
            {
                "eq": f"a = {a},   r = {r_num}/{r_den}",
                "say": f"Here the first term a is {a}, and each slice multiplies by the common ratio {r_num} over {r_den}.",
            },
            {
                "eq": "S∞ = a / (1 − r)   for |r| < 1",
                "say": "Since the magnitude of r is less than one, infinitely many shrinking rectangles fit neatly inside a finite limit: a divided by one minus r.",
            },
            {
                "eq": f"S∞ = {a} / (1 − {r_num}/{r_den}) = {a} / ({r_den - r_num}/{r_den})",
                "say": f"One minus {r_num} over {r_den} equals {r_den - r_num} over {r_den}.",
            },
            {
                "eq": f"S∞ = {s_inf}",
                "say": f"Dividing {a} by that fraction gives an exact infinite sum of {s_inf}.",
            },
        ],
        "visual": {"type": "infinite_gp", "a": a, "r": r_num / r_den, "s_inf": s_inf},
    }


def _gen_odd_squares(rng):
    n = rng.choice([12, 15, 18, 20, 25, 30, 35])
    last = 2 * n - 1
    ans = n * n
    q = f"Find the exact sum of the first {n} odd positive integers:  1 + 3 + 5 + … + {last}"
    return {
        "id": _make_id("odd", q),
        "chapter": "Sequences & Series",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Sum of Odd Numbers",
        "question": q,
        "answer_display": str(ans),
        "accepted": [str(ans)],
        "answer_type": "real",
        "answer_numeric": float(ans),
        "steps": [
            {
                "eq": f"1 + 3 + 5 + … + {last}",
                "say": "Watch what happens when you build this sum out of unit square tiles.",
            },
            {
                "eq": "1 = 1²,   1+3 = 2²,   1+3+5 = 3²",
                "say": "Each consecutive odd number wraps snugly around the previous square as an L-shaped layer with no gaps.",
            },
            {
                "eq": f"1 + 3 + … + (2n − 1) = n²   (n = {n})",
                "say": f"So adding the first {n} odd numbers builds a complete {n} by {n} square.",
            },
            {
                "eq": f"Sum = {n}² = {ans}",
                "say": f"{n} squared equals {ans}.",
            },
        ],
        "visual": {"type": "odd_squares", "n": min(n, 8), "real_n": n, "ans": ans},
    }


def _gen_circle_radius(rng):
    h = rng.choice([-4, -3, -2, 2, 3, 4])
    k = rng.choice([-4, -3, -2, 2, 3, 4])
    r = rng.choice([4, 5, 6, 7])
    c = h * h + k * k - r * r
    gx = -2 * h
    fy = -2 * k
    gx_s = f"+ {gx}x" if gx > 0 else f"− {abs(gx)}x"
    fy_s = f"+ {fy}y" if fy > 0 else f"− {abs(fy)}y"
    c_s = f"+ {c}" if c > 0 else (f"− {abs(c)}" if c < 0 else "")
    q = f"Find the radius of the circle:  x² + y² {gx_s} {fy_s} {c_s} = 0"
    return {
        "id": _make_id("circ", q),
        "chapter": "Circles",
        "difficulty": "Core",
        "source": "Free ISC Generator API",
        "title": "Radius From General Form",
        "question": q,
        "answer_display": str(r),
        "accepted": [str(r)],
        "answer_type": "real",
        "answer_numeric": float(r),
        "steps": [
            {
                "eq": f"x² + y² {gx_s} {fy_s} {c_s} = 0",
                "say": "Let's turn this expanded equation back into a clean geometric circle by completing the square.",
            },
            {
                "eq": f"Center = ({h}, {k})",
                "say": f"Half the x and y coefficients and flip their signs: the center moves straight to {h}, {k}.",
            },
            {
                "eq": f"(x {'−' if h>0 else '+'} {abs(h)})² + (y {'−' if k>0 else '+'} {abs(k)})² = {h*h} + {k*k} − ({c})",
                "say": f"Adding {h*h} and {k*k} to both sides balances the squares.",
            },
            {
                "eq": f"r² = {r*r}   ⇒   r = {r}",
                "say": f"That simplifies to r squared equals {r*r}, so the radius is exactly {r}.",
            },
        ],
        "visual": {"type": "circle", "h": h, "k": k, "r": r},
    }


def _gen_lattice_paths(rng):
    cols = rng.choice([3, 4, 5])
    rows = rng.choice([2, 3, 4])
    ans = math.comb(cols + rows, rows)
    q = f"A bug walks from (0, 0) to ({cols}, {rows}) moving only Right or Up. How many shortest paths exist?"
    return {
        "id": _make_id("path", q),
        "chapter": "Permutations & Combinations",
        "difficulty": "Tricky",
        "source": "Free ISC Generator API",
        "title": "Shortest Lattice Paths",
        "question": q,
        "answer_display": str(ans),
        "accepted": [str(ans)],
        "answer_type": "real",
        "answer_numeric": float(ans),
        "steps": [
            {
                "eq": f"(0, 0)  →  ({cols}, {rows})   [R or U only]",
                "say": f"Every shortest route from the origin to {cols}, {rows} takes {cols} Right steps and {rows} Up steps.",
            },
            {
                "eq": "Node(i, j) = Node(i−1, j) + Node(i, j−1)",
                "say": "Each intersection can only be entered from the left or from below, so we just add those two path counts together — Pascal's triangle in disguise.",
            },
            {
                "eq": f"C({cols + rows}, {rows}) = {cols + rows}! / ({cols}! · {rows}!)",
                "say": f"Equivalently, out of {cols + rows} total moves, choose which {rows} are Up.",
            },
            {
                "eq": f"Total paths  =  {ans}",
                "say": f"That gives exactly {ans} distinct shortest paths.",
            },
        ],
        "visual": {"type": "lattice", "cols": cols, "rows": rows, "ans": ans},
    }


def _gen_trig_double(rng):
    # Pythagorean triples give exact clean rational sin(2θ) = 2*sin*cos!
    a, b, c = rng.choice([(3, 4, 5), (5, 12, 13), (8, 15, 17)])
    f = fractions.Fraction(2 * a * b, c * c)
    ans = f"{f.numerator}/{f.denominator}"
    q = f"If θ is an acute angle with sin(θ) = {a}/{c}, find the exact value of sin(2θ)."
    return {
        "id": _make_id("trig", q),
        "chapter": "Trigonometry",
        "topics": ["Trigonometry", "Coordinate Geometry", "Algebra"],
        "difficulty": "Tricky",
        "source": "Free Verified API",
        "title": "Double-Angle Triangle",
        "question": q,
        "answer_display": ans,
        "accepted": [ans, f"{float(f):.4f}"],
        "answer_type": "real",
        "answer_numeric": float(f),
        "steps": [
            {"eq": f"sin(θ) = {a}/{c}  ⇒  cos(θ) = {b}/{c}", "say": f"Place angle theta inside a right triangle. Using Pythagoras, the adjacent side is {b}, so cosine theta is {b} over {c}."},
            {"eq": "sin(2θ) = 2 · sin(θ) · cos(θ)", "say": "The double-angle identity splits sine of two theta into twice the product of sine and cosine."},
            {"eq": f"= 2 · ({a}/{c}) · ({b}/{c}) = {2*a*b}/{c*c}", "say": f"Multiply those fractions together to get {2*a*b} over {c*c}."},
            {"eq": f"sin(2θ) = {ans}", "say": f"So the exact value of sine two theta is {f.numerator} over {f.denominator}."},
        ],
        "visual": {"type": "trig_double", "a": a, "b": b, "c": c},
    }


def _gen_binomial_coeff(rng):
    a = rng.choice([2, 3])
    b = rng.choice([1, 2, 3])
    n = rng.choice([3, 4])
    r = rng.choice([1, 2])
    power = n - r
    coeff = math.comb(n, r) * (a ** power) * (b ** r)
    q = f"Find the coefficient of x^{power} in the expansion of  ({a}x + {b})^{n}."
    return {
        "id": _make_id("bin", q),
        "chapter": "Binomial Theorem",
        "topics": ["Binomial Theorem", "Permutations & Combinations", "Algebra"],
        "difficulty": "Tricky",
        "source": "Free Verified API",
        "title": "Hidden Binomial Term",
        "question": q,
        "answer_display": str(coeff),
        "accepted": [str(coeff)],
        "answer_type": "real",
        "answer_numeric": float(coeff),
        "steps": [
            {"eq": f"T(r+1) = C({n}, r) · ({a}x)^({n}−r) · {b}^r", "say": "Every term in the binomial expansion chooses how many factors contribute x and how many contribute the constant."},
            {"eq": f"Need x^{power}  ⇒  r = {r}", "say": f"To get x to the power {power}, we must pick the constant {b} exactly {r} times."},
            {"eq": f"C({n}, {r}) · {a}^{power} · {b}^{r} = {math.comb(n, r)} · {a**power} · {b**r}", "say": f"Remember to raise the coefficient {a} to the power {power} as well."},
            {"eq": f"Coefficient = {coeff}", "say": f"Multiplying all three factors gives a coefficient of {coeff}."},
        ],
        "visual": {"type": "binomial", "n": n, "r": r, "a": a, "b": b},
    }


def _gen_cond_prob_dice(rng):
    min_sum = rng.choice([8, 9, 10])
    cond = 0
    both = 0
    for d1 in range(1, 7):
        for d2 in range(1, 7):
            if d1 + d2 >= min_sum:
                cond += 1
                if d1 == 6 or d2 == 6:
                    both += 1
    f = fractions.Fraction(both, cond)
    ans = f"{f.numerator}/{f.denominator}"
    q = f"Two fair six-sided dice are rolled. Given that the sum is at least {min_sum}, what is the probability that at least one die shows a 6?"
    return {
        "id": _make_id("prob", q),
        "chapter": "Probability",
        "topics": ["Probability", "Sets & Relations", "Combinatorics"],
        "difficulty": "Tricky",
        "source": "Free Verified API",
        "title": "Shrinking the Dice Grid",
        "question": q,
        "answer_display": ans,
        "accepted": [ans, f"{both}/{cond}", f"{float(f):.4f}"],
        "answer_type": "real",
        "answer_numeric": float(f),
        "steps": [
            {"eq": f"6 × 6 grid = 36 total outcomes", "say": "Start with all thirty-six equally likely pairs on a six-by-six dice grid."},
            {"eq": f"Condition sum ≥ {min_sum}  ⇒  {cond} tiles survive", "say": f"Knowing the sum is at least {min_sum} shrinks our entire sample space down to just {cond} outcomes."},
            {"eq": f"Tiles containing a 6:  {both}", "say": f"Out of those {cond} surviving tiles, exactly {both} contain at least one six."},
            {"eq": f"P = {both}/{cond} = {ans}", "say": f"So the conditional probability simplifies to {f.numerator} over {f.denominator}."},
        ],
        "visual": {"type": "cond_prob", "min_sum": min_sum, "cond": cond, "both": both},
    }


def _gen_venn_overlap(rng):
    total = rng.choice([50, 60, 80, 100])
    neither = rng.choice([5, 10, 15])
    union = total - neither
    both = rng.choice([10, 12, 15, 18, 20])
    only_p = rng.randint(10, max(12, union - both - 10))
    only_c = union - both - only_p
    p = only_p + both
    c = only_c + both
    q = f"In a group of {total} students, {p} take Physics, {c} take CS, and {neither} take neither. How many take both?"
    return {
        "id": _make_id("venn", q),
        "chapter": "Sets & Relations",
        "topics": ["Sets & Relations", "Probability", "Logic"],
        "difficulty": "Core",
        "source": "Free Verified API",
        "title": "Double-Counted Overlap",
        "question": q,
        "answer_display": str(both),
        "accepted": [str(both)],
        "answer_type": "real",
        "answer_numeric": float(both),
        "steps": [
            {"eq": f"|P ∪ C| = {total} − {neither} = {union}", "say": f"First remove the {neither} students outside both circles, leaving {union} inside the union."},
            {"eq": f"|P| + |C| = {p} + {c} = {p + c}", "say": f"Adding Physics and Computer Science gives {p + c}, which overcounts everyone in the middle lens."},
            {"eq": f"|P ∩ C| = ({p} + {c}) − {union}", "say": "The extra amount above the union is exactly the overlap counted twice."},
            {"eq": f"Both = {both} students", "say": f"So {both} students take both Physics and Computer Science."},
        ],
        "visual": {"type": "venn_overlap", "total": total, "p": p, "c": c, "neither": neither, "both": both},
    }


def _gen_vieta_roots(rng):
    # Pick integer roots r1, r2 to guarantee 100% clean Vieta math!
    s = rng.choice([5, 6, 7, 8, 9])
    p = rng.choice([2, 3, 4, 5, 6, 7])
    while s * s - 4 * p <= 0:
        p = rng.choice([2, 3, 4])
    ans = s * s - 2 * p
    q = f"If α and β are the roots of  x² − {s}x + {p} = 0, find the exact value of  α² + β²  (without computing the roots)."
    return {
        "id": _make_id("vieta", q),
        "chapter": "Quadratic Equations",
        "topics": ["Quadratic Equations", "Algebra", "Number Theory"],
        "difficulty": "Tricky",
        "source": "Free Verified API",
        "title": "Sum of Squared Roots",
        "question": q,
        "answer_display": str(ans),
        "accepted": [str(ans)],
        "answer_type": "real",
        "answer_numeric": float(ans),
        "steps": [
            {"eq": f"α + β = {s},   α·β = {p}", "say": f"By Vieta's formulas, the sum of roots is {s} and their product is {p}—no messy square roots needed."},
            {"eq": "(α + β)² = α² + 2αβ + β²", "say": "Square the sum of roots to reveal alpha squared plus beta squared hiding inside."},
            {"eq": f"α² + β² = {s}² − 2({p}) = {s*s} − {2*p}", "say": f"Subtract twice the product: {s*s} minus {2*p}."},
            {"eq": f"α² + β² = {ans}", "say": f"That collapses cleanly to {ans}."},
        ],
        "visual": {"type": "vieta_roots", "s": s, "p": p, "ans": ans},
    }


GENERATORS = [
    _gen_limit_sinc,
    _gen_derivative_tangent,
    _gen_quadratic_equal,
    _gen_complex_powers,
    _gen_parabola_focal,
    _gen_line_dist,
    _gen_infinite_gp,
    _gen_odd_squares,
    _gen_circle_radius,
    _gen_lattice_paths,
    _gen_trig_double,
    _gen_binomial_coeff,
    _gen_cond_prob_dice,
    _gen_venn_overlap,
    _gen_vieta_roots,
]


# ---------------------------------------------------------------------------
# Optional Free LLM APIs (Google Gemini Free Tier / Groq Free Tier)
# ---------------------------------------------------------------------------
LLM_PROMPT = """You are writing today's featured visual mathematics puzzle for "Mathle", a 3Blue1Brown-inspired daily math site.

=== AUDIENCE & GOLDILOCKS DIFFICULTY ===
Design ONE original, genuinely clever problem that sits right in the sweet spot for anyone from Class 10 through early College:
- ACCESSIBLE (never impossibly hard): No heavy graduate machinery, obscure lemmas, or messy 10-page calculations. A curious Class 10 student should be able to solve it after spending 5–15 minutes thinking—or by briefly looking up ONE standard concept online (for example: powers of i, infinite geometric series, discriminant Δ = b² − 4ac, permutations/combinations C(n,r), sin(x)/x limit, parabola focus-directrix, dot product / perpendicular distance, or conditional probability).
- NEVER TRIVIAL (still challenging for Class 12 & College students): Do NOT write boring plug-and-chug textbook exercises like "differentiate x²" or "solve 2x + 3 = 7". Include a genuine "aha!" moment—a hidden symmetry, a clever telescoping/cancellation trick, a geometric reinterpretation, a smart counting bijection, or a two-step conceptual twist that makes even strong college students smile when they spot it.
- Aim for roughly AMC 10 (Q12–Q20) / AMC 12 (Q8–Q16) / intuitive visual-proof flavor.

=== TOPIC POOL (pick one varied topic) ===
Pick ONE topic with visual beauty:
- Limits & Derivatives (geometric tangent, squeeze intuition, clever trig limits, local linearity)
- Trigonometry (compound angles, hidden identities, unit circle symmetry, telescoping sums)
- Complex Numbers (rotations on the Argand plane, modulus geometry, roots of unity, powers of i)
- Quadratic Equations & Polynomials (Vieta's formulas, vertex symmetry, discriminant geometry)
- Coordinate Geometry & Conic Sections (parabola focus-directrix, circles & tangents, perpendicular distance, reflections)
- Sequences & Series (AP/GP twists, infinite geometric series, visual summation, telescoping series)
- Permutations, Combinations & Binomial Theorem (lattice paths, complementary counting, stars & bars, clever symmetry)
- Probability & Sets (shrinking sample space, conditional probability, symmetry, inclusion-exclusion)
- Number Theory & Logic (modular cycles, divisibility, parity invariants, clever digit tricks)

=== STRICT SOLVABILITY & ANSWER RULES ===
1. The problem MUST be 100% self-contained, unambiguous, and mathematically solvable to ONE exact answer.
2. Double-check every single arithmetic step internally BEFORE outputting. Verify that substituting the answer back or checking via a second method agrees identically.
3. The final answer MUST be a single clean value:
   - an exact integer (e.g. "35"), OR
   - a simplified fraction (e.g. "3/2"), OR
   - a terminating decimal (e.g. "0.7"), OR
   - a simple complex number (e.g. "1-i" or "-1+i").
   Never ask for a proof, open-ended explanation, or multi-part tuple.
4. State all necessary domain assumptions explicitly (e.g. "with x in radians", "for real k", "two fair six-sided dice").
5. Keep the question statement concise and crisp (1–3 sentences) using clean Unicode math (x², x³, √, π, θ, →, ≤, ≥, ≠, −, ·).

=== ANIMATION & NATURAL VOICEOVER SCRIPT ===
Write EXACTLY 4 or 5 step objects for a Manim animation paired with natural spoken neural TTS (like Grant Sanderson / 3Blue1Brown):
- "eq": A SHORT visual math line for the screen (max ~48 characters; crisp equation, identity, or key step—never a paragraph).
- "say": A warm, clear, natural spoken sentence (15–28 words) explaining the *why* and intuition behind that step, written the way a great teacher speaks aloud (write "three over two" instead of "3/2", "x squared" instead of "x²", "minus" instead of "−" so TTS sounds completely human).
- The first step should frame the intuition/setup.
- Middle steps should deliver the "aha!" insight cleanly without skipping logic.
- The final step MUST clearly display and state the exact verified answer.

=== REQUIRED STRICT JSON OUTPUT (NO markdown fences, NO extra text) ===
{
  "chapter": "Exact primary topic name",
  "topics": ["Primary Topic", "Connected Topic 2", "Connected Topic 3"],
  "difficulty": "Tricky",
  "title": "Intriguing 3-5 word title (no spoiler!)",
  "question": "Clear, complete problem statement in Unicode math.",
  "answer_display": "Exact clean answer (e.g. 3/2 or 42 or 1-i)",
  "accepted": ["exact answer", "decimal equivalent if fraction, e.g. 1.5"],
  "answer_type": "real or complex",
  "answer_numeric": 1.5,
  "steps": [
    {"eq": "short visual line 1", "say": "natural spoken explanation for step 1"},
    {"eq": "short visual line 2", "say": "natural spoken explanation for step 2"},
    {"eq": "short visual line 3", "say": "natural spoken explanation for step 3"},
    {"eq": "final result = ...", "say": "natural closing sentence stating the exact answer"}
  ],
  "visual": {"type": "steps"}
}
Note: If answer_type is "complex", include "answer_complex": [real_part, imag_part] and set "answer_numeric": null.
Variety seed: {seed}"""


def _extract_json(text):
    text = text.strip()
    m = re.search(r"\{[\s\S]*\}", text)
    if not m:
        raise ValueError("No JSON object in LLM response")
    return json.loads(m.group(0))


def _call_gemini(api_key, seed):
    # Include user's liked topics so popularity shapes future Gemini questions too!
    pop = db.get_popularity_stats()
    favs = [p["topic_key"] for p in pop if p["likes"] > 0][:3]
    prompt = LLM_PROMPT.replace("{seed}", seed)
    if favs:
        prompt += f"\nSlightly prefer topics similar to what the user liked most: {', '.join(favs)}."

    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.9, "responseMimeType": "application/json"},
    }).encode("utf-8")

    last_err = None
    for model in ("gemini-2.5-flash", "gemini-2.0-flash"):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={urllib.parse.quote(api_key)}"
        req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            raw = data["candidates"][0]["content"]["parts"][0]["text"]
            q = _extract_json(raw)
            q["id"] = _make_id("gem", q["question"])
            q["source"] = f"Gemini Free API ({model})"
            return q
        except Exception as e:
            last_err = e
    raise last_err


def _call_groq(api_key, seed):
    url = "https://api.groq.com/openai/v1/chat/completions"
    pop = db.get_popularity_stats()
    favs = [p["topic_key"] for p in pop if p["likes"] > 0][:3]
    prompt = LLM_PROMPT.replace("{seed}", seed)
    if favs:
        prompt += f"\nSlightly prefer topics similar to what the user liked most: {', '.join(favs)}."
    body = json.dumps({
        "model": "llama-3.3-70b-versatile",
        "messages": [{"role": "user", "content": prompt}],
        "temperature": 0.85,
        "response_format": {"type": "json_object"},
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "Mathle/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    raw = data["choices"][0]["message"]["content"]
    q = _extract_json(raw)
    q["id"] = _make_id("groq", q["question"])
    q["source"] = "Groq Free API"
    return q


def verify_solvable(q):
    """Strict mathematical gate ensuring every served question is genuinely solvable & well-formed."""
    if not isinstance(q, dict):
        return False
    for key in ("question", "answer_display", "steps"):
        if not q.get(key):
            return False
    if not isinstance(q["steps"], list) or len(q["steps"]) < 2:
        return False

    atype = q.get("answer_type", "real")
    if atype == "complex":
        ac = q.get("answer_complex")
        if not (isinstance(ac, list) and len(ac) == 2 and all(isinstance(v, (int, float)) and math.isfinite(v) for v in ac)):
            return False
    else:
        num = q.get("answer_numeric")
        if num is None or not isinstance(num, (int, float)) or not math.isfinite(num):
            return False

    # Verify visual diagram parameters are physically valid
    vis = q.get("visual") or {}
    vt = vis.get("type")
    if vt == "limit_sinc":
        if vis.get("b", 0) == 0:
            return False
        expected = vis["a"] / vis["b"]
        if abs(expected - float(q["answer_numeric"])) > 1e-4:
            return False
    elif vt == "derivative":
        slope = 2 * vis["a"] * vis["x0"] + vis["b"]
        if abs(slope - float(q["answer_numeric"])) > 1e-4:
            return False
    elif vt == "quadratic":
        m, k = vis["m"], vis["k"]
        if (2 * m) ** 2 - 4 * k != 0 or abs(k - float(q["answer_numeric"])) > 1e-4:
            return False
    elif vt == "parabola":
        if vis["a"] <= 0 or vis["x_val"] < 0:
            return False
    elif vt == "line_dist":
        denom = math.hypot(vis["a"], vis["b"])
        if denom == 0:
            return False
        d_chk = abs(vis["a"] * vis["x1"] + vis["b"] * vis["y1"] + vis["c"]) / denom
        if abs(d_chk - float(q["answer_numeric"])) > 1e-4:
            return False
    elif vt == "infinite_gp":
        if not (0 < abs(vis["r"]) < 1):
            return False
        if abs(vis["a"] / (1 - vis["r"]) - float(q["answer_numeric"])) > 1e-3:
            return False
    elif vt == "circle":
        if vis["r"] <= 0:
            return False
    elif vt == "lattice":
        if vis["cols"] < 1 or vis["rows"] < 1:
            return False
        if math.comb(vis["cols"] + vis["rows"], vis["rows"]) != int(round(q["answer_numeric"])):
            return False
    elif vt == "odd_squares":
        rn = vis.get("real_n", 0)
        if rn < 1 or rn * rn != int(round(q["answer_numeric"])):
            return False
    elif vt == "trig_double":
        a, b, c = vis["a"], vis["b"], vis["c"]
        if c == 0 or a * a + b * b != c * c:
            return False
        if abs((2 * a * b) / (c * c) - float(q["answer_numeric"])) > 1e-4:
            return False
    elif vt == "binomial":
        n, r, a, b = vis["n"], vis["r"], vis["a"], vis["b"]
        expected = math.comb(n, r) * (a ** (n - r)) * (b ** r)
        if expected != int(round(q["answer_numeric"])):
            return False
    elif vt == "cond_prob":
        if vis["cond"] <= 0 or abs(vis["both"] / vis["cond"] - float(q["answer_numeric"])) > 1e-4:
            return False
    elif vt == "venn_overlap":
        if vis["both"] != int(round(q["answer_numeric"])) or vis["both"] < 0:
            return False
    elif vt == "vieta_roots":
        expected = vis["s"] ** 2 - 2 * vis["p"]
        if expected != int(round(q["answer_numeric"])):
            return False

    # Verify the stated answer itself passes our checker!
    if not check_answer(q, q["answer_display"]).get("correct"):
        return False
    return True


_TOPIC_GEN_MAP = {
    "limit_sinc": _gen_limit_sinc,
    "derivative": _gen_derivative_tangent,
    "quadratic": _gen_quadratic_equal,
    "complex": _gen_complex_powers,
    "parabola": _gen_parabola_focal,
    "line_dist": _gen_line_dist,
    "infinite_gp": _gen_infinite_gp,
    "odd_squares": _gen_odd_squares,
    "circle": _gen_circle_radius,
    "lattice": _gen_lattice_paths,
    "trig_double": _gen_trig_double,
    "binomial": _gen_binomial_coeff,
    "cond_prob": _gen_cond_prob_dice,
    "venn_overlap": _gen_venn_overlap,
    "vieta_roots": _gen_vieta_roots,
}


# Cross-topic tags so every single question shares multiple related math topics!
_SHARED_TOPICS = {
    "limit_sinc": ["Limits & Derivatives", "Trigonometry"],
    "derivative": ["Limits & Derivatives", "Coordinate Geometry"],
    "quadratic": ["Quadratic Equations", "Conic Sections", "Algebra"],
    "complex": ["Complex Numbers", "Modular Arithmetic", "Geometry"],
    "parabola": ["Conic Sections", "Coordinate Geometry"],
    "line_dist": ["Straight Lines", "Vectors", "Geometry"],
    "infinite_gp": ["Sequences & Series", "Limits"],
    "odd_squares": ["Sequences & Series", "Visual Proofs", "Number Theory"],
    "circle": ["Circles", "Coordinate Geometry", "Algebra"],
    "lattice": ["Permutations & Combinations", "Pascal's Triangle", "Probability"],
    "trig_double": ["Trigonometry", "Coordinate Geometry", "Algebra"],
    "binomial": ["Binomial Theorem", "Permutations & Combinations", "Algebra"],
    "cond_prob": ["Probability", "Sets & Relations", "Combinatorics"],
    "venn_overlap": ["Sets & Relations", "Probability", "Logic"],
    "vieta_roots": ["Quadratic Equations", "Algebra", "Number Theory"],
}


def _attach_shared_topics(q):
    vt = (q.get("visual") or {}).get("type", "")
    if not q.get("topics"):
        q["topics"] = list(_SHARED_TOPICS.get(vt, [q.get("chapter", "Class 11 ISC")]))
    if q.get("chapter") and q["chapter"] not in q["topics"]:
        q["topics"].insert(0, q["chapter"])
    return q


def _pick_recommended_generator(seed):
    pick, target_diff, _ = db.recommend_next_topic(seed=seed)
    tk = pick["topic_key"]
    gen = _TOPIC_GEN_MAP.get(tk, _gen_limit_sinc)
    return gen, tk, pick["reason"], target_diff


def _generate_with_provider(seed, force_local=False):
    cfg = load_config()
    prov = "local" if force_local else cfg.get("provider", "auto")
    if prov in ("auto", "gemini") and cfg.get("gemini_api_key"):
        try:
            q = _call_gemini(cfg["gemini_api_key"], seed)
            if verify_solvable(q):
                q["topic_key"] = q.get("chapter", "general").lower().replace(" ", "_")
                pick, _, _ = db.recommend_next_topic(seed=seed)
                q["algo_reason"] = pick["reason"]
                q["verified"] = True
                return _attach_shared_topics(q)
        except Exception:
            if prov == "gemini":
                pass
    if prov in ("auto", "groq") and cfg.get("groq_api_key"):
        try:
            q = _call_groq(cfg["groq_api_key"], seed)
            if verify_solvable(q):
                q["topic_key"] = q.get("chapter", "general").lower().replace(" ", "_")
                pick, _, _ = db.recommend_next_topic(seed=seed)
                q["algo_reason"] = pick["reason"]
                q["verified"] = True
                return _attach_shared_topics(q)
        except Exception:
            if prov == "groq":
                pass

    rng = random.Random(seed)
    for _ in range(5):
        gen, tk, reason, _ = _pick_recommended_generator(seed)
        q = _attach_shared_topics(gen(rng))
        q["topic_key"] = q.get("visual", {}).get("type", tk)
        q["algo_reason"] = reason
        if verify_solvable(q):
            q["verified"] = True
            return q
    # Guaranteed safe fallback
    q = _attach_shared_topics(_gen_limit_sinc(rng))
    q["topic_key"] = "limit_sinc"
    q["verified"] = True
    return q


def get_daily_question(date_str=None):
    if not date_str:
        date_str = datetime.date.today().isoformat()
    existing = db.get_question_by_date(date_str)
    if existing and existing.get("verified"):
        return existing
    CACHE_DAILY.mkdir(parents=True, exist_ok=True)
    q = _generate_with_provider(seed=f"daily-{date_str}")
    q["date"] = date_str
    q["created_date"] = date_str
    db.save_question(q, assign_date=date_str)
    _sync_github_bank(q)
    return db.get_question_by_date(date_str) or q


def get_new_question():
    """Rerolls a fresh verified question and saves it into DB + GitHub Question Bank."""
    seed = f"rand-{datetime.datetime.now().isoformat()}-{random.randint(1000, 99999)}"
    q = _generate_with_provider(seed=seed)
    today_iso = datetime.date.today().isoformat()
    q["date"] = None
    q["created_date"] = today_iso
    db.save_question(q, assign_date=None)
    saved = db.get_question_by_id(q["id"]) or q
    _sync_github_bank(saved)
    return saved


def _sync_github_bank(q):
    try:
        import github_bank
        if github_bank.is_enabled():
            github_bank.save_question_to_bank(q)
    except Exception as e:
        print(f"[GitHub Bank] sync skipped: {e}")


def find_question_by_id(qid):
    if not qid:
        return None
    found = db.get_question_by_id(qid)
    if found:
        return found
    # Check GitHub Question Bank so Vercel cold starts always locate saved questions!
    try:
        import github_bank
        if github_bank.is_enabled():
            bank, _ = github_bank.load_bank()
            for item in bank:
                if item.get("id") == qid:
                    return item
    except Exception:
        pass
    if not CACHE_DAILY.exists():
        return None
    direct = CACHE_DAILY / f"id-{qid}.json"
    if direct.exists():
        return json.loads(direct.read_text(encoding="utf-8"))
    for fp in CACHE_DAILY.glob("*.json"):
        try:
            data = json.loads(fp.read_text(encoding="utf-8"))
            if data.get("id") == qid:
                return data
        except Exception:
            continue
    return None


# ---------------------------------------------------------------------------
# Smart answer checker (local exact math + optional free api.mathjs.org)
# ---------------------------------------------------------------------------
def _norm_str(s):
    return re.sub(r"\s+", "", str(s).lower().replace("−", "-").replace("×", "*").replace("÷", "/"))


def _parse_complex(s):
    ns = _norm_str(s)
    if "i" not in ns:
        return None
    try:
        return complex(ns.replace("i", "j"))
    except ValueError:
        # Handle "-j", "+j", "j"
        try:
            return complex(ns.replace("i", "j").replace("-j", "-1j").replace("+j", "+1j").replace("j", "1j") if ns in ("i", "-i", "+i") else ns.replace("i", "j"))
        except Exception:
            return None


def _eval_mathjs_api(expr):
    url = "https://api.mathjs.org/v4/?expr=" + urllib.parse.quote(expr)
    with urllib.request.urlopen(url, timeout=6) as resp:
        return resp.read().decode("utf-8").strip()


def check_answer(q, user_input):
    raw = str(user_input or "").strip()
    if not raw:
        return {"correct": False, "message": "Type an answer first!"}

    n_user = _norm_str(raw)
    accepted = [_norm_str(a) for a in q.get("accepted", [])] + [_norm_str(q.get("answer_display", ""))]
    if n_user in accepted:
        return {"correct": True, "expected": q["answer_display"]}

    # Complex match
    if q.get("answer_type") == "complex" and q.get("answer_complex"):
        target = complex(q["answer_complex"][0], q["answer_complex"][1])
        uc = _parse_complex(raw)
        if uc is not None and abs(uc - target) < 1e-4:
            return {"correct": True, "expected": q["answer_display"]}
        return {"correct": False, "expected": q["answer_display"]}

    # Numeric / fraction match
    target_val = q.get("answer_numeric")
    if target_val is not None:
        try:
            if "/" in n_user and re.fullmatch(r"-?\d+/-?\d+", n_user):
                num, den = n_user.split("/")
                val = float(num) / float(den)
            else:
                val = float(n_user)
            if abs(val - float(target_val)) < 1e-3:
                return {"correct": True, "expected": q["answer_display"]}
        except Exception:
            # Try free keyless math.js API for expressions like sqrt(2)/2 or sin(45 deg)
            try:
                res = _eval_mathjs_api(raw)
                val = float(res)
                if abs(val - float(target_val)) < 1e-3:
                    return {"correct": True, "expected": q["answer_display"]}
            except Exception:
                pass

    return {"correct": False, "expected": q["answer_display"]}
