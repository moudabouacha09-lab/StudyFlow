/**
 * BAC Master Plan — 26-day study schedule (May 9 → June 3, 2026)
 *
 * Each day is an array of study blocks. Fields are mapped to
 * the existing HunterMission schema consumed by hunter-context.
 *
 * Field mapping:
 *   subject  → HunterMission.subject  (Arabic display label)
 *   task     → HunterMission.title    (Arabic task description)
 *   period   → stored as-is, parsed by caller into startTime/endTime if needed
 *   event    → HunterMission.event    (mapped to HunterMissionEvent union)
 */

import type { HunterMissionEvent } from "@/lib/hunter-system";

export type BacMasterPlanEntry = {
  /** Arabic subject label — stored as HunterMission.subject */
  subject: string;
  /** Arabic task description — stored as HunterMission.title */
  task: string;
  /** Time range string, e.g. "06:00 - 08:00" */
  period: string;
  /** Mapped to closest existing HunterMissionEvent */
  event: HunterMissionEvent;
};

/** START_DATE is May 9 2026 — dayIndex 0 corresponds to this date. */
export const BAC_MASTER_PLAN_START = "2026-05-09";

/**
 * Master plan: BAC_MASTER_PLAN[dayIndex] = array of study blocks for that day.
 * 26 days total (index 0 = May 9, index 25 = June 3).
 */
export const BAC_MASTER_PLAN: BacMasterPlanEntry[][] = [
  // Day 0 (May 9)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ خرائط", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "دراسة", period: "10:30 - 13:30", event: "science" },
    { subject: "رياضيات / فيزياء", task: "تطبيقات", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة إنجليزية / فرنسية", task: "مراجعة", period: "18:00 - 19:30", event: "languages" },
  ],
  // Day 1 (May 10)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "منهجية وأفكار", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "تمارين شاملة", period: "13:30 - 16:30", event: "physics" },
    { subject: "لغة عربية", task: "مراجعة", period: "17:00 - 18:00", event: "languages" },
    { subject: "فلسفة", task: "حجج ومقالات", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 2 (May 11)
  [
    { subject: "شريعة إسلامية", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تفكيك وضعيات", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "دوال ومتتاليات", period: "13:30 - 16:30", event: "maths" },
  ],
  // Day 3 (May 12)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تحليل استدلالي", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "مواضيع بكالوريا", period: "13:30 - 16:30", event: "physics" },
    { subject: "فلسفة", task: "استقصاء بالوضع", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 4 (May 13)
  [
    { subject: "شريعة إسلامية", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تمارين المسعى", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "أعداد مركبة/احتمالات", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة عربية", task: "حل موضوع", period: "17:00 - 19:30", event: "languages" },
    { subject: "لغة إنجليزية", task: "فقرات وقواعد", period: "20:00 - 22:30", event: "languages" },
  ],
  // Day 5 (May 14)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "فيزياء", task: "ميكانيك / أكسدة وإرجاع", period: "08:30 - 11:30", event: "physics" },
    { subject: "رياضيات", task: "موضوع كامل بالوقت", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة فرنسية", task: "نصوص وبناء فكري", period: "17:00 - 19:30", event: "languages" },
    { subject: "علوم طبيعية", task: "حل موضوع كامل", period: "20:00 - 22:30", event: "science" },
  ],
  // Day 6 (May 15)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "المراجعة الاسترجاعية", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تثبيت الأفكار", period: "08:30 - 11:30", event: "science" },
    { subject: "فلسفة", task: "كتاب مقال", period: "14:00 - 17:00", event: "humanities" },
  ],
  // Day 7 (May 16)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ خرائط", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "دراسة", period: "10:30 - 13:30", event: "science" },
    { subject: "رياضيات / فيزياء", task: "تحدي السرعة", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة إنجليزية / فرنسية", task: "مراجعة لغات", period: "18:00 - 19:30", event: "languages" },
  ],
  // Day 8 (May 17)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "وحدة المناعة", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "تمارين مكثفة", period: "13:30 - 16:30", event: "physics" },
    { subject: "لغة عربية", task: "مراجعة", period: "17:00 - 18:00", event: "languages" },
    { subject: "فلسفة", task: "مقالات الجدل", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 9 (May 18)
  [
    { subject: "شريعة إسلامية", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "مواضيع", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "دوال ومتتاليات", period: "13:30 - 16:30", event: "maths" },
  ],
  // Day 10 (May 19)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "وحدة الاتصال العصبي", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "أفكار البكالوريا", period: "13:30 - 16:30", event: "physics" },
    { subject: "فلسفة", task: "منهجية تحليل النص", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 11 (May 20)
  [
    { subject: "شريعة إسلامية", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تمارين", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "تمارين استنتاجية", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة عربية", task: "إعراب الجمل", period: "17:00 - 19:30", event: "languages" },
    { subject: "لغة إنجليزية", task: "حل مواضيع", period: "20:00 - 22:30", event: "languages" },
  ],
  // Day 12 (May 21)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "فيزياء", task: "ظواهر كهربائية", period: "08:30 - 11:30", event: "physics" },
    { subject: "رياضيات", task: "موضوع بكالوريا", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة فرنسية", task: "حل موضوع كامل", period: "17:00 - 19:30", event: "languages" },
    { subject: "علوم طبيعية", task: "موضوع كامل", period: "20:00 - 22:30", event: "science" },
  ],
  // Day 13 (May 22)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "المراجعة الاسترجاعية", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "استكمال", period: "08:30 - 11:30", event: "science" },
    { subject: "فلسفة", task: "كتابة مقال", period: "14:00 - 17:00", event: "humanities" },
  ],
  // Day 14 (May 23)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ خرائط", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "دراسة", period: "10:30 - 13:30", event: "science" },
    { subject: "رياضيات / فيزياء", task: "مواضيع مقترحة", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة إنجليزية / فرنسية", task: "مراجعة الأخطاء", period: "18:00 - 19:30", event: "languages" },
  ],
  // Day 15 (May 24)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "التركيب الضوئي", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "تمارين تجريبية", period: "13:30 - 16:30", event: "physics" },
    { subject: "لغة عربية", task: "مراجعة", period: "17:00 - 18:00", event: "languages" },
    { subject: "فلسفة", task: "مراجعة نهائية للمقالات", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 16 (May 25)
  [
    { subject: "شريعة إسلامية", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "مواضيع", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "مواضيع بكالوريا سابقة", period: "13:30 - 16:30", event: "maths" },
  ],
  // Day 17 (May 26)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "معالجة نصوص علمية", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "تمارين دمج الوحدات", period: "13:30 - 16:30", event: "physics" },
    { subject: "فلسفة", task: "تطبيقات سريعة", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 18 (May 27)
  [
    { subject: "شريعة إسلامية", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تمارين", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "أفكار صعبة", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة عربية", task: "تطبيقات شاملة", period: "17:00 - 19:30", event: "languages" },
    { subject: "لغة إنجليزية", task: "فقرات إدماجية", period: "20:00 - 22:30", event: "languages" },
  ],
  // Day 19 (May 28)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ", period: "06:00 - 08:00", event: "humanities" },
    { subject: "فيزياء", task: "التحولات النووية", period: "08:30 - 11:30", event: "physics" },
    { subject: "رياضيات", task: "موضوع بكالوريا", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة فرنسية", task: "مراجعة القواعد", period: "17:00 - 19:30", event: "languages" },
    { subject: "علوم طبيعية", task: "موضوع كامل", period: "20:00 - 22:30", event: "science" },
  ],
  // Day 20 (May 29)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "مراجعة شاملة", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "موضوع شامل", period: "08:30 - 11:30", event: "science" },
    { subject: "فلسفة", task: "كتابة مقال", period: "14:00 - 17:00", event: "humanities" },
  ],
  // Day 21 (May 30)
  [
    { subject: "تاريخ وجغرافيا", task: "حفظ خرائط", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "دراسة", period: "10:30 - 13:30", event: "science" },
    { subject: "رياضيات", task: "موضوع للسرعة", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة إنجليزية / فرنسية", task: "مراجعة لغات", period: "18:00 - 19:30", event: "languages" },
  ],
  // Day 22 (May 31)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "مراجعة حفظ عامة", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "حلول وأفكار", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "موضوع نهائي للسرعة", period: "13:30 - 16:30", event: "physics" },
    { subject: "لغة عربية", task: "مراجعة", period: "17:00 - 18:00", event: "languages" },
    { subject: "فلسفة", task: "عناصر الخاتمة", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 23 (June 1)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "مراجعة حفظ عامة", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "مواضيع مقترحة", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات", task: "مراجعة شاملة للملخصات", period: "13:30 - 16:30", event: "maths" },
  ],
  // Day 24 (June 2)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "مراجعة حفظ عامة", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "تحليل استدلال", period: "08:30 - 11:30", event: "science" },
    { subject: "فيزياء", task: "مراجعة القوانين الأساسية", period: "13:30 - 16:30", event: "physics" },
    { subject: "فلسفة", task: "المقالات الجاهزة", period: "20:00 - 22:30", event: "humanities" },
  ],
  // Day 25 (June 3)
  [
    { subject: "تاريخ وجغرافيا / شريعة", task: "مراجعة خفيفة", period: "06:00 - 08:00", event: "humanities" },
    { subject: "علوم طبيعية", task: "لمسات أخيرة", period: "08:30 - 11:30", event: "science" },
    { subject: "رياضيات / فيزياء", task: "استرخاء رياضي", period: "13:30 - 16:30", event: "maths" },
    { subject: "لغة عربية", task: "لمسات أخيرة", period: "17:00 - 19:30", event: "languages" },
    { subject: "لغة إنجليزية / فرنسية", task: "لمسات أخيرة", period: "20:00 - 22:30", event: "languages" },
  ],
];
