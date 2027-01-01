import { describe, expect, it } from "vitest";

import { convertBareLatex, latexToUnicode, parseMathNodes, parseMathSegments, parseTopLevelFraction } from "../lib/math-text";

describe("native math rendering", () => {
  it("parses inline and display math", () => {
    const segs = parseMathSegments("a $x^2$ b $$\\frac{1}{2}$$");
    expect(segs.map((s) => s.type)).toEqual(["text", "math", "text", "math"]);
    expect(segs[3].display).toBe(true);
  });
  it("renders sqrt, exponents, subscripts, greek", () => {
    expect(latexToUnicode("\\sqrt{x^2+1}")).toBe("√(x²+1)");
    expect(latexToUnicode("u_n \\to \\infty")).toContain("uₙ");
    expect(latexToUnicode("\\alpha \\le \\pi")).toBe("α ≤ π");
    expect(latexToUnicode("e^{-x}")).toBe("e⁻ˣ");
  });
  it("renders fractions as glyphs, never (1)/(4)", () => {
    expect(parseTopLevelFraction("\\frac{a+b}{2}")?.num).toBe("a+b");
    expect(latexToUnicode("\\frac{1}{4}")).toBe("¼");
    expect(latexToUnicode("\\frac{1}{2}")).toBe("½");
    expect(latexToUnicode("\\frac{2}{7}")).toBe("²⁄₇");
    expect(latexToUnicode("\\frac{x+1}{2}")).toBe("(x+1)⁄2");
    expect(convertBareLatex("value \\sqrt{2} end")).toContain("√(2)");
  });
  it("keeps sup/inf subscripts as nodes (inf_y is not infy)", () => {
    const nodes = parseMathNodes("\\sup_x \\inf_y (x-y)^2 = \\frac{1}{4}");
    expect(nodes).toContainEqual({ type: "text", value: "sup", operator: true });
    expect(nodes).toContainEqual({ type: "sub", value: "x" });
    expect(nodes).toContainEqual({ type: "text", value: "inf", operator: true });
    expect(nodes).toContainEqual({ type: "sub", value: "y" });
    expect(nodes).toContainEqual({ type: "sup", value: "2" });
    expect(nodes).toContainEqual({ type: "frac", num: "1", den: "4" });
    expect(latexToUnicode("\\sup_x \\inf_y (x-y)^2 = \\frac{1}{4}")).toBe("supₓ infᵧ (x-y)² = ¼");
  });
  it("keeps inline spacing around math and punctuation", () => {
    const segs = parseMathSegments("$\\inf_y \\sup_x (x-y)^2 = \\frac{1}{4}$, best $y=\\frac{1}{2}$");
    expect(segs.map((s) => s.type)).toEqual(["math", "text", "math"]);
    expect(segs[1].value).toBe(", best ");
    expect(latexToUnicode("y=\\frac{1}{2}")).toBe("y = ½");
    expect(convertBareLatex("\\inf_y (x-y)^2")).toBe("infᵧ (x-y)²");
    expect(convertBareLatex("sup_x inf_y")).toBe("supₓ infᵧ");
  });
});
