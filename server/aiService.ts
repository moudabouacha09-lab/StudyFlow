import { ENV } from "./_core/env";

type AiProvider = "zai" | "openai" | "anthropic" | "custom";
type ZaiRole = "system" | "user" | "assistant";

type ZaiMessage = {
  role: ZaiRole;
  content: string;
};

type ZaiResponseFormat = {
  type: "json_object" | "text";
};

type OpenAiCompatibleResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
};

type AnthropicResponse = {
  content?: Array<{
    type?: string;
    text?: string;
  }>;
};

type CurriculumLesson = {
  name?: unknown;
  description?: unknown;
  complexity?: unknown;
  weight?: unknown;
  chapterName?: unknown;
};

type StudyLogSubjects = Array<{ id: number; name: string }>;
type StudyLogLessons = Array<{ id: number; name: string; subjectId: number }>;
type StudyLogHint = {
  subjectHint?: { id: number; name: string } | null;
  lessonHint?: { id: number; name: string; subjectId: number } | null;
};

export type AiRuntimeConfig = {
  provider?: string | null;
  apiKey?: string | null;
  modelName?: string | null;
  customEndpoint?: string | null;
};

type WeeklyPlanInput = {
  name: string;
  coefficient: number;
  remainingLessons: string[];
  progress: number;
  recentStudyCount: number;
};

type WeeklyStudyPlan = Record<
  "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday",
  {
    subject: string;
    lesson: string;
    durationMinutes: number;
    focus: string;
  }
>;

const DEFAULT_ENDPOINTS: Record<Exclude<AiProvider, "custom">, string> = {
  zai: "https://api.z.ai/api/paas/v4/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
};

const DEFAULT_MODELS: Record<AiProvider, string> = {
  zai: "glm-4.6",
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-haiku-latest",
  custom: "custom-model",
};

const normalizeName = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

const clampNumber = (value: unknown, minimum: number, maximum: number, fallback: number) => {
  const numericValue = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numericValue)) {
    return fallback;
  }

  return Math.min(maximum, Math.max(minimum, numericValue));
};

const toTrimmedString = (value: unknown, fallback = "") => {
  return typeof value === "string" ? value.trim() : fallback;
};

const buildLessonDescription = (
  subjectName: string,
  description: string,
  chapterName?: string | null,
) => {
  const parts = chapterName ? [`Chapter: ${chapterName}`] : [];
  parts.push(description || `Key lesson from the ${subjectName} curriculum.`);
  return parts.join("\n");
};

function resolveProvider(value?: string | null): AiProvider {
  const normalized = (value || "zai").trim().toLowerCase();
  if (normalized === "openai" || normalized === "anthropic" || normalized === "custom") {
    return normalized;
  }
  return "zai";
}

function resolveApiKey(provider: AiProvider, config?: AiRuntimeConfig) {
  if (config?.apiKey) {
    return config.apiKey;
  }

  if (provider === "openai") {
    return process.env.OPENAI_API_KEY ?? "";
  }

  if (provider === "anthropic") {
    return process.env.ANTHROPIC_API_KEY ?? "";
  }

  return process.env.ZAI_API_KEY || process.env.AI_API_KEY || ENV.zaiApiKey;
}

function resolveAiRuntime(config?: AiRuntimeConfig) {
  const provider = resolveProvider(config?.provider);
  const apiKey = resolveApiKey(provider, config);
  const modelName = config?.modelName?.trim() || DEFAULT_MODELS[provider];
  const endpoint =
    provider === "custom"
      ? config?.customEndpoint?.trim() || ""
      : config?.customEndpoint?.trim() || DEFAULT_ENDPOINTS[provider];

  if (!apiKey) {
    throw new Error(`No API key configured for provider "${provider}"`);
  }

  if (!endpoint) {
    throw new Error(`No endpoint configured for provider "${provider}"`);
  }

  return {
    provider,
    apiKey,
    modelName,
    endpoint,
  };
}

function getJsonInstruction(responseFormat?: ZaiResponseFormat) {
  return responseFormat?.type === "json_object"
    ? "Return only a valid JSON object with no markdown fences."
    : "";
}

function extractAnthropicText(data: AnthropicResponse) {
  const text = data.content
    ?.filter((item) => item.type === "text" && typeof item.text === "string")
    .map((item) => item.text?.trim() || "")
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("Anthropic returned an empty response");
  }

  return text;
}

function extractOpenAiCompatibleText(data: OpenAiCompatibleResponse) {
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error("AI provider returned an empty response");
  }
  return text;
}

export async function createAiCompletion({
  messages,
  responseFormat,
  maxTokens = 2048,
  temperature = 0.2,
  config,
}: {
  messages: ZaiMessage[];
  responseFormat?: ZaiResponseFormat;
  maxTokens?: number;
  temperature?: number;
  config?: AiRuntimeConfig;
}) {
  const runtime = resolveAiRuntime(config);

  if (runtime.provider === "anthropic") {
    const systemMessages = messages.filter((message) => message.role === "system").map((message) => message.content);
    const conversationalMessages = messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "assistant" : "user",
        content: message.content,
      }));

    const response = await fetch(runtime.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": runtime.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: runtime.modelName,
        max_tokens: maxTokens,
        temperature,
        system: [getJsonInstruction(responseFormat), ...systemMessages].filter(Boolean).join("\n\n"),
        messages: conversationalMessages,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => response.statusText);
      throw new Error(`Anthropic request failed (${response.status} ${response.statusText}): ${errorText}`);
    }

    return extractAnthropicText((await response.json()) as AnthropicResponse);
  }

  const adjustedMessages =
    responseFormat?.type === "json_object"
      ? [
          {
            role: "system" as const,
            content: [getJsonInstruction(responseFormat), messages.find((message) => message.role === "system")?.content]
              .filter(Boolean)
              .join("\n\n"),
          },
          ...messages.filter((message) => message.role !== "system"),
        ]
      : messages;

  const response = await fetch(runtime.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${runtime.apiKey}`,
    },
    body: JSON.stringify({
      model: runtime.modelName,
      messages: adjustedMessages,
      max_tokens: maxTokens,
      temperature,
      ...(responseFormat?.type === "json_object" ? { response_format: { type: "json_object" } } : {}),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => response.statusText);
    throw new Error(`AI request failed (${response.status} ${response.statusText}): ${errorText}`);
  }

  return extractOpenAiCompatibleText((await response.json()) as OpenAiCompatibleResponse);
}

export async function createZaiCompletion({
  messages,
  responseFormat,
  maxTokens = 2048,
  temperature = 0.2,
}: {
  messages: ZaiMessage[];
  responseFormat?: ZaiResponseFormat;
  maxTokens?: number;
  temperature?: number;
}) {
  return createAiCompletion({
    messages,
    responseFormat,
    maxTokens,
    temperature,
    config: { provider: "zai" },
  });
}

async function createAiJsonCompletion<T>(messages: ZaiMessage[], config?: AiRuntimeConfig) {
  const content = await createAiCompletion({
    messages,
    responseFormat: { type: "json_object" },
    temperature: 0.1,
    config,
  });

  try {
    return JSON.parse(content) as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to parse AI JSON response: ${message}`);
  }
}

function extractStructuredCurriculumLessons(subjectName: string, curriculumText: string) {
  const lines = curriculumText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const structuredLessons: Array<{ name: string; chapterName: string | null }> = [];
  let currentChapter: string | null = null;

  for (const line of lines) {
    const chapterMatch = line.match(/^chapter\s*:\s*(.+)$/i);
    if (chapterMatch) {
      currentChapter = chapterMatch[1].trim();
      continue;
    }

    const lessonMatch = line.match(/^[-*]\s*lesson\s*:\s*(.+)$/i) ?? line.match(/^lesson\s*:\s*(.+)$/i);
    if (lessonMatch) {
      structuredLessons.push({
        name: lessonMatch[1].trim(),
        chapterName: currentChapter,
      });
      continue;
    }

    if (currentChapter) {
      const chapterBulletMatch = line.match(/^[-*]\s*(.+)$/);
      if (chapterBulletMatch) {
        structuredLessons.push({
          name: chapterBulletMatch[1].trim(),
          chapterName: currentChapter,
        });
      }
    }
  }

  const uniqueStructuredLessons = Array.from(
    new Map(
      structuredLessons
        .filter((lesson) => lesson.name.length > 0)
        .map((lesson) => [
          `${normalizeName(lesson.chapterName ?? "")}::${normalizeName(lesson.name)}`,
          lesson,
        ]),
    ).values(),
  );

  if (uniqueStructuredLessons.length === 0) {
    return [];
  }

  const defaultWeight = Number((1 / uniqueStructuredLessons.length).toFixed(2));

  return uniqueStructuredLessons.map((lesson) => ({
    name: lesson.name,
    description: buildLessonDescription(
      subjectName,
      `Key lesson from the ${subjectName} curriculum.`,
      lesson.chapterName,
    ),
    complexity: "medium" as const,
    weight: defaultWeight,
  }));
}

function fallbackExtractCurriculumLessons(subjectName: string, curriculumText: string) {
  const structuredLessons = extractStructuredCurriculumLessons(subjectName, curriculumText);
  if (structuredLessons.length > 0) {
    return structuredLessons;
  }

  const lines = curriculumText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const lessonCandidates = lines
    .map((line) =>
      line
        .replace(/^[-*]\s*/, "")
        .replace(/^\d+[\).\-\s]+/, "")
        .replace(/^(lesson|lessons|topic|topics|module|modules|unit|units)\s*:?\s*/i, "")
        .trim(),
    )
    .filter((line) => line.length >= 3 && line.length <= 120)
    .filter((line) => !/^subject\s*:/i.test(line))
    .filter((line) => !/^chapter\s*:/i.test(line))
    .filter((line) => !/^curriculum\s*:?\s*$/i.test(line));

  const uniqueLessonNames = Array.from(
    new Map(lessonCandidates.map((line) => [normalizeName(line), line])).values(),
  ).slice(0, 24);

  if (uniqueLessonNames.length === 0) {
    return [];
  }

  const defaultWeight = Number((1 / uniqueLessonNames.length).toFixed(2));

  return uniqueLessonNames.map((lessonName) => ({
    name: lessonName,
    description: buildLessonDescription(
      subjectName,
      `Key lesson from the ${subjectName} curriculum.`,
      null,
    ),
    complexity: "medium" as const,
    weight: defaultWeight,
  }));
}

function findMatchingSubjectFromText(entry: string, subjects: StudyLogSubjects) {
  const normalizedEntry = normalizeName(entry);
  return subjects.find((subject) => normalizedEntry.includes(normalizeName(subject.name))) ?? null;
}

function findMatchingLessonFromText(entry: string, lessons: StudyLogLessons, subjectId?: number | null) {
  const normalizedEntry = normalizeName(entry);
  const exactMatch =
    lessons.find((lesson) => {
      if (subjectId && lesson.subjectId !== subjectId) {
        return false;
      }

      return normalizedEntry.includes(normalizeName(lesson.name));
    }) ?? null;

  if (exactMatch) {
    return exactMatch;
  }

  const entryTokens = normalizedEntry.split(/[^a-z0-9]+/).filter((token) => token.length >= 3);
  let bestMatch: (StudyLogLessons[number] & { score?: number }) | null = null;

  for (const lesson of lessons) {
    if (subjectId && lesson.subjectId !== subjectId) {
      continue;
    }

    const lessonTokens = normalizeName(lesson.name)
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3);

    if (lessonTokens.length === 0) {
      continue;
    }

    const matchedTokens = lessonTokens.filter((token) => entryTokens.includes(token)).length;
    const score = matchedTokens / lessonTokens.length;

    if (score >= 0.6 && (!bestMatch || score > (bestMatch.score ?? 0))) {
      bestMatch = { ...lesson, score };
    }
  }

  return bestMatch ?? null;
}

function deriveProgressFromEntry(entry: string) {
  const percentageMatch = entry.match(/(\d{1,3})\s*%/);
  if (percentageMatch) {
    return clampNumber(Number(percentageMatch[1]), 0, 100, 0);
  }

  const normalizedEntry = normalizeName(entry);
  if (/\b(finished|completed|done|mastered)\b/.test(normalizedEntry)) return 100;
  if (/\b(half|halfway|midway)\b/.test(normalizedEntry)) return 50;
  if (/\b(quarter)\b/.test(normalizedEntry)) return 25;
  if (/\b(reviewed|revised|revision)\b/.test(normalizedEntry)) return 15;
  if (/\b(started|began|begin|intro|introduction)\b/.test(normalizedEntry)) return 10;
  if (/\b(studied|worked on|practiced|covered|read)\b/.test(normalizedEntry)) return 20;
  return 0;
}

function buildFallbackWeeklyPlan(subjects: WeeklyPlanInput[]): WeeklyStudyPlan {
  const sortedSubjects = [...subjects].sort((left, right) => {
    const leftPriority = left.coefficient * 2 + left.remainingLessons.length + Math.max(0, 4 - left.recentStudyCount);
    const rightPriority = right.coefficient * 2 + right.remainingLessons.length + Math.max(0, 4 - right.recentStudyCount);
    return rightPriority - leftPriority;
  });

  const weekdays: Array<keyof WeeklyStudyPlan> = [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
  ];

  const plan = {} as WeeklyStudyPlan;

  weekdays.forEach((day, index) => {
    const subject = sortedSubjects[index % Math.max(sortedSubjects.length, 1)] ?? {
      name: "Review",
      coefficient: 1,
      remainingLessons: ["Weekly review"],
      progress: 0,
      recentStudyCount: 0,
    };

    plan[day] = {
      subject: subject.name,
      lesson: subject.remainingLessons[0] ?? "Consolidate recent lessons",
      durationMinutes: Math.max(35, Math.min(90, 30 + subject.coefficient * 8)),
      focus: subject.progress < 50 ? "Build momentum on weaker topics" : "Reinforce understanding and retention",
    };
  });

  return plan;
}

function buildFallbackPrediction(remainingLessons: number, studyFrequency: number, examDate?: Date | null) {
  const lessonsPerWeek = Math.max(studyFrequency, 1);
  const weeksNeeded = remainingLessons / lessonsPerWeek;
  const predictedCompletionDate = new Date();
  predictedCompletionDate.setDate(predictedCompletionDate.getDate() + Math.ceil(weeksNeeded * 7));
  const daysUntilExam = examDate ? Math.ceil((examDate.getTime() - Date.now()) / 86400000) : null;
  const onTrack = examDate ? predictedCompletionDate <= examDate : true;
  const recommendedLessonsPerWeek =
    examDate && remainingLessons > 0 && daysUntilExam && daysUntilExam > 0
      ? Math.ceil((remainingLessons / daysUntilExam) * 7)
      : Math.max(lessonsPerWeek, 4);

  return {
    predictedCompletionDate,
    recommendedLessonsPerWeek,
    onTrack,
    summary: onTrack
      ? `At your current pace you should finish before the exam.`
      : `At your current pace you may finish late. Increase your pace to about ${recommendedLessonsPerWeek} lessons per week.`,
  };
}

export async function analyzeCurriculum(
  subjectName: string,
  curriculumText: string,
  config?: AiRuntimeConfig,
) {
  try {
    const result = await createAiJsonCompletion<{ lessons?: CurriculumLesson[] }>(
      [
        {
          role: "system",
          content: `You are an expert curriculum planner.
Return a JSON object with a "lessons" array.
Each lesson must include:
- name: short lesson title
- chapterName: optional chapter/module/unit title when the curriculum makes that clear
- description: one concise sentence
- complexity: one of "low", "medium", or "high"
- weight: a number from 0 to 1
Only include lessons that are clearly supported by the curriculum text.`,
        },
        {
          role: "user",
          content: `Subject: ${subjectName}

Curriculum:
${curriculumText}`,
        },
      ],
      config,
    );

    if (!Array.isArray(result.lessons)) {
      return fallbackExtractCurriculumLessons(subjectName, curriculumText);
    }

    const aiLessons = result.lessons
      .map((lesson) => {
        const complexity = toTrimmedString(lesson.complexity, "medium").toLowerCase();
        const name = toTrimmedString(lesson.name);
        const description = toTrimmedString(lesson.description);
        const chapterName = toTrimmedString(lesson.chapterName);

        return {
          name,
          description: buildLessonDescription(
            subjectName,
            description,
            chapterName.length > 0 ? chapterName : null,
          ),
          complexity: complexity === "low" || complexity === "high" ? complexity : "medium",
          weight: clampNumber(lesson.weight, 0, 1, 1),
        } as const;
      })
      .filter((lesson) => lesson.name.length > 0);

    return aiLessons.length > 0 ? aiLessons : fallbackExtractCurriculumLessons(subjectName, curriculumText);
  } catch (error) {
    console.error("[AI] Failed to analyze curriculum:", error);
    return fallbackExtractCurriculumLessons(subjectName, curriculumText);
  }
}

export async function analyzeStudyLog(
  entry: string,
  subjects: StudyLogSubjects,
  lessons: StudyLogLessons,
  hints: StudyLogHint = {},
  config?: AiRuntimeConfig,
) {
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject.name]));
  const subjectList = subjects.map((subject) => `- ${subject.name}`).join("\n");
  const lessonList = lessons
    .map((lesson) => `- ${lesson.name} (Subject: ${subjectById.get(lesson.subjectId) ?? "Unknown"})`)
    .join("\n");

  try {
    const result = await createAiJsonCompletion<{
      detectedSubject?: unknown;
      detectedLesson?: unknown;
      progressPercentage?: unknown;
      confidence?: unknown;
    }>(
      [
        {
          role: "system",
          content: `You analyze natural language study logs against a fixed subject and lesson catalog.
Return a JSON object with:
- detectedSubject: exact subject name from the provided list, or null
- detectedLesson: exact lesson name from the provided list, or null
- progressPercentage: a number from 0 to 100 representing new progress made in this entry
- confidence: a number from 0 to 1
If subject or lesson hints are provided, prioritize them unless the user clearly names something else.
If the entry is ambiguous, use null for the unmatched fields.`,
        },
        {
          role: "user",
          content: `Study entry:
${entry}

Selected subject hint:
${hints.subjectHint?.name ?? "None"}

Selected lesson hint:
${hints.lessonHint?.name ?? "None"}

Available subjects:
${subjectList || "- None"}

Available lessons:
${lessonList || "- None"}`,
        },
      ],
      config,
    );

    const detectedSubjectName = toTrimmedString(result.detectedSubject);
    const detectedLessonName = toTrimmedString(result.detectedLesson);
    const hintedSubject = hints.subjectHint
      ? subjects.find((subject) => subject.id === hints.subjectHint?.id) ?? null
      : null;
    const detectedSubject =
      hintedSubject ??
      subjects.find((subject) => normalizeName(subject.name) === normalizeName(detectedSubjectName)) ??
      findMatchingSubjectFromText(entry, subjects);
    const hintedLesson = hints.lessonHint
      ? lessons.find((lesson) => lesson.id === hints.lessonHint?.id) ?? null
      : null;
    const detectedLesson =
      hintedLesson ??
      lessons.find(
        (lesson) =>
          normalizeName(lesson.name) === normalizeName(detectedLessonName) &&
          (!detectedSubject || lesson.subjectId === detectedSubject.id),
      ) ??
      findMatchingLessonFromText(entry, lessons, detectedSubject?.id ?? hints.subjectHint?.id ?? null);

    const fallbackProgress = deriveProgressFromEntry(entry);

    return {
      detectedSubjectId: detectedSubject?.id ?? null,
      detectedLessonId: detectedLesson?.id ?? null,
      detectedLessonName:
        detectedLesson?.name ??
        (detectedLessonName.length > 0 ? detectedLessonName : hints.lessonHint?.name ?? null),
      progressPercentage: clampNumber(result.progressPercentage, 0, 100, fallbackProgress),
      confidence: clampNumber(result.confidence, 0, 1, 0),
    };
  } catch (error) {
    console.error("[AI] Failed to analyze study log:", error);
    const detectedSubject =
      (hints.subjectHint ? subjects.find((subject) => subject.id === hints.subjectHint?.id) ?? null : null) ??
      findMatchingSubjectFromText(entry, subjects);
    const detectedLesson =
      (hints.lessonHint ? lessons.find((lesson) => lesson.id === hints.lessonHint?.id) ?? null : null) ??
      findMatchingLessonFromText(entry, lessons, detectedSubject?.id ?? hints.subjectHint?.id ?? null);

    return {
      detectedSubjectId: detectedSubject?.id ?? null,
      detectedLessonId: detectedLesson?.id ?? null,
      detectedLessonName: detectedLesson?.name ?? hints.lessonHint?.name ?? null,
      progressPercentage: deriveProgressFromEntry(entry),
      confidence: detectedLesson || detectedSubject ? 0.55 : 0,
    };
  }
}

export async function generateStudyRecommendations(
  subjectName: string,
  completedLessons: string[],
  remainingLessons: string[],
  studyHistory: string[],
  config?: AiRuntimeConfig,
) {
  try {
    const result = await createAiJsonCompletion<{
      nextLesson?: unknown;
      dailyGoal?: unknown;
      tips?: unknown;
      recommendedStudyTime?: unknown;
      motivation?: unknown;
    }>(
      [
        {
          role: "system",
          content: `You are a practical study coach.
Return a JSON object with:
- nextLesson: the best next lesson to focus on
- dailyGoal: a realistic one-day target
- recommendedStudyTime: a study duration like "45 minutes"
- motivation: one short motivational message
- tips: an array with exactly 3 concise study tips`,
        },
        {
          role: "user",
          content: `Subject: ${subjectName}

Completed lessons:
${completedLessons.join("\n") || "- None"}

Remaining lessons:
${remainingLessons.join("\n") || "- None"}

Recent study history:
${studyHistory.join("\n") || "- None"}`,
        },
      ],
      config,
    );

    const tips = Array.isArray(result.tips)
      ? result.tips.map((tip) => toTrimmedString(tip)).filter((tip) => tip.length > 0).slice(0, 3)
      : [];

    return {
      nextLesson: toTrimmedString(result.nextLesson, remainingLessons[0] ?? "Continue studying"),
      dailyGoal: toTrimmedString(result.dailyGoal, "Study for 30 minutes"),
      recommendedStudyTime: toTrimmedString(result.recommendedStudyTime, "45 minutes"),
      motivation: toTrimmedString(result.motivation, "Progress compounds when you stay consistent."),
      tips,
    };
  } catch (error) {
    console.error("[AI] Failed to generate recommendations:", error);
    return {
      nextLesson: remainingLessons[0] ?? "Continue studying",
      dailyGoal: "Study for 30 minutes",
      recommendedStudyTime: "45 minutes",
      motivation: "Stay consistent. Small sessions still move you forward.",
      tips: [],
    };
  }
}

export async function generateWeeklyStudyPlan(
  subjects: WeeklyPlanInput[],
  studyHistory: string[],
  examDate?: Date | null,
  config?: AiRuntimeConfig,
) {
  const fallbackPlan = buildFallbackWeeklyPlan(subjects);

  try {
    const result = await createAiJsonCompletion<Partial<WeeklyStudyPlan>>(
      [
        {
          role: "system",
          content: `You are an AI study planner.
Return a JSON object with keys monday, tuesday, wednesday, thursday, friday, saturday, sunday.
Each day must contain:
- subject
- lesson
- durationMinutes
- focus
Balance high coefficient subjects with weaker progress and nearing exam pressure.`,
        },
        {
          role: "user",
          content: `Exam date: ${examDate ? examDate.toISOString().slice(0, 10) : "Not set"}

Subjects:
${subjects
  .map(
    (subject) =>
      `- ${subject.name} | coefficient ${subject.coefficient} | progress ${Math.round(subject.progress)}% | recent study ${subject.recentStudyCount} | remaining lessons: ${subject.remainingLessons.join(", ") || "None"}`,
  )
  .join("\n")}

Recent study history:
${studyHistory.join("\n") || "- None"}`,
        },
      ],
      config,
    );

    return {
      ...fallbackPlan,
      ...Object.fromEntries(
        Object.entries(result).map(([day, entry]) => [
          day,
          {
            subject: toTrimmedString((entry as any)?.subject, fallbackPlan[day as keyof WeeklyStudyPlan]?.subject),
            lesson: toTrimmedString((entry as any)?.lesson, fallbackPlan[day as keyof WeeklyStudyPlan]?.lesson),
            durationMinutes: clampNumber((entry as any)?.durationMinutes, 20, 120, fallbackPlan[day as keyof WeeklyStudyPlan]?.durationMinutes ?? 45),
            focus: toTrimmedString((entry as any)?.focus, fallbackPlan[day as keyof WeeklyStudyPlan]?.focus),
          },
        ]),
      ),
    } as WeeklyStudyPlan;
  } catch (error) {
    console.error("[AI] Failed to generate weekly study plan:", error);
    return fallbackPlan;
  }
}

export async function predictCompletionDate(
  remainingLessons: number,
  studyFrequency: number,
  examDate?: Date | null,
  config?: AiRuntimeConfig,
) {
  const fallbackPrediction = buildFallbackPrediction(remainingLessons, studyFrequency, examDate);

  try {
    const result = await createAiJsonCompletion<{
      summary?: unknown;
      recommendedLessonsPerWeek?: unknown;
      onTrack?: unknown;
    }>(
      [
        {
          role: "system",
          content: `You are an academic progress predictor.
Return a JSON object with:
- summary: a short prediction message
- recommendedLessonsPerWeek: a number
- onTrack: true or false`,
        },
        {
          role: "user",
          content: `Remaining lessons: ${remainingLessons}
Current study speed (lessons or logs per week): ${studyFrequency}
Exam date: ${examDate ? examDate.toISOString().slice(0, 10) : "Not set"}
Fallback prediction: ${fallbackPrediction.summary}`,
        },
      ],
      config,
    );

    return {
      ...fallbackPrediction,
      recommendedLessonsPerWeek: clampNumber(
        result.recommendedLessonsPerWeek,
        1,
        50,
        fallbackPrediction.recommendedLessonsPerWeek,
      ),
      onTrack:
        typeof result.onTrack === "boolean" ? result.onTrack : fallbackPrediction.onTrack,
      summary: toTrimmedString(result.summary, fallbackPrediction.summary),
    };
  } catch (error) {
    console.error("[AI] Failed to predict completion date:", error);
    return fallbackPrediction;
  }
}

export async function generateWeeklyReport(
  studiedSubjects: string[],
  lessonsCompleted: number,
  progressGained: number,
  consistencyScore: number,
  studyDays: number,
  config?: AiRuntimeConfig,
) {
  try {
    return await createAiCompletion({
      messages: [
        {
          role: "system",
          content: "You are a motivational study coach. Write a warm, constructive weekly report in under 150 words.",
        },
        {
          role: "user",
          content: `Weekly report data:
- Subjects studied: ${studiedSubjects.join(", ") || "None"}
- Lessons completed: ${lessonsCompleted}
- Progress gained: ${progressGained}%
- Consistency: ${consistencyScore}%
- Study days: ${studyDays}/7`,
        },
      ],
      maxTokens: 400,
      temperature: 0.6,
      config,
    });
  } catch (error) {
    console.error("[AI] Failed to generate weekly report:", error);
    return "Great week of studying. Keep the rhythm and keep pushing your strongest subjects and your weakest ones together.";
  }
}
