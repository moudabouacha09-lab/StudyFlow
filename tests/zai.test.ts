import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeCurriculum, createZaiCompletion } from "../server/aiService";

const originalZaiApiKey = process.env.ZAI_API_KEY;

afterEach(() => {
  process.env.ZAI_API_KEY = originalZaiApiKey;
  vi.restoreAllMocks();
});

describe("Z.AI integration", () => {
  it("sends chat requests to the Z.AI endpoint using ZAI_API_KEY", async () => {
    process.env.ZAI_API_KEY = "test-zai-key";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: "Hello from Z.AI",
            },
          },
        ],
      }),
    });

    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const content = await createZaiCompletion({
      messages: [{ role: "user", content: "Say hello." }],
    });

    expect(content).toBe("Hello from Z.AI");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) {
      throw new Error("Expected fetch to be called");
    }

    const [url, request] = firstCall as [RequestInfo | URL, RequestInit | undefined];
    expect(String(url)).toBe("https://api.z.ai/api/paas/v4/chat/completions");
    expect(request).toBeDefined();
    if (!request) {
      throw new Error("Expected fetch options to be provided");
    }

    const payload = JSON.parse(
      typeof request.body === "string" ? request.body : String(request.body ?? ""),
    );

    expect(request.headers as Record<string, string>).toMatchObject({
      Authorization: "Bearer test-zai-key",
      "Content-Type": "application/json",
    });
    expect(payload.model).toBe("glm-4.6");
  });

  it("parses structured curriculum responses from Z.AI", async () => {
    process.env.ZAI_API_KEY = "test-zai-key";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                lessons: [
                  {
                    name: "Algebra Foundations",
                    description: "Introduce variables and linear equations.",
                    complexity: "medium",
                    weight: 0.8,
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);

    const lessons = await analyzeCurriculum(
      "Mathematics",
      "Algebra Foundations, Variables, Linear Equations",
    );

    expect(lessons).toEqual([
      {
        name: "Algebra Foundations",
        description: "Introduce variables and linear equations.",
        complexity: "medium",
        weight: 0.8,
      },
    ]);
  });
});
