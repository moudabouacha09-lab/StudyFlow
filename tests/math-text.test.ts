import { describe, expect, it } from "vitest";

import { convertBareLatex, latexToUnicode, parseMathSegments, parseTopLevelFraction } from "../lib/math-text";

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
  it("renders fractions and bare latex", () => {
    expect(parseTopLevelFraction("\\frac{a+b}{2}")?.num).toBe("a+b");
    expect(latexToUnicode("\\frac{1}{4}")).toBe("(1)⁄(4)");
    expect(convertBareLatex("value \\sqrt{2} end")).toContain("√(2)");
  });
});
