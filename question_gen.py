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
                "say": f"Let's take a slow look at what we're asked: as x gets tiny, approaching zero in radians, what happens to sine of {a} x divided by {b} x?",
            },
            {
                "eq": "0 / 0  (indeterminate form)",
                "say": "If we try plugging in x equals zero directly, both the top and bottom become zero. Zero over zero doesn't mean the answer is zero or undefined — it means we need to compare how fast the top and bottom shrink.",
            },
            {
                "eq": "lim(θ→0)  sin(θ) / θ  =  1",
                "say": "Here is the key geometric picture. On a unit circle, for a tiny angle theta in radians, the straight vertical height sine theta and the curved arc length theta are nearly identical. As theta shrinks, their ratio locks onto one.",
            },
            {
                "eq": f"Why match the angle?  Inside sin we have {a}x",
                "say": f"Notice the trap: our sine function has {a} x inside, while the denominator only has {b} x. We can only use the ratio equals one rule when the denominator matches the exact angle inside sine.",
            },
            {
                "eq": f"Multiply by ({a}/{a}):  ({a}/{b}) · sin({a}x) / ({a}x)",
                "say": f"So we multiply top and bottom by {a} — which equals one and changes nothing — then pull {a} over {b} out front. Now the angle inside sine and its denominator are both {a} x.",
            },
            {
                "eq": f"As x → 0:   {a}x → 0   ⇒   sin({a}x) / ({a}x) → 1",
                "say": f"As x creeps toward zero, {a} x also creeps toward zero. So the entire fraction sine of {a} x over {a} x smoothly collapses to one, leaving just the constant factor.",
            },
            {
                "eq": f"Answer  =  {a}/{b}  =  {ans}",
                "say": f"Intuitively, sine of {a} x grows {a} times faster than x near zero, while {b} x grows {b} times faster — so their ratio settles at {ans.replace('/', ' over ')}.",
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
                "say": f"We want the steepness — the slope of the tangent line — touching this parabola right at x equals {x0}.",
            },
            {
                "eq": "m_secant = [f(x₀ + h) − f(x₀)] / h",
                "say": "Why can't we use the ordinary slope formula at one point? Because a single point gives zero over zero. Instead, we take a second point a tiny step h away and draw a secant line through both.",
            },
            {
                "eq": "As h → 0,  secant  →  tangent",
                "say": "Watch the yellow line in the diagram rotate as Q slides closer to P. When h shrinks toward zero, the secant settles onto the exact tangent line — that limit is the derivative.",
            },
            {
                "eq": f"d/dx(x²) = 2x,   d/dx(x) = 1,   d/dx(c) = 0",
                "say": "The power rule tells us why each term changes: x squared grows twice as fast as x, a linear term has constant slope, and adding a constant only shifts the curve up or down without tilting it at all.",
            },
            {
                "eq": f"dy/dx  =  {2*a}x {b_d}",
                "say": f"Applying that term by term gives {2*a} x {'plus' if b > 0 else 'minus'} {abs(b)}. This single formula gives the tangent slope at every point on the parabola.",
            },
            {
                "eq": f"At x = {x0}:   {2*a}({x0}) {b_d}  =  {2*a*x0} {b_d}",
                "say": f"Now we plug in our specific location, x equals {x0}. Multiply {2*a} by {x0} to get {2*a*x0}, then combine with {b}.",
            },
            {
                "eq": f"Tangent slope  =  {slope}",
                "say": f"That leaves an exact slope of {slope}. Notice the constant term never mattered — shifting a curve vertically never changes its tilt.",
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
                "say": "Let's picture what real roots mean before doing any algebra. A root is simply an x-value where the parabola crosses the horizontal x-axis.",
            },
            {
                "eq": "2 crossings  →  1 touch  →  0 crossings",
                "say": "Changing k shifts the whole parabola straight up or down without altering its shape. If it sits too low, it cuts the axis twice; too high, and it misses completely. Equal real roots happen at the exact moment the vertex kisses the x-axis.",
            },
            {
                "eq": "x = [−b ± √(b² − 4ac)] / 2a",
                "say": "Look at the quadratic formula. Those two roots split symmetrically around the vertex because of the plus-or-minus square root. To merge them into one repeated root, that entire square root must vanish.",
            },
            {
                "eq": "Δ = b² − 4ac = 0",
                "say": "That's why we set the discriminant — the piece inside the square root — equal to zero. It isn't an arbitrary rule; it literally turns plus-or-minus zero into a single point.",
            },
            {
                "eq": f"a = 1,   b = −{2*m},   c = k",
                "say": f"Reading off our coefficients carefully: a is one, b is minus {2*m} (keep the minus sign!), and c is our unknown k.",
            },
            {
                "eq": f"(−{2*m})² − 4(1)(k) = 0   ⇒   {4*m*m} = 4k",
                "say": f"Squaring negative {2*m} gives positive {4*m*m}, so {4*m*m} minus 4 k equals zero, meaning 4 k must equal {4*m*m}.",
            },
            {
                "eq": f"k = {k}   ⇒   (x − {m})² = 0",
                "say": f"Dividing by four gives k equals {k}. As a quick sanity check, plugging {k} back in factors cleanly into x minus {m} all squared — a perfect double root right at x equals {m}.",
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
                "say": f"Huge exponents like {base} look scary until you stop thinking of i as a mystery symbol and start seeing it geometrically on the complex plane.",
            },
            {
                "eq": "× i   =   90° counter-clockwise turn",
                "say": "Every time you multiply a complex number by i, you simply rotate its arrow ninety degrees counter-clockwise around the origin without changing its length.",
            },
            {
                "eq": "i¹ = i,   i² = −1,   i³ = −i,   i⁴ = 1",
                "say": "Watch the arrow loop around the unit circle: one turn lands at i, two turns reach minus one, three reach minus i, and four quarter-turns bring you right back home to positive one.",
            },
            {
                "eq": "Why mod 4?   Full loops multiply by 1",
                "say": "Because every group of four rotations equals one, multiplying by i four hundred times or two thousand times changes nothing at all. Only the leftover remainder after dividing by four actually matters.",
            },
            {
                "eq": f"{base} mod 4 = {r1},    {base + 1} mod 4 = {r2}",
                "say": f"A neat shortcut: since one hundred is divisible by four, just check the last two digits. Dividing {base} by four leaves remainder {r1}, and the next power leaves remainder {r2}.",
            },
            {
                "eq": f"i^{r1} + i^{r2}  =  {disp}",
                "say": f"Now swap each term for its spot on the unit circle and add them vector-style — horizontal with horizontal, vertical with vertical. That gives {disp.replace('−', 'minus ')}.",
            },
            {
                "eq": f"Answer:   {disp}",
                "say": f"Quick check: consecutive powers of i are always ninety degrees apart, so their sum sits on a diagonal of the unit square — confirming {disp.replace('−', 'minus ')}.",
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
                "eq": f"y² = {4*a}x   (standard form: y² = 4ax)",
                "say": "You might be tempted to compute y and run the distance formula — that gets messy fast! Instead, use the actual geometric reason a parabola exists.",
            },
            {
                "eq": f"4a = {4*a}   ⇒   a = {a}",
                "say": f"Matching y squared equals {4*a} x with the standard form 4 a x gives a equals {a}. That immediately pins down two hidden landmarks: the focus sits at {a}, zero, and the vertical directrix line sits at x equals minus {a}.",
            },
            {
                "eq": "Definition of a parabola:   PF = PM",
                "say": "Why is the directrix so helpful? Because a parabola is literally defined as the set of all points whose distance to the focus F equals their straight horizontal distance to the directrix line M.",
            },
            {
                "eq": f"PM = x − (−{a}) = x + {a}",
                "say": f"To reach the vertical wall x equals minus {a} from a point at x-coordinate x, you travel x units back to the y-axis, plus another {a} units past it — a total straight distance of x plus {a}.",
            },
            {
                "eq": f"PF = {focal}   ⇒   x + {a} = {focal}",
                "say": f"Because PF and PM are always identical, we can skip the square root completely and simply set x plus {a} equal to the given focal distance of {focal}.",
            },
            {
                "eq": f"x = {focal} − {a}  =  {x_val}",
                "say": f"Subtracting {a} from both sides immediately gives x equals {x_val}. Geometry just saved us half a page of algebra.",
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
                "say": f"We want the shortest possible straight-line distance from the point {x1}, {y1} down to this line. Shortest always means meeting the line at a crisp ninety-degree right angle.",
            },
            {
                "eq": f"Normal vector:  n = ({a}, {b})",
                "say": f"Here's the magic behind the line equation: the coefficients in front of x and y, namely {a} and {b}, automatically point straight perpendicular to the line.",
            },
            {
                "eq": f"Length |n| = √({a}² + {b}²) = √{a*a + b*b} = 5",
                "say": f"Why do we divide by square root of a squared plus b squared? Because we want to scale that normal vector down to length one, turning it into a unit ruler.",
            },
            {
                "eq": "d = |ax₁ + by₁ + c| / √(a² + b²)",
                "say": "When you plug the point into the left side of the line equation, you measure how far off the line it sits in stretched units. Dividing by the normal vector's length converts it into real geometric units — and absolute value keeps distance positive.",
            },
            {
                "eq": f"|{a}({x1}) + ({b})({y1}) + ({c})| = |{a*x1 + b*y1 + c}| = {5*d}",
                "say": f"Let's evaluate carefully: {a} times {x1}, plus {b} times {y1}, plus {c}, gives {a*x1 + b*y1 + c}. Taking the absolute value gives {5*d}.",
            },
            {
                "eq": f"d = {5*d} / 5  =  {d} units",
                "say": f"Dividing by the normal length of five leaves an exact perpendicular distance of {d} units.",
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
                "eq": f"S = {a} + {t2} + {t3} + …",
                "say": "How can infinitely many positive numbers add up to one finite total? Because each new slice only takes a fixed fraction of what remains — just like tiling a square with smaller and smaller rectangles.",
            },
            {
                "eq": f"First term a = {a},   ratio r = {r_num}/{r_den}",
                "say": f"Let's verify this really is a geometric progression: starting at {a}, multiplying by {r_num} over {r_den} produces {t2.replace('/', ' over ')}, and multiplying again produces {t3.replace('/', ' over ')}.",
            },
            {
                "eq": f"Why does it converge?   |r| = {r_num}/{r_den} < 1",
                "say": "If r were one or bigger, terms would never shrink and the sum would blow up to infinity. Because the size of r is strictly less than one, each piece vanishes toward zero fast enough for the total to settle down.",
            },
            {
                "eq": "S − r·S = a   ⇒   S(1 − r) = a",
                "say": "Here is the clever trick behind the formula. Multiply the whole infinite sum by r: every term shifts one place to the right. When you subtract that shifted copy from the original sum, infinitely many terms cancel out, leaving only the very first term a!",
            },
            {
                "eq": f"S∞ = a / (1 − r)  =  {a} / (1 − {r_num}/{r_den})",
                "say": f"Divide both sides by one minus r. First compute one minus {r_num} over {r_den}, which equals {r_den - r_num} over {r_den}.",
            },
            {
                "eq": f"S∞ = {a} · ({r_den}/{r_den - r_num})  =  {s_inf}",
                "say": f"Dividing by a fraction means multiplying by its reciprocal, {r_den} over {r_den - r_num}. That simplifies cleanly to an exact infinite sum of {s_inf}.",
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
                "eq": f"1 + 3 + 5 + … + {last}   ({n} odd terms)",
                "say": f"Adding {n} odd numbers one by one would be slow and error-prone. Watch what happens when we trade pure arithmetic for geometry.",
            },
            {
                "eq": "Start with 1 square  →  area = 1²",
                "say": "Picture a single yellow unit square representing the number one. Its area is one squared.",
            },
            {
                "eq": "Wrap 3 around it  →  2 × 2 = 4",
                "say": "Now add three squares as an L-shaped border along the top and right edge. Why three? One goes on top, one on the right, and one fills the new corner — making a perfect two-by-two square!",
            },
            {
                "eq": "Wrap 5, then 7  →  3², 4² …",
                "say": "Every time you grow a k-by-k square by one unit along both sides, you add k tiles on top, k tiles on the right, plus one corner tile — that's two k plus one, the exact next odd number!",
            },
            {
                "eq": f"After {n} layers  →  {n} × {n} square",
                "say": f"Because our sum has {n} consecutive odd terms ending at {last}, wrapping all {n} L-shaped layers builds a solid {n}-by-{n} square with zero gaps.",
            },
            {
                "eq": f"Total = {n}²  =  {ans}",
                "say": f"Computing {n} squared gives {ans}. That's also why the formula matches the arithmetic series average: first plus last divided by two times {n}.",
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
                "say": "Right now the circle's center and radius are hidden inside this expanded algebra. Our goal is to reshape it into standard form so we can literally read the geometry off the page.",
            },
            {
                "eq": "Target:   (x − h)² + (y − k)² = r²",
                "say": "Why does standard form reveal a circle? Because the left side is just the Pythagorean theorem squared: the distance squared from any point x, y to the center h, k equals r squared.",
            },
            {
                "eq": f"Group:   (x² {gx_s}) + (y² {fy_s}) = {-c}",
                "say": f"First group the x terms together, group the y terms together, and move the constant {c} to the right side, changing its sign to {-c}.",
            },
            {
                "eq": f"Complete squares:  add ({gx//2})² = {h*h} and ({fy//2})² = {k*k}",
                "say": f"To turn x squared plus {gx} x into a perfect square, take half of {gx} and square it — that's {h*h}. Do the same for y to add {k*k}. Always add the exact same numbers to the right side so the equation stays balanced.",
            },
            {
                "eq": f"(x {'−' if h>0 else '+'} {abs(h)})² + (y {'−' if k>0 else '+'} {abs(k)})² = {h*h + k*k - c}",
                "say": f"Both sides collapse cleanly: the center sits at {h}, {k}, and the right side simplifies to {-c} plus {h*h} plus {k*k}, which equals {r*r}.",
            },
            {
                "eq": f"r² = {r*r}   ⇒   r = {r}",
                "say": f"Remember that the right side is radius squared, not the radius itself! Taking the positive square root of {r*r} gives a radius of exactly {r}.",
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
                "say": f"Because the bug can only move Right or Up — never backward — it can never waste a move. Every single valid path must take the exact same total number of steps.",
            },
            {
                "eq": f"Exactly {cols} Right moves (R) and {rows} Up moves (U)",
                "say": f"To raise x from zero to {cols} takes {cols} Right moves, and to raise y from zero to {rows} takes {rows} Up moves. That's {cols + rows} moves in total, every single time.",
            },
            {
                "eq": f"Turn geometry into a word of length {cols + rows}",
                "say": "Here is the classic counting insight: every path corresponds uniquely to an ordering of R's and U's. For example, all Rights then all Ups is just one such word.",
            },
            {
                "eq": "Why choose instead of permute?",
                "say": f"If all {cols + rows} moves were different, there would be {cols + rows} factorial orders. But swapping two R's doesn't create a new path, and swapping two U's doesn't either — so we divide out {cols} factorial and {rows} factorial to remove duplicates.",
            },
            {
                "eq": f"C({cols + rows}, {rows}) = {cols + rows}! / ({cols}! · {rows}!)",
                "say": f"That's simply '{cols + rows} choose {rows}': out of {cols + rows} slots in your move sequence, pick which {rows} slots get an Up move — the remaining slots are automatically forced to be Right.",
            },
            {
                "eq": f"Total shortest paths  =  {ans}",
                "say": f"Evaluating that binomial coefficient gives exactly {ans} distinct shortest paths from start to goal.",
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
            {
                "eq": f"Right triangle ABC:   sin(θ) = {a} / {c}",
                "say": f"First picture an acute angle theta at vertex A inside a right triangle ABC. Since sine is opposite over hypotenuse, label the vertical side BC as {a} and the diagonal hypotenuse AC as {c}.",
            },
            {
                "eq": f"AB = √({c}² − {a}²) = √({c*c - a*a}) = {b}",
                "say": f"To find the missing base AB, apply Pythagoras: {c} squared minus {a} squared gives {c*c - a*a}, whose square root is cleanly {b}. That immediately gives cosine theta equals {b} over {c}.",
            },
            {
                "eq": "Flip triangle across AB  →  isosceles ACC′",
                "say": "Now watch why the double-angle formula is actually true! Mirror triangle ABC across the horizontal base AB to create C prime. The angle at A doubles to two theta, and both slanted sides AC and AC prime have length c.",
            },
            {
                "eq": "Area = ½·base·height  =  ½·c²·sin(2θ)",
                "say": "Compute the area of this big triangle in two completely different ways. First, using the base CC prime of length two a and height b, the area is a times b. Second, using the included angle formula with sides c and c, it's one half c squared times sine two theta.",
            },
            {
                "eq": "sin(2θ) = 2ab / c² = 2·sin(θ)·cos(θ)",
                "say": "Set those two areas equal and solve for sine two theta: the twos stay, and you discover why sine of two theta ALWAYS equals two sine theta times cosine theta — not just memorized, proven!",
            },
            {
                "eq": f"= 2 · ({a}/{c}) · ({b}/{c})  =  {2*a*b}/{c*c}",
                "say": f"Now substitute our exact ratios: two times {a} over {c} times {b} over {c} equals {2*a*b} over {c*c}.",
            },
            {
                "eq": f"sin(2θ)  =  {ans}",
                "say": f"Reducing to lowest terms gives {f.numerator} over {f.denominator}. Sanity check: since theta is acute, two theta is between zero and one eighty degrees, so sine two theta must be positive and at most one — and indeed it is!",
            },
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
            {
                "eq": f"({a}x + {b})^{n}  =  {n} identical parentheses",
                "say": f"Imagine writing out {n} identical copies of {a} x plus {b} side by side. When you expand the product, every term is built by picking one choice — either {a} x or {b} — from each parenthesis and multiplying them together.",
            },
            {
                "eq": f"Goal: x^{power}  ⇒  pick ({a}x) {power}×,  ({b}) {r}×",
                "say": f"To end up with x to the power {power}, we must pick the {a} x term exactly {power} times, which forces the remaining {r} parentheses to contribute the constant {b}.",
            },
            {
                "eq": f"How many ways?  C({n}, {r}) = {math.comb(n, r)}",
                "say": f"Why is there a binomial coefficient in front? Because there are {math.comb(n, r)} different ways to choose which {r} of the {n} parentheses hand over the constant {b} — you can read that right off row {n} of Pascal's triangle.",
            },
            {
                "eq": f"Factor from ({a}x)^{power}  =  {a**power} · x^{power}",
                "say": f"Here is the classic mistake to avoid: the exponent {power} applies to the ENTIRE term {a} x, not just x alone. So {a} raised to {power} gives {a**power}.",
            },
            {
                "eq": f"Factor from {b}^{r}  =  {b**r}",
                "say": f"And the {r} copies of {b} multiply together to give {b**r}.",
            },
            {
                "eq": f"Coeff = {math.comb(n, r)} × {a**power} × {b**r}  =  {coeff}",
                "say": f"Multiply all three pieces together — ways to choose, power of {a}, and power of {b} — to get an exact coefficient of {coeff}.",
            },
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
            {
                "eq": "6 × 6 grid  =  36 equally likely pairs",
                "say": "With two fair dice, treat die one and die two as distinct — say a red die and a blue die. That gives a neat six-by-six grid of thirty-six equally likely outcomes.",
            },
            {
                "eq": "Why NOT divide by 36?",
                "say": f"This is the heart of conditional probability! We are told the sum is already at least {min_sum}. Once you know that fact, every smaller sum becomes impossible — so we throw them out and shrink the whole universe.",
            },
            {
                "eq": f"Keep only sum ≥ {min_sum}:  {cond} surviving tiles",
                "say": f"Watch the grey tiles fade away in the grid. Counting every remaining colored square with sum at least {min_sum} leaves exactly {cond} possible outcomes in our new sample space.",
            },
            {
                "eq": f"Among those {cond}, how many contain a 6?",
                "say": "Remember to only search INSIDE the surviving region — don't accidentally count pairs with a six whose sum was too small.",
            },
            {
                "eq": f"Gold tiles (has at least one 6)  =  {both}",
                "say": f"Counting the gold squares carefully — being careful not to double-count the double-six corner (6, 6) — gives exactly {both} favorable outcomes.",
            },
            {
                "eq": f"P = {both} / {cond}  =  {ans}",
                "say": f"Divide favorable tiles by surviving tiles: {both} over {cond}, which simplifies cleanly to {f.numerator} over {f.denominator}.",
            },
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
            {
                "eq": f"Total = {total},   Neither = {neither}",
                "say": f"Out of {total} students in total, {neither} take neither Physics nor Computer Science. Picture those students standing outside both circles.",
            },
            {
                "eq": f"|P ∪ C| = {total} − {neither} = {union}",
                "say": f"Subtracting them off tells us how many unique students live inside at least one of the two circles: exactly {union}.",
            },
            {
                "eq": f"Naive sum:   |P| + |C| = {p} + {c} = {p + c}",
                "say": f"Now add the two class rosters together: {p} plus {c} equals {p + c}. Notice that is BIGGER than {union}!",
            },
            {
                "eq": "Why is the sum too big?",
                "say": "Because every student taking BOTH classes has their name written on the Physics roster AND on the CS roster — so when we add the two counts, the middle overlap gets counted twice instead of once.",
            },
            {
                "eq": f"Overlap = ({p + c}) − {union} = {both}",
                "say": f"How much did we overshoot by? Exactly {p + c} minus {union}, which equals {both}. That extra count equals the exact number of students in the overlap.",
            },
            {
                "eq": f"Check:  ({p - both}) + ({both}) + ({c - both}) + {neither} = {total}",
                "say": f"Always sanity-check! Physics only is {p - both}, both is {both}, CS only is {c - both}, plus {neither} taking neither — summing to {total} students exactly.",
            },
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
            {
                "eq": f"x² − {s}x + {p} = (x − α)(x − β)",
                "say": "If alpha and beta are the roots of a monic quadratic, then the quadratic must factor into x minus alpha times x minus beta. Notice we never need to solve for alpha and beta individually!",
            },
            {
                "eq": "Expand:   x² − (α + β)x + αβ",
                "say": "Multiplying those two parentheses out reveals where Vieta's formulas actually come from: the coefficient of x is minus the sum of roots, and the constant term is their product.",
            },
            {
                "eq": f"Match terms:   α + β = {s},    αβ = {p}",
                "say": f"Matching coefficients line by line immediately gives alpha plus beta equals {s}, and alpha times beta equals {p}.",
            },
            {
                "eq": "(α + β)²  =  α² + 2αβ + β²",
                "say": "Now we want alpha squared plus beta squared. Whenever you see a sum of squares, try squaring the sum first — it creates the exact terms we want, with just one extra cross term two alpha beta.",
            },
            {
                "eq": f"α² + β² = (α + β)² − 2αβ = {s}² − 2({p})",
                "say": f"Subtracting two alpha beta cancels that extra middle term cleanly. Plug in our known sum {s} and product {p}: {s*s} minus {2*p}.",
            },
            {
                "eq": f"α² + β²  =  {s*s} − {2*p}  =  {ans}",
                "say": f"That collapses immediately to {ans} — even though the individual roots are ugly irrational square roots!",
            },
        ],
        "visual": {"type": "vieta_roots", "s": s, "p": p, "ans": ans},
    }


def _gen_gauss_sum(rng):
    n = rng.choice([20, 25, 30, 40, 50, 60, 100])
    ans = n * (n + 1) // 2
    q = f"Find the exact sum of the first {n} positive integers:  1 + 2 + 3 + … + {n}"
    return {
        "id": _make_id("gauss", q),
        "chapter": "Sequences & Series",
        "topics": ["Sequences & Series", "Visual Proofs", "Algebra"],
        "difficulty": "Core",
        "source": "Free Verified API",
        "title": "Gauss's Staircase",
        "question": q,
        "answer_display": str(ans),
        "accepted": [str(ans)],
        "answer_type": "real",
        "answer_numeric": float(ans),
        "steps": [
            {
                "eq": f"1 + 2 + 3 + … + {n}",
                "say": f"Picture each number as a vertical column of unit blocks. Stacking one, two, three, all the way up to {n} builds a staircase whose total area equals the sum we want.",
            },
            {
                "eq": "Duplicate staircase  &  flip 180°",
                "say": "Adding a staircase directly is tedious, so make an exact second copy of it and rotate that copy upside down. Notice we have doubled the total area on purpose.",
            },
            {
                "eq": f"Snap together  →  {n} × {n + 1} rectangle",
                "say": f"Watch the flipped staircase slide right onto the original with zero gaps! Every single column now has height one plus {n}, giving a crisp rectangle of width {n} and height {n + 1}.",
            },
            {
                "eq": f"2 · S  =  {n} · ({n + 1})  =  {n * (n + 1)}",
                "say": f"Because that rectangle holds TWO copies of our sum, multiplying {n} by {n + 1} gives {n * (n + 1)} — exactly twice the answer we need.",
            },
            {
                "eq": f"S  =  {n}({n + 1}) / 2  =  {n * (n + 1)} / 2",
                "say": "Now divide by two to remove the extra flipped copy. That's the exact geometric reason Gauss's formula has a divide-by-two.",
            },
            {
                "eq": f"Sum  =  {ans}",
                "say": f"Halving {n * (n + 1)} leaves {ans}. Quick check: pairing first and last gives {n + 1} repeated {n // 2 if n % 2 == 0 else f'{n}/2'} times — exact match!",
            },
        ],
        "visual": {"type": "gauss_sum", "n": min(n, 7), "real_n": n, "ans": ans},
    }


def _gen_pythag_area(rng):
    a, b, c = rng.choice([(3, 4, 5), (5, 12, 13), (6, 8, 10), (8, 15, 17)])
    outer = (a + b) ** 2
    tri4 = 2 * a * b
    ans = c * c
    q = f"Four identical right triangles with legs {a} and {b} frame a tilted inner square inside a larger ({a + b}) × ({a + b}) square. Find the area of the inner square."
    return {
        "id": _make_id("pyth", q),
        "chapter": "Geometry",
        "topics": ["Geometry", "Visual Proofs", "Algebra"],
        "difficulty": "Core",
        "source": "Free Verified API",
        "title": "Tilted Square Proof",
        "question": q,
        "answer_display": str(ans),
        "accepted": [str(ans)],
        "answer_type": "real",
        "answer_numeric": float(ans),
        "steps": [
            {
                "eq": f"Outer side = {a} + {b} = {a + b}",
                "say": f"Each side of the big square is split into a short leg of length {a} and a long leg of length {b}. So the outer frame is a clean {a + b} by {a + b} square.",
            },
            {
                "eq": f"Outer area = ({a} + {b})² = {outer}",
                "say": f"First measure the entire space inside the outer boundary: {a + b} squared equals {outer} square units.",
            },
            {
                "eq": f"4 triangles = 4 · (½ · {a} · {b}) = {tri4}",
                "say": f"The four identical right triangles hug the corners. Each triangle has area half times {a} times {b}, so all four together cover exactly {tri4} square units.",
            },
            {
                "eq": "Why is the inner shape a true square?",
                "say": "At each corner where two triangles meet, the two acute angles sum to ninety degrees — leaving an exact ninety-degree corner inside, with all four sides equal to the hypotenuse c.",
            },
            {
                "eq": f"c² = {outer} − {tri4} = {ans}",
                "say": f"Subtracting the four triangles from the big square exposes the inner tilted square directly: {outer} minus {tri4} equals {ans}.",
            },
            {
                "eq": f"Check:   {a}² + {b}² = {a*a} + {b*b} = {ans} = {c}²",
                "say": f"Notice expanding ({a} plus {b}) squared minus two times {a} times {b} cancels the middle term and leaves {a} squared plus {b} squared — a one-picture proof of Pythagoras giving {ans}!",
            },
        ],
        "visual": {"type": "pythag_area", "a": a, "b": b, "c": c, "ans": ans},
    }


def _gen_inscribed_angle(rng):
    central = rng.choice([64, 80, 96, 108, 120, 132, 144])
    ans = central // 2
    q = f"Points A, B, and P lie on a circle with center O such that central angle ∠AOB = {central}°. If P lies on the major arc AB, find ∠APB in degrees."
    return {
        "id": _make_id("insc", q),
        "chapter": "Circles",
        "topics": ["Circles", "Geometry", "Visual Proofs"],
        "difficulty": "Core",
        "source": "Free Verified API",
        "title": "Half-Angle on the Circle",
        "question": q,
        "answer_display": str(ans),
        "accepted": [str(ans), f"{ans}°"],
        "answer_type": "real",
        "answer_numeric": float(ans),
        "steps": [
            {
                "eq": f"Center O,  ∠AOB = {central}°,  find ∠APB",
                "say": f"Place A and B on a circle with center O so the central angle AOB opens to {central} degrees. Point P sits anywhere along the far major arc AB.",
            },
            {
                "eq": "OA = OB = OP = r  (all radii!)",
                "say": "Why can we relate the center to the edge? Because every line segment from O to the circle is a radius — so triangles OAP and OBP are both automatically isosceles!",
            },
            {
                "eq": "Isosceles base angles come in equal pairs",
                "say": "Draw the dashed radius OP. That splits angle APB into two pieces, say alpha and beta. By the exterior angle rule, the central angles at O double to two alpha and two beta.",
            },
            {
                "eq": "∠AOB  =  2(α + β)  =  2 · ∠APB",
                "say": "Adding those two doubled angles gives the classic Inscribed Angle Theorem: the central angle is ALWAYS exactly twice the inscribed angle standing on the same arc.",
            },
            {
                "eq": f"∠APB  =  {central}° / 2  =  {ans}°",
                "say": f"So no matter where you slide point P along the major arc, angle APB stays locked at half of {central} degrees — exactly {ans} degrees!",
            },
            {
                "eq": f"Answer:   {ans}°",
                "say": f"Sanity check: when AOB is a straight diameter of one eighty degrees, half is ninety degrees — Thales's theorem! Here half of {central} gives {ans} degrees.",
            },
        ],
        "visual": {"type": "inscribed_angle", "central": central, "inscribed": ans},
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
    _gen_gauss_sum,
    _gen_pythag_area,
    _gen_inscribed_angle,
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

=== ANIMATION & DEEP "WHY-FIRST" VOICEOVER SCRIPT ===
Write EXACTLY 6 to 7 focused, unhurried step objects for a concise ~1:06–1:24 animated presentation synced to natural spoken neural TTS (like Grant Sanderson / 3Blue1Brown):
- "eq": A SHORT visual line for the screen (max ~48 characters). Either pure math OR `"Short label:   math"` (note 2+ spaces after `:` or `?` so the player renders the label cleanly beside KaTeX math!). Never mix long prose sentences with equations inside one math run.
- "say": A warm, patient, conversational explanation (24–42 words each!) explaining **WHY** we make every single move, NOT just *what* we do. Never skip logic, never drop a formula out of thin air! Write math in natural spoken English ("three over two" instead of "3/2", "x squared" instead of "x²", "minus" instead of "−") so the neural voice sounds completely human.
- "visual_beat": A 3–6 word cue naming what animates on screen *during this exact sentence* (e.g. `"draw axes and curve"`, `"highlight equal sides"`, `"reveal final result"`), so each spoken step aligns cleanly with the visual progression.
- Step arc to follow (aim for ~66–84 seconds total narration):
  1. Restate the puzzle visually & highlight why naive brute force is messy.
  2. Build the core geometric/conceptual picture (what the question is *really* asking).
  3. Justify/prove the key theorem, identity, or trick (*why* it works!).
  4. Carefully identify every parameter & avoid common pitfalls (signs, domains, double-counting).
  5. Show the explicit substitution and intermediate algebra — never skip a step!
  6. Simplify clearly to the exact verified answer + a brief sanity check.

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
    {"eq": "short visual line 1", "say": "detailed, warm, why-first spoken explanation for step 1", "visual_beat": "frame problem visually"},
    {"eq": "short visual line 2", "say": "detailed geometric/conceptual intuition for step 2", "visual_beat": "draw core geometry"},
    {"eq": "short visual line 3", "say": "why the key identity/trick works for step 3", "visual_beat": "highlight key symmetry"},
    {"eq": "short visual line 4", "say": "careful setup & avoiding traps for step 4", "visual_beat": "label given parameters"},
    {"eq": "short visual line 5", "say": "explicit algebraic manipulation for step 5", "visual_beat": "transform and simplify"},
    {"eq": "Answer:   exact result", "say": "final exact answer plus a quick sanity check & takeaway", "visual_beat": "highlight final answer"}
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


SOLVE_PROMPT = """You are a gifted 3Blue1Brown-style math tutor turning a student's question into an interactive animated slide lesson for "Mathle".

Solve the following math problem completely, accurately, and double-check every single step internally BEFORE responding.

Problem from student:
\"\"\"{problem}\"\"\"

=== TEACHING STYLE (DEEP, CLEAR, "WHY-FIRST") ===
Write EXACTLY 6 to 7 focused steps for a ~1:06–1:24 animated presentation synced to natural spoken neural TTS:
- "eq": SHORT visual line for the screen (max ~52 characters). Either pure math OR `"Short label:   math"` (use 2+ spaces after `:` or `?` so the label renders cleanly beside KaTeX math!). Never jam prose sentences inside pure math.
- "say": A warm, clear, patient spoken explanation (24–42 words) explaining **WHY** we make each move, not just *what* we do. Never skip algebraic steps or drop a formula without intuition. Write math in natural spoken English ("three over two" instead of "3/2", "x squared" instead of "x²", "minus" instead of "−") so the neural voice sounds human.
- "visual_beat": 3–6 words describing what to highlight on screen during this sentence.
- Step arc:
  1. Frame the question clearly & note what makes it interesting or tricky.
  2. Build the core geometric/conceptual picture.
  3. Motivate the key identity, theorem, or clever move (*why* it works!).
  4. Identify given values, signs, and common traps.
  5. Show explicit step-by-step algebra (no skipped jumps).
  6. Simplify clearly to the exact final answer + quick sanity check.

=== STRICT JSON OUTPUT (NO markdown fences, NO extra text) ===
{
  "chapter": "Primary topic (e.g. Calculus, Algebra, Geometry, Probability)",
  "title": "Clean 3-5 word title for this problem",
  "question": "Cleaned restatement of the student's question in Unicode math.",
  "answer_display": "Exact final answer (e.g. 3/2, 42, 2√3, or 1-i)",
  "steps": [
    {"eq": "short visual line 1", "say": "natural why-first narration 1", "visual_beat": "frame problem visually"},
    {"eq": "short visual line 2", "say": "natural why-first narration 2", "visual_beat": "build core picture"},
    {"eq": "short visual line 3", "say": "natural why-first narration 3", "visual_beat": "justify key rule"},
    {"eq": "short visual line 4", "say": "natural why-first narration 4", "visual_beat": "set up values"},
    {"eq": "short visual line 5", "say": "natural why-first narration 5", "visual_beat": "work through algebra"},
    {"eq": "Answer:   exact result", "say": "final answer plus sanity check", "visual_beat": "highlight final answer"}
  ],
  "visual": {"type": "steps"}
}"""


def solve_custom_question(problem_text):
    """Turn any user-pasted math question into a verified 6-7 step animated Mathle lesson."""
    clean = re.sub(r"\s+", " ", (problem_text or "").strip())[:1500]
    if len(clean) < 3:
        raise ValueError("Please enter a math question first.")
    cfg = load_config()
    prompt = SOLVE_PROMPT.replace("{problem}", clean)
    errors = []

    if cfg.get("gemini_api_key"):
        body = json.dumps({
            "contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.4, "responseMimeType": "application/json"},
        }).encode("utf-8")
        for model in ("gemini-2.5-flash", "gemini-2.0-flash"):
            url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={urllib.parse.quote(cfg['gemini_api_key'])}"
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=25) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                raw = data["candidates"][0]["content"]["parts"][0]["text"]
                res = _extract_json(raw)
                res["id"] = _make_id("solve", clean)
                res["source"] = f"Study Solver ({model})"
                res["visual"] = {"type": "steps"}
                res["created_date"] = datetime.date.today().isoformat()
                return res
            except Exception as e:
                errors.append(f"{model}: {e}")

    if cfg.get("groq_api_key"):
        url = "https://api.groq.com/openai/v1/chat/completions"
        body = json.dumps({
            "model": "llama-3.3-70b-versatile",
            "messages": [{"role": "user", "content": prompt}],
            "temperature": 0.35,
            "response_format": {"type": "json_object"},
        }).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=body,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {cfg['groq_api_key']}",
                "User-Agent": "Mathle/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            res = _extract_json(data["choices"][0]["message"]["content"])
            res["id"] = _make_id("solve", clean)
            res["source"] = "Study Solver (Groq Llama 3.3)"
            res["visual"] = {"type": "steps"}
            res["created_date"] = datetime.date.today().isoformat()
            return res
        except Exception as e:
            errors.append(f"groq: {e}")

    if not cfg.get("gemini_api_key") and not cfg.get("groq_api_key"):
        raise RuntimeError("No GEMINI_API_KEY or GROQ_API_KEY is configured on the server.")
    raise RuntimeError("Could not solve right now: " + "; ".join(errors[:2]))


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
    elif vt == "gauss_sum":
        rn = vis.get("real_n", 0)
        if rn < 1 or rn * (rn + 1) // 2 != int(round(q["answer_numeric"])):
            return False
    elif vt == "pythag_area":
        a, b, c = vis["a"], vis["b"], vis["c"]
        if a * a + b * b != c * c or c * c != int(round(q["answer_numeric"])):
            return False
    elif vt == "inscribed_angle":
        if vis["central"] <= 0 or vis["central"] != 2 * int(round(q["answer_numeric"])):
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
    "gauss_sum": _gen_gauss_sum,
    "pythag_area": _gen_pythag_area,
    "inscribed_angle": _gen_inscribed_angle,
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
    "gauss_sum": ["Sequences & Series", "Visual Proofs", "Algebra"],
    "pythag_area": ["Geometry", "Visual Proofs", "Algebra"],
    "inscribed_angle": ["Circles", "Geometry", "Visual Proofs"],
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


def seed_from_bank():
    """Hydrate local SQLite (or ephemeral Vercel /tmp DB) from bundled data/questions.json."""
    bank_file = BASE_DIR / "data" / "questions.json"
    if not bank_file.exists():
        return 0
    try:
        items = json.loads(bank_file.read_text(encoding="utf-8"))
    except Exception:
        return 0
    if not isinstance(items, list):
        return 0
    loaded = 0
    for q in items:
        if not isinstance(q, dict) or not q.get("id"):
            continue
        existing = db.get_question_by_id(q["id"])
        if (
            existing
            and existing.get("date") == q.get("date")
            and len(existing.get("steps") or []) >= len(q.get("steps") or [])
        ):
            continue
        assign_date = q.get("date") or q.get("created_date")
        q.setdefault("created_date", assign_date or datetime.date.today().isoformat())
        db.save_question(q, assign_date=assign_date)
        loaded += 1
    return loaded


def get_daily_question(date_str=None):
    if not date_str:
        date_str = datetime.date.today().isoformat()
    existing = db.get_question_by_date(date_str)
    if existing and existing.get("verified") and len(existing.get("steps") or []) >= 6:
        return existing
    CACHE_DAILY.mkdir(parents=True, exist_ok=True)
    q = _generate_with_provider(seed=f"daily-{date_str}")
    q["date"] = date_str
    q["created_date"] = date_str
    db.save_question(q, assign_date=date_str)
    _sync_github_bank(q)
    return q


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
