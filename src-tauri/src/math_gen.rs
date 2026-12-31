use rand::seq::SliceRandom;
use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Step {
    pub eq: String,
    pub say: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Question {
    pub id: String,
    pub date: Option<String>,
    pub created_date: String,
    pub created_at: String,
    pub topic_key: String,
    pub topics: Vec<String>,
    pub chapter: String,
    pub difficulty: String,
    pub source: String,
    pub title: String,
    pub question: String,
    pub answer_display: String,
    pub accepted: Vec<String>,
    pub answer_type: String,
    pub answer_numeric: Option<f64>,
    pub answer_complex: Option<[i64; 2]>,
    pub steps: Vec<Step>,
    pub visual: Value,
    pub verified: bool,
    pub likes: i64,
}

fn gcd(mut a: i64, mut b: i64) -> i64 {
    a = a.abs();
    b = b.abs();
    while b != 0 {
        let t = b;
        b = a % b;
        a = t;
    }
    a.max(1)
}

fn comb(n: i64, r: i64) -> i64 {
    if r < 0 || r > n {
        return 0;
    }
    let k = r.min(n - r);
    let mut num = 1i64;
    for i in 0..k {
        num = num * (n - i) / (i + 1);
    }
    num
}

fn fmt_frac(p: i64, q: i64) -> String {
    let g = gcd(p, q);
    let np = p / g;
    let nq = q / g;
    if nq == 1 {
        np.to_string()
    } else {
        format!("{}/{}", np, nq)
    }
}

fn make_id(prefix: &str, text: &str) -> String {
    let mut h: u64 = 14695981039346656037;
    for b in text.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(1099511628211);
    }
    format!("{}-{:08x}", prefix, (h & 0xffffffff) as u32)
}

fn mk_real(
    prefix: &str,
    topic_key: &str,
    chapter: &str,
    topics: &[&str],
    difficulty: &str,
    title: &str,
    question: String,
    ans_display: String,
    accepted: Vec<String>,
    num: f64,
    steps: Vec<Step>,
    visual: Value,
    created_date: &str,
) -> Question {
    Question {
        id: make_id(prefix, &question),
        date: None,
        created_date: created_date.to_string(),
        created_at: format!("{}T00:00:00", created_date),
        topic_key: topic_key.to_string(),
        topics: topics.iter().map(|s| s.to_string()).collect(),
        chapter: chapter.to_string(),
        difficulty: difficulty.to_string(),
        source: "Rust Verified Engine".to_string(),
        title: title.to_string(),
        question,
        answer_display: ans_display,
        accepted,
        answer_type: "real".to_string(),
        answer_numeric: Some(num),
        answer_complex: None,
        steps,
        visual,
        verified: true,
        likes: 0,
    }
}

pub fn generate_for_topic<R: Rng>(topic: &str, rng: &mut R, date: &str) -> Question {
    let q = match topic {
        "limit_sinc" => {
            let a = *[2, 3, 4, 5, 6, 7].choose(rng).unwrap();
            let mut b = *[2, 3, 4, 5].choose(rng).unwrap();
            while a == b {
                b = *[2, 3, 4, 5].choose(rng).unwrap();
            }
            let ans = fmt_frac(a, b);
            let qtxt = format!("With x in radians, evaluate:  lim (x → 0)  sin({a}x) / ({b}x)");
            mk_real(
                "lim", "limit_sinc", "Limits & Derivatives",
                &["Limits & Derivatives", "Trigonometry"], "Core",
                "Radian Sine Limit", qtxt, ans.clone(),
                vec![ans.clone(), format!("{a}/{b}"), format!("{:.4}", a as f64 / b as f64)],
                a as f64 / b as f64,
                vec![
                    Step { eq: format!("lim(x→0) sin({a}x)/({b}x)"), say: format!("We want the limit as x approaches zero of sine of {a} x over {b} x in radians.") },
                    Step { eq: "lim(θ→0) sin(θ)/θ = 1".into(), say: "On the unit circle, as angle theta shrinks to zero, the sine height and arc length merge into one.".into() },
                    Step { eq: format!("= ({a}/{b}) · sin({a}x)/({a}x)"), say: format!("Pull out {a} over {b} so the denominator matches the angle inside sine.") },
                    Step { eq: format!("= {ans}"), say: format!("That leaves us with {ans}.") },
                ],
                json!({"type": "limit_sinc", "a": a, "b": b}),
                date,
            )
        }
        "derivative" => {
            let a = *[1, 2, 3].choose(rng).unwrap();
            let b = *[-4, -3, -2, 2, 3, 4, 5].choose(rng).unwrap();
            let c = *[-3, -1, 0, 1, 2, 4].choose(rng).unwrap();
            let x0 = *[-2, -1, 1, 2, 3].choose(rng).unwrap();
            let slope = 2 * a * x0 + b;
            let a_s = if a == 1 { "".to_string() } else { a.to_string() };
            let b_s = if b > 0 { format!("+ {b}x") } else { format!("− {}x", -b) };
            let c_s = if c == 0 { "".to_string() } else if c > 0 { format!(" + {c}") } else { format!(" − {}", -c) };
            let b_d = if b > 0 { format!("+ {b}") } else { format!("− {}", -b) };
            let qtxt = format!("Find the slope of the tangent line to  y = {a_s}x² {b_s}{c_s}  at  x = {x0}.");
            mk_real(
                "drv", "derivative", "Limits & Derivatives",
                &["Limits & Derivatives", "Coordinate Geometry"], "Core",
                "Slope of the Tangent", qtxt, slope.to_string(),
                vec![slope.to_string()], slope as f64,
                vec![
                    Step { eq: format!("y = {a_s}x² {b_s}{c_s}"), say: "The tangent slope at a point is simply its derivative.".into() },
                    Step { eq: format!("dy/dx = {}x {b_d}", 2 * a), say: format!("Using the power rule gives {} x {b_d}.", 2 * a) },
                    Step { eq: format!("At x = {x0}: {}({x0}) {b_d}", 2 * a), say: format!("Plug in x equals {x0}.") },
                    Step { eq: format!("Slope = {slope}"), say: format!("The tangent slope is {slope}.") },
                ],
                json!({"type": "derivative", "a": a, "b": b, "c": c, "x0": x0, "slope": slope}),
                date,
            )
        }
        "quadratic" => {
            let m = *[2, 3, 4, 5, 6, 7].choose(rng).unwrap();
            let k = m * m;
            let qtxt = format!("For what value of k does  x² − {}x + k = 0  have equal real roots?", 2 * m);
            mk_real(
                "quad", "quadratic", "Quadratic Equations",
                &["Quadratic Equations", "Conic Sections", "Algebra"], "Core",
                "Equal Real Roots", qtxt, k.to_string(), vec![k.to_string()], k as f64,
                vec![
                    Step { eq: format!("x² − {}x + k = 0", 2 * m), say: "Equal real roots occur when the vertex touches the x-axis.".into() },
                    Step { eq: "Δ = b² − 4ac = 0".into(), say: "Set the discriminant to zero.".into() },
                    Step { eq: format!("{} − 4k = 0", 4 * m * m), say: format!("Solve {} minus 4 k equals zero.", 4 * m * m) },
                    Step { eq: format!("k = {k}"), say: format!("Dividing by four gives k equals {k}.") },
                ],
                json!({"type": "quadratic", "m": m, "k": k}),
                date,
            )
        }
        "complex" => {
            let base = rng.gen_range(2024..2100);
            let vals = [(1, 0), (0, 1), (-1, 0), (0, -1)];
            let r1 = (base % 4) as usize;
            let r2 = ((base + 1) % 4) as usize;
            let re = vals[r1].0 + vals[r2].0;
            let im = vals[r1].1 + vals[r2].1;
            let mut acc = String::new();
            if re != 0 { acc.push_str(&re.to_string()); }
            if im == 1 { acc.push_str(if acc.is_empty() { "i" } else { "+i" }); }
            else if im == -1 { acc.push_str("-i"); }
            if acc.is_empty() { acc.push('0'); }
            let disp = acc.replace('+', " + ").replace('-', " − ");
            let disp = disp.strip_prefix(" − ").map(|s| format!("−{s}")).unwrap_or(disp);
            let qtxt = format!("Simplify the complex expression:  i^{base} + i^{}", base + 1);
            Question {
                id: make_id("cplx", &qtxt),
                date: None,
                created_date: date.to_string(),
                created_at: format!("{}T00:00:00", date),
                topic_key: "complex".to_string(),
                topics: vec!["Complex Numbers".into(), "Modular Arithmetic".into(), "Geometry".into()],
                chapter: "Complex Numbers".to_string(),
                difficulty: "Core".to_string(),
                source: "Rust Verified Engine".to_string(),
                title: "Rotations by i".to_string(),
                question: qtxt,
                answer_display: disp.clone(),
                accepted: vec![acc],
                answer_type: "complex".to_string(),
                answer_numeric: None,
                answer_complex: Some([re, im]),
                steps: vec![
                    Step { eq: format!("i^{base} + i^{}", base + 1), say: "Multiplying by i rotates a vector ninety degrees counter-clockwise.".into() },
                    Step { eq: "i⁴ = 1 (full loop)".into(), say: "Four turns return to one, so take exponents mod four.".into() },
                    Step { eq: format!("{base} ≡ {r1}, {} ≡ {r2} (mod 4)", base + 1), say: format!("The remainders are {r1} and {r2}.") },
                    Step { eq: format!("Result = {disp}"), say: format!("Adding tip to tail gives {disp}.") },
                ],
                visual: json!({"type": "complex", "r1": r1, "r2": r2, "re": re, "im": im, "base": base}),
                verified: true,
                likes: 0,
            }
        }
        "parabola" => {
            let a = *[2, 3, 4, 5].choose(rng).unwrap();
            let xv = *[4, 5, 6, 7, 8].choose(rng).unwrap();
            let focal = xv + a;
            let qtxt = format!("A point P(x, y) lies on  y² = {}x. If its focal distance is {focal}, find x.", 4 * a);
            mk_real(
                "para", "parabola", "Conic Sections",
                &["Conic Sections", "Coordinate Geometry"], "Core",
                "Parabola Focal Distance", qtxt, xv.to_string(), vec![xv.to_string()], xv as f64,
                vec![
                    Step { eq: format!("y² = {}x ⇒ a = {a}", 4 * a), say: format!("Comparing with 4 a x gives a equals {a}.") },
                    Step { eq: "PF = PM = x + a".into(), say: "Focal distance equals horizontal distance to the directrix.".into() },
                    Step { eq: format!("x + {a} = {focal}"), say: format!("So x plus {a} equals {focal}.") },
                    Step { eq: format!("x = {xv}"), say: format!("Therefore x equals {xv}.") },
                ],
                json!({"type": "parabola", "a": a, "x_val": xv}),
                date,
            )
        }
        "line_dist" => {
            let (a, b) = *[(3, 4), (4, 3), (3, -4)].choose(rng).unwrap();
            let d = *[2, 3, 4, 5].choose(rng).unwrap();
            let x1 = *[1, 2, 3, 4].choose(rng).unwrap();
            let y1 = *[1, 2, 3, 4].choose(rng).unwrap();
            let c = 5 * d - (a * x1 + b * y1);
            let b_s = if b > 0 { format!("+ {b}y") } else { format!("− {}y", -b) };
            let c_s = if c > 0 { format!("+ {c}") } else if c < 0 { format!("− {}", -c) } else { "".into() };
            let qtxt = format!("Find the perpendicular distance from ({x1}, {y1}) to  {a}x {b_s} {c_s} = 0.");
            mk_real(
                "line", "line_dist", "Straight Lines",
                &["Straight Lines", "Vectors", "Geometry"], "Core",
                "Distance to a Line", qtxt, d.to_string(), vec![d.to_string()], d as f64,
                vec![
                    Step { eq: format!("Normal n = ({a}, {b})"), say: "Project the point along the perpendicular normal vector.".into() },
                    Step { eq: "d = |ax₁ + by₁ + c| / √(a² + b²)".into(), say: "Divide the substituted value by the normal vector length.".into() },
                    Step { eq: format!("d = {} / 5", 5 * d), say: format!("Here the numerator is {} and the length is five.", 5 * d) },
                    Step { eq: format!("d = {d} units"), say: format!("The perpendicular distance is {d} units.") },
                ],
                json!({"type": "line_dist", "a": a, "b": b, "c": c, "x1": x1, "y1": y1, "d": d}),
                date,
            )
        }
        "infinite_gp" => {
            let (rn, rd) = *[(1, 2), (1, 3), (1, 4), (2, 3)].choose(rng).unwrap();
            let k = *[2, 3, 4, 5, 6].choose(rng).unwrap();
            let a = k * (rd - rn);
            let s_inf = k * rd;
            let qtxt = format!("Find the sum to infinity of the GP:  {a} + {} + {} + …", fmt_frac(a * rn, rd), fmt_frac(a * rn * rn, rd * rd));
            mk_real(
                "gp", "infinite_gp", "Sequences & Series",
                &["Sequences & Series", "Limits"], "Core",
                "Infinite Geometric Series", qtxt, s_inf.to_string(), vec![s_inf.to_string()], s_inf as f64,
                vec![
                    Step { eq: format!("a = {a}, r = {rn}/{rd}"), say: format!("First term is {a}, common ratio is {rn} over {rd}.") },
                    Step { eq: "S∞ = a / (1 − r)".into(), say: "Since |r| < 1, infinitely many pieces fit inside a finite sum.".into() },
                    Step { eq: format!("= {a} / ({}/{rd})", rd - rn), say: "Compute one minus r and divide.".into() },
                    Step { eq: format!("S∞ = {s_inf}"), say: format!("The sum to infinity is {s_inf}.") },
                ],
                json!({"type": "infinite_gp", "a": a, "r": rn as f64 / rd as f64, "s_inf": s_inf}),
                date,
            )
        }
        "odd_squares" => {
            let n = *[12, 15, 18, 20, 25, 30, 35].choose(rng).unwrap();
            let ans = n * n;
            let qtxt = format!("Find the sum of the first {n} odd positive integers:  1 + 3 + 5 + … + {}", 2 * n - 1);
            mk_real(
                "odd", "odd_squares", "Sequences & Series",
                &["Sequences & Series", "Visual Proofs", "Number Theory"], "Core",
                "Sum of Odd Numbers", qtxt, ans.to_string(), vec![ans.to_string()], ans as f64,
                vec![
                    Step { eq: "1=1², 1+3=2², 1+3+5=3²".into(), say: "Each odd number wraps around the previous square as an L-shaped layer.".into() },
                    Step { eq: format!("n = {n} odd layers"), say: format!("So {n} layers form a full {n} by {n} square.") },
                    Step { eq: format!("Sum = {n}²"), say: "Square the count of terms.".into() },
                    Step { eq: format!("Sum = {ans}"), say: format!("The exact sum is {ans}.") },
                ],
                json!({"type": "odd_squares", "n": n.min(8), "real_n": n, "ans": ans}),
                date,
            )
        }
        "circle" => {
            let h = *[-4, -3, -2, 2, 3, 4].choose(rng).unwrap();
            let k = *[-4, -3, -2, 2, 3, 4].choose(rng).unwrap();
            let r = *[4, 5, 6, 7].choose(rng).unwrap();
            let c = h * h + k * k - r * r;
            let gx = -2 * h;
            let fy = -2 * k;
            let gx_s = if gx > 0 { format!("+ {gx}x") } else { format!("− {}x", -gx) };
            let fy_s = if fy > 0 { format!("+ {fy}y") } else { format!("− {}y", -fy) };
            let c_s = if c > 0 { format!("+ {c}") } else if c < 0 { format!("− {}", -c) } else { "".into() };
            let qtxt = format!("Find the radius of the circle:  x² + y² {gx_s} {fy_s} {c_s} = 0");
            mk_real(
                "circ", "circle", "Circles",
                &["Circles", "Coordinate Geometry", "Algebra"], "Core",
                "Radius From General Form", qtxt, r.to_string(), vec![r.to_string()], r as f64,
                vec![
                    Step { eq: format!("Center = ({h}, {k})"), say: format!("Complete the squares to find the center at {h}, {k}.") },
                    Step { eq: format!("r² = {} + {} − ({c})", h * h, k * k), say: "Balance the squares on the right-hand side.".into() },
                    Step { eq: format!("r² = {}", r * r), say: format!("That gives r squared equals {}.", r * r) },
                    Step { eq: format!("r = {r}"), say: format!("So the radius is {r}.") },
                ],
                json!({"type": "circle", "h": h, "k": k, "r": r}),
                date,
            )
        }
        "trig_double" => {
            let (a, b, c) = *[(3, 4, 5), (5, 12, 13), (8, 15, 17)].choose(rng).unwrap();
            let ans = fmt_frac(2 * a * b, c * c);
            let qtxt = format!("If θ is acute and sin(θ) = {a}/{c}, find the exact value of sin(2θ).");
            mk_real(
                "trig", "trig_double", "Trigonometry",
                &["Trigonometry", "Coordinate Geometry", "Algebra"], "Tricky",
                "Double-Angle Triangle", qtxt, ans.clone(),
                vec![ans.clone(), format!("{:.4}", (2 * a * b) as f64 / (c * c) as f64)],
                (2 * a * b) as f64 / (c * c) as f64,
                vec![
                    Step { eq: format!("cos(θ) = {b}/{c}"), say: format!("By Pythagoras, the adjacent side is {b}.") },
                    Step { eq: "sin(2θ) = 2 sin(θ) cos(θ)".into(), say: "Apply the double-angle identity.".into() },
                    Step { eq: format!("= 2·({a}/{c})·({b}/{c})"), say: "Multiply the fractions together.".into() },
                    Step { eq: format!("sin(2θ) = {ans}"), say: format!("The exact value is {ans}.") },
                ],
                json!({"type": "trig_double", "a": a, "b": b, "c": c}),
                date,
            )
        }
        "binomial" => {
            let a: i64 = *[2, 3].choose(rng).unwrap();
            let b: i64 = *[1, 2, 3].choose(rng).unwrap();
            let n: i64 = *[3, 4].choose(rng).unwrap();
            let r: i64 = *[1, 2].choose(rng).unwrap();
            let pwr = n - r;
            let coeff = comb(n, r) * a.pow(pwr as u32) * b.pow(r as u32);
            let qtxt = format!("Find the coefficient of x^{pwr} in the expansion of  ({a}x + {b})^{n}.");
            mk_real(
                "bin", "binomial", "Binomial Theorem",
                &["Binomial Theorem", "Permutations & Combinations", "Algebra"], "Tricky",
                "Hidden Binomial Term", qtxt, coeff.to_string(), vec![coeff.to_string()], coeff as f64,
                vec![
                    Step { eq: format!("C({n},{r}) · ({a}x)^{pwr} · {b}^{r}"), say: format!("Pick {r} copies of {b} and {pwr} copies of {a} x.") },
                    Step { eq: format!("= {} · {} · {}", comb(n, r), a.pow(pwr as u32), b.pow(r as u32)), say: "Remember to raise the coefficient inside the parentheses too.".into() },
                    Step { eq: format!("Coefficient = {coeff}"), say: format!("The coefficient is {coeff}.") },
                ],
                json!({"type": "binomial", "n": n, "r": r, "a": a, "b": b}),
                date,
            )
        }
        "cond_prob" => {
            let ms = *[8, 9, 10].choose(rng).unwrap();
            let (mut cond, mut both) = (0i64, 0i64);
            for d1 in 1..=6 {
                for d2 in 1..=6 {
                    if d1 + d2 >= ms {
                        cond += 1;
                        if d1 == 6 || d2 == 6 {
                            both += 1;
                        }
                    }
                }
            }
            let ans = fmt_frac(both, cond);
            let qtxt = format!("Two fair dice are rolled. Given sum ≥ {ms}, what is the probability at least one die shows a 6?");
            mk_real(
                "prob", "cond_prob", "Probability",
                &["Probability", "Sets & Relations", "Combinatorics"], "Tricky",
                "Shrinking the Dice Grid", qtxt, ans.clone(),
                vec![ans.clone(), format!("{both}/{cond}"), format!("{:.4}", both as f64 / cond as f64)],
                both as f64 / cond as f64,
                vec![
                    Step { eq: format!("Sum ≥ {ms} ⇒ {cond} tiles"), say: format!("Restricting to sum at least {ms} leaves {cond} tiles.") },
                    Step { eq: format!("Contain a 6: {both} tiles"), say: format!("Count how many contain a six: {both}.") },
                    Step { eq: format!("P = {ans}"), say: format!("The conditional probability is {ans}.") },
                ],
                json!({"type": "cond_prob", "min_sum": ms, "cond": cond, "both": both}),
                date,
            )
        }
        "venn_overlap" => {
            let total = *[50, 60, 80, 100].choose(rng).unwrap();
            let neither = *[5, 10, 15].choose(rng).unwrap();
            let union = total - neither;
            let both = *[10, 12, 15, 18, 20].choose(rng).unwrap();
            let only_p = rng.gen_range(10..(union - both - 10).max(11));
            let only_c = union - both - only_p;
            let p = only_p + both;
            let c = only_c + both;
            let qtxt = format!("Out of {total} students, {p} take Physics, {c} take CS, and {neither} take neither. How many take both?");
            mk_real(
                "venn", "venn_overlap", "Sets & Relations",
                &["Sets & Relations", "Probability", "Logic"], "Core",
                "Double-Counted Overlap", qtxt, both.to_string(), vec![both.to_string()], both as f64,
                vec![
                    Step { eq: format!("|P ∪ C| = {total} − {neither} = {union}"), say: "Remove the students taking neither.".into() },
                    Step { eq: format!("|P| + |C| = {}", p + c), say: "Adding both circles double-counts the middle lens.".into() },
                    Step { eq: format!("Both = {} − {union} = {both}", p + c), say: format!("So {both} students take both.") },
                ],
                json!({"type": "venn_overlap", "total": total, "p": p, "c": c, "neither": neither, "both": both}),
                date,
            )
        }
        "vieta_roots" => {
            let s = *[5, 6, 7, 8, 9].choose(rng).unwrap();
            let mut p = *[2, 3, 4, 5, 6].choose(rng).unwrap();
            while s * s - 4 * p <= 0 {
                p = 2;
            }
            let ans = s * s - 2 * p;
            let qtxt = format!("If α, β are roots of  x² − {s}x + {p} = 0, find  α² + β²  (without solving for the roots).");
            mk_real(
                "vieta", "vieta_roots", "Quadratic Equations",
                &["Quadratic Equations", "Algebra", "Number Theory"], "Tricky",
                "Sum of Squared Roots", qtxt, ans.to_string(), vec![ans.to_string()], ans as f64,
                vec![
                    Step { eq: format!("α + β = {s}, αβ = {p}"), say: "Read sum and product straight from Vieta's formulas.".into() },
                    Step { eq: "(α + β)² − 2αβ = α² + β²".into(), say: "Square the sum and subtract twice the product.".into() },
                    Step { eq: format!("= {} − {} = {ans}", s * s, 2 * p), say: format!("The exact value is {ans}.") },
                ],
                json!({"type": "vieta_roots", "s": s, "p": p, "ans": ans}),
                date,
            )
        }
        _ => {
            let cols = *[3, 4, 5].choose(rng).unwrap();
            let rows = *[2, 3, 4].choose(rng).unwrap();
            let ans = comb(cols + rows, rows);
            let qtxt = format!("A bug walks from (0, 0) to ({cols}, {rows}) moving only Right or Up. How many shortest paths exist?");
            mk_real(
                "path", "lattice", "Permutations & Combinations",
                &["Permutations & Combinations", "Pascal's Triangle", "Probability"], "Tricky",
                "Shortest Lattice Paths", qtxt, ans.to_string(), vec![ans.to_string()], ans as f64,
                vec![
                    Step { eq: format!("{cols} Right + {rows} Up = {} moves", cols + rows), say: "Every shortest path has the same total number of moves.".into() },
                    Step { eq: format!("C({}, {rows})", cols + rows), say: format!("Choose which {rows} moves go Up.") },
                    Step { eq: format!("Total = {ans}"), say: format!("There are {ans} distinct shortest paths.") },
                ],
                json!({"type": "lattice", "cols": cols, "rows": rows, "ans": ans}),
                date,
            )
        }
    };
    q
}

pub fn check_answer(q: &Question, user_input: &str) -> bool {
    let norm = |s: &str| {
        s.to_lowercase()
            .replace('−', "-")
            .replace(' ', "")
    };
    let nu = norm(user_input);
    if nu.is_empty() {
        return false;
    }
    if nu == norm(&q.answer_display) || q.accepted.iter().any(|a| norm(a) == nu) {
        return true;
    }
    if q.answer_type == "complex" {
        if let Some([re_t, im_t]) = q.answer_complex {
            // Simple parser for a±bi / bi±a
            let mut rv = 0.0f64;
            let mut iv = 0.0f64;
            let s = nu.replace('-', "+-");
            for part in s.split('+').filter(|p| !p.is_empty()) {
                if let Some(coeff) = part.strip_suffix('i') {
                    iv += match coeff {
                        "" => 1.0,
                        "-" => -1.0,
                        x => match x.parse::<f64>() { Ok(v) => v, Err(_) => return false },
                    };
                } else {
                    match part.parse::<f64>() { Ok(v) => rv += v, Err(_) => return false }
                }
            }
            return (rv - re_t as f64).abs() < 1e-4 && (iv - im_t as f64).abs() < 1e-4;
        }
        return false;
    }
    if let Some(target) = q.answer_numeric {
        if let Some((a, b)) = nu.split_once('/') {
            if let (Ok(na), Ok(nb)) = (a.parse::<f64>(), b.parse::<f64>()) {
                if nb.abs() > 1e-12 {
                    return (na / nb - target).abs() < 1e-3;
                }
            }
        }
        if let Ok(v) = nu.parse::<f64>() {
            return (v - target).abs() < 1e-3;
        }
    }
    false
}
