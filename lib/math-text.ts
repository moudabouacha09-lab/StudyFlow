/**
 * Offline native math rendering helpers (no WebView / KaTeX / network).
 * Parses $...$, $$...$$, \(...\), \[...\] and bare LaTeX commands commonly
 * produced by the Architect / vault notes.
 *
 * Inline math is parsed into nodes (text / sub / sup / frac) so the renderer
 * can flow it inside ONE <Text> with real smaller-font sub/superscripts.
 * That matters for letters with no Unicode subscript glyph (y, b, c, d, f,
 * g, q, w, z): \inf_y must not collapse to "infy".
 * latexToUnicode() remains as the plain-string fallback (¼, x², uₙ, ...).
 */
export type MathSegment = { type: "text" | "math"; value: string; display: boolean };
export type MathNode =
  | { type: "text"; value: string; operator?: boolean }
  | { type: "sub" | "sup"; value: string }
  | { type: "frac"; num: string; den: string };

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
/** Upright operator names: sup, inf, lim, ... (never italicised). */
const OPERATORS = new Set(["lim","sup","inf","max","min","log","ln","sin","cos","tan","exp"]);
const SUP: Record<string,string> = {"0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹","+":"⁺","-":"⁻","=":"⁼","(":"⁽",")":"⁾","n":"ⁿ","i":"ⁱ","x":"ˣ","y":"ʸ","a":"ᵃ","b":"ᵇ","c":"ᶜ","d":"ᵈ","e":"ᵉ","k":"ᵏ","m":"ᵐ","p":"ᵖ","t":"ᵗ","*":"*","/":"ᐟ"};
const SUB: Record<string,string> = {"0":"₀","1":"₁","2":"₂","3":"₃","4":"₄","5":"₅","6":"₆","7":"₇","8":"₈","9":"₉","+":"₊","-":"₋","=":"₌","(":"₍",")":"₎","a":"ₐ","e":"ₑ","h":"ₕ","i":"ᵢ","j":"ⱼ","k":"ₖ","l":"ₗ","m":"ₘ","n":"ₙ","o":"ₒ","p":"ₚ","r":"ᵣ","s":"ₛ","t":"ₜ","u":"ᵤ","v":"ᵥ","x":"ₓ"};
/** Plain-string fallback only; the renderer uses real sub/sup nodes instead. */
const SUB_FALLBACK: Record<string,string> = { y:"ᵧ", b:"ᵦ" };
const FRACTION_GLYPHS: Record<string,string> = {
  "1/2":"½","1/3":"⅓","2/3":"⅔","1/4":"¼","3/4":"¾","1/5":"⅕","2/5":"⅖",
  "3/5":"⅗","4/5":"⅘","1/6":"⅙","5/6":"⅚","1/7":"⅐","1/8":"⅛","3/8":"⅜",
  "5/8":"⅝","7/8":"⅞","1/9":"⅑","1/10":"⅒",
};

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

/** ½-style glyph for a simple numeric fraction, else null. */
export function fractionGlyph(num: string, den: string): string | null {
  return FRACTION_GLYPHS[`${latexToUnicode(num)}/${latexToUnicode(den)}`] ?? null;
}

/** Real Unicode script glyphs (x², supₓ) when every char has one, else null. */
export function scriptGlyph(value: string, kind: "sub" | "sup"): string | null {
  const plain = latexToUnicode(value);
  const map = kind === "sup" ? SUP : SUB;
  if (!plain || ![...plain].every((c) => map[c])) return null;
  return [...plain].map((c) => map[c]).join("");
}

function scriptToUnicode(value: string, map: Record<string,string>): string | null {
  const plain = latexToUnicode(value);
  if (!plain || ![...plain].every((c) => map[c] ?? SUB_FALLBACK[c])) return null;
  return [...plain].map((c) => map[c] ?? SUB_FALLBACK[c]).join("");
}

function normalizeSpacing(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/\s*([=<>≤≥≠≈≡])\s*/g, " $1 ")
    .replace(/\s+([,.;:!?%)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1");
}

/** Parse one math expression (no $ delimiters) into renderable nodes. */
export function parseMathNodes(input: string): MathNode[] {
  const nodes: MathNode[] = [];
  let buf = "";
  const flush = () => {
    if (buf) { nodes.push({ type: "text", value: normalizeSpacing(buf) }); buf = ""; }
  };
  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    const frac = /^\\[dt]?frac\s*/.exec(rest);
    if (frac) {
      const a = readBraced(input, i + frac[0].length);
      const b = a ? readBraced(input, a.end) : null;
      if (a && b) { flush(); nodes.push({ type: "frac", num: a.inner, den: b.inner }); i = b.end; continue; }
    }
    const sqrt = /^\\sqrt\s*(?:\[([^\]]*)\])?\s*/.exec(rest);
    if (sqrt) {
      const arg = readBraced(input, i + sqrt[0].length);
      if (arg) {
        buf += `${sqrt[1] ? latexToUnicode(sqrt[1]) : ""}√(`;
        flush();
        nodes.push(...parseMathNodes(arg.inner));
        buf = ")";
        i = arg.end;
        continue;
      }
      buf += "√"; i += sqrt[0].length; continue;
    }
    const wrap = /^\\(?:text|textbf|textit|mathrm|mathbf|mathit|operatorname|boxed)\s*/.exec(rest);
    if (wrap) {
      const arg = readBraced(input, i + wrap[0].length);
      if (arg) { flush(); nodes.push(...parseMathNodes(arg.inner)); i = arg.end; continue; }
    }
    if (/^\\(?:left|right|big|Big|bigg|Bigg|displaystyle|limits)\b/.test(rest)) {
      i += /^\\[A-Za-z]+/.exec(rest)![0].length; continue;
    }
    if (/^\\[,;:! ]/.test(rest)) { buf += " "; i += 2; continue; }
    if (rest.startsWith("\\\\")) { buf += "\n"; i += 2; continue; }
    const cmd = /^\\([A-Za-z]+)/.exec(rest);
    if (cmd) {
      const name = cmd[1];
      if (OPERATORS.has(name)) { flush(); nodes.push({ type: "text", value: name, operator: true }); }
      else buf += COMMANDS[name] ?? name;
      i += cmd[0].length;
      // A space after a command is a terminator, not output spacing,
      // unless a script follows (\inf _y) or it separates two symbols.
      if (input[i] === " " && !/[_^]/.test(input[i + 1] ?? "")) {
        // keep one space only before a following word/operator/command
        if (/[A-Za-z\\]/.test(input[i + 1] ?? "")) buf += " ";
        i++;
      }
      continue;
    }
    const ch = input[i];
    if (ch === "^" || ch === "_") {
      const braced = readBraced(input, i + 1);
      const single = braced ? null : /^\\[A-Za-z]+|./.exec(input.slice(i + 1))?.[0];
      const value = braced ? braced.inner : single ?? "";
      if (value) {
        flush();
        nodes.push({ type: ch === "^" ? "sup" : "sub", value });
        i = braced ? braced.end : i + 1 + value.length;
        continue;
      }
    }
    if (ch === "{") {
      const group = readBraced(input, i);
      if (group) { flush(); nodes.push(...parseMathNodes(group.inner)); i = group.end; continue; }
    }
    if (ch === "}") { i++; continue; }
    buf += ch;
    i++;
  }
  flush();
  // Trim only the outer edges; inner spacing (", best", " = ") is preserved.
  const first = nodes[0];
  if (first?.type === "text") first.value = first.value.replace(/^\s+/, "");
  const last = nodes[nodes.length - 1];
  if (last?.type === "text") last.value = last.value.replace(/\s+$/, "");
  return nodes.filter((n) => n.type !== "text" || n.value !== "");
}

export function latexToUnicode(input: string): string {
  const out = parseMathNodes(input).map((node) => {
    if (node.type === "text") return node.value;
    if (node.type === "sup") return scriptToUnicode(node.value, SUP) ?? `^(${latexToUnicode(node.value)})`;
    if (node.type === "sub") return scriptToUnicode(node.value, SUB) ?? `_(${latexToUnicode(node.value)})`;
    const glyph = fractionGlyph(node.num, node.den);
    if (glyph) return glyph;
    const num = latexToUnicode(node.num);
    const den = latexToUnicode(node.den);
    if (/^[A-Za-z0-9]+$/.test(num) && /^[A-Za-z0-9]+$/.test(den)) {
      const numSup = scriptToUnicode(node.num, SUP);
      const denSub = scriptToUnicode(node.den, SUB);
      if (numSup && denSub) return `${numSup}⁄${denSub}`;
    }
    const wrapNum = /^[A-Za-z0-9]+$/.test(num) ? num : `(${num})`;
    const wrapDen = /^[A-Za-z0-9]+$/.test(den) ? den : `(${den})`;
    return `${wrapNum}⁄${wrapDen}`;
  }).join("");
  return normalizeSpacing(out).trim();
}

/** Convert bare LaTeX commands left in plain text (no $ delimiters). */
export function convertBareLatex(text: string): string {
  if (!/\\[A-Za-z]+|[\^_]\{|\b(?:sup|inf|lim|max|min)_[A-Za-z0-9]/.test(text)) return text;
  return text
    .replace(/\\[dt]?frac\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\\sqrt\s*(?:\[[^\]]*\])?\s*\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\\[A-Za-z]+(?:[_^](?:\{[^{}]*\}|[A-Za-z0-9]))?|[\^_]\{[^{}]*\}|[\^_][A-Za-z0-9]/g,
      (m) => latexToUnicode(m))
    .replace(/\b(sup|inf|lim|max|min)_([A-Za-z0-9])/g,
      (_m, op: string, sub: string) => `${op}${SUB[sub] ?? SUB_FALLBACK[sub] ?? sub}`);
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
