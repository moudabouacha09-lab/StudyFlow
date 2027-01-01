/**
 * Offline native math rendering helpers (no WebView / KaTeX / network).
 * Parses $...$, $$...$$, \(...\), \[...\] and bare LaTeX commands commonly
 * produced by the Architect / vault notes, converting them to readable
 * Unicode math: sqrt -> √, fractions, exponents, subscripts, Greek, etc.
 */
export type MathSegment = { type: "text" | "math"; value: string; display: boolean };

const COMMANDS: Record<string, string> = {
  alpha:"α",beta:"β",gamma:"γ",delta:"δ",epsilon:"ε",zeta:"ζ",eta:"η",theta:"θ",
  lambda:"λ",mu:"μ",nu:"ν",xi:"ξ",pi:"π",rho:"ρ",sigma:"σ",tau:"τ",phi:"φ",
  chi:"χ",psi:"ψ",omega:"ω",Gamma:"Γ",Delta:"Δ",Theta:"Θ",Lambda:"Λ",Xi:"Ξ",
  Pi:"Π",Sigma:"Σ",Phi:"Φ",Psi:"Ψ",Omega:"Ω",infty:"∞",partial:"∂",nabla:"∇",
  le:"≤",leq:"≤",ge:"≥",geq:"≥",ne:"≠",neq:"≠",approx:"≈",equiv:"≡",sim:"∼",
  times:"×",cdot:"·",div:"÷",pm:"±",mp:"∓",to:"→",rightarrow:"→",leftarrow:"←",
  Rightarrow:"⇒",Leftrightarrow:"⇔",in:"∈",notin:"∉",subset:"⊂",subseteq:"⊆",
  cup:"∪",cap:"∩",emptyset:"∅",forall:"∀",exists:"∃",sum:"∑",prod:"∏",
  int:"∫",lim:"lim",sup:"sup",inf:"inf",max:"max",min:"min",log:"log",ln:"ln",
  sin:"sin",cos:"cos",tan:"tan",exp:"exp",deg:"°",angle:"∠",perp:"⊥",
  parallel:"∥",ldots:"…",cdots:"⋯",prime:"′",circ:"∘",star:"★",
};
const SUP: Record<string,string> = {"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","+":"⁺","-":"⁻","=":"⁼","(":"⁽",")":"⁾","n":"ⁿ","i":"ⁱ","x":"ˣ","y":"ʸ","a":"ᵃ","b":"ᵇ","c":"ᶜ","d":"ᵈ","e":"ᵉ","k":"ᵏ","m":"ᵐ","p":"ᵖ","t":"ᵗ","*":"*","/":"ᐟ"};
const SUB: Record<string,string> = {"0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉","+":"₊","-":"₋","=":"₌","(":"₍",")":"₎","a":"ₐ","e":"ₑ","h":"ₕ","i":"ᵢ","j":"ⱼ","k":"ₖ","l":"ₗ","m":"ₘ","n":"ₙ","o":"ₒ","p":"ₚ","r":"ᵣ","s":"ₛ","t":"ₜ","u":"ᵤ","v":"ᵥ","x":"ₓ"};

function readBraced(s: string, start: number): { inner: string; end: number } | null {
  if (s[start] !== "{") return null;
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}") { depth--; if (depth === 0) return { inner: s.slice(start + 1, i), end: i + 1 }; }
  }
  return null;
}

/** Split a display formula around its first top-level \frac{a}{b}, if any. */
export function parseTopLevelFraction(s: string): { before: string; num: string; den: string; after: string } | null {
  const m = /\\[dt]?frac\s*/.exec(s);
  if (!m) return null;
  const a = readBraced(s, m.index + m[0].length);
  if (!a) return null;
  const b = readBraced(s, a.end);
  if (!b) return null;
  return { before: s.slice(0, m.index), num: a.inner, den: b.inner, after: s.slice(b.end) };
}

export function latexToUnicode(input: string): string {
  let s = input;
  for (let guard = 0; guard < 40; guard++) {
    const frac = parseTopLevelFraction(s);
    if (frac) { s = `${frac.before}(${latexToUnicode(frac.num)})⁄(${latexToUnicode(frac.den)})${frac.after}`; continue; }
    const sqrt = /\\sqrt\s*(?:\[([^\]]*)\])?\s*/.exec(s);
    if (sqrt) {
      const arg = readBraced(s, sqrt.index + sqrt[0].length);
      if (arg) {
        const root = sqrt[1] ? latexToUnicode(sqrt[1]) : "";
        s = `${s.slice(0, sqrt.index)}${root ? root + "√" : "√"}(${latexToUnicode(arg.inner)})${s.slice(arg.end)}`;
        continue;
      }
    }
    const wrap = /\\(?:text|textbf|textit|mathrm|mathbf|mathit|operatorname|boxed)\s*/.exec(s);
    if (wrap) {
      const arg = readBraced(s, wrap.index + wrap[0].length);
      if (arg) { s = `${s.slice(0, wrap.index)}${latexToUnicode(arg.inner)}${s.slice(arg.end)}`; continue; }
    }
    break;
  }
  s = s.replace(/\\(?:left|right|big|Big|bigg|Bigg|displaystyle|limits)\b/g, "");
  s = s.replace(/\\[,;:! ]/g, " ").replace(/\\\\/g, "\n");
  s = s.replace(/\^\{([^{}]*)\}/g, (_m, g: string) => [...latexToUnicode(g)].map((c) => SUP[c] ?? c).join(""));
  s = s.replace(/_\{([^{}]*)\}/g, (_m, g: string) => [...latexToUnicode(g)].map((c) => SUB[c] ?? c).join(""));
  s = s.replace(/\^([A-Za-z0-9+\-])/g, (_m, g: string) => SUP[g] ?? g);
  s = s.replace(/_([A-Za-z0-9+\-])/g, (_m, g: string) => SUB[g] ?? g);
  s = s.replace(/\\([A-Za-z]+)/g, (_m, g: string) => COMMANDS[g] ?? g);
  return s.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

/** Convert bare LaTeX commands left in plain text (no $ delimiters). */
export function convertBareLatex(text: string): string {
  if (!/\\[A-Za-z]+|[\^_]\{/.test(text)) return text;
  return text.replace(/\\[dt]?frac\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\\sqrt\s*(?:\[[^\]]*\])?\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\\[A-Za-z]+|[\^_]\{[^{}]*\}/g,
    (m) => latexToUnicode(m));
}

export function parseMathSegments(text: string): MathSegment[] {
  const out: MathSegment[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push({ type: "text", value: text.slice(last, m.index), display: false });
    const display = m[1] !== undefined || m[3] !== undefined;
    out.push({ type: "math", value: (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").trim(), display });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", value: text.slice(last), display: false });
  return out.length ? out : [{ type: "text", value: text, display: false }];
}
