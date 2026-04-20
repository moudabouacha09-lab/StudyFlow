export type PlanningTask = {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  subject: string;
  title: string;
  done: boolean;
};

export type PlanningTaskInput = Omit<PlanningTask, "id" | "done"> & {
  done?: boolean;
};

export const PLANNING_TASKS_STORAGE_KEY = "planningTasks";
export const PLANNING_INITIALIZED_STORAGE_KEY = "planningInitialized";

const DEFAULT_DAY_TITLES: Record<string, string> = {
  "2026-04-21": "يوم البداية القوية",
  "2026-04-22": "يوم الإيقاع الذكي",
  "2026-04-23": "يوم التركيز الثابت",
  "2026-04-24": "يوم التدارك",
  "2026-04-25": "يوم الصمود",
  "2026-04-26": "يوم التثبيت الهادئ",
  "2026-04-27": "يوم التنظيم المحكم",
  "2026-04-28": "يوم التحدي الطويل",
  "2026-04-29": "يوم السرعة والدقة",
  "2026-04-30": "يوم إنهاء السلاسل",
  "2026-05-01": "يوم المحاكاة الكبرى",
  "2026-05-02": "يوم الهدوء النفسي",
};

const WEEKDAY_NAMES: Record<number, string> = {
  0: "الأحد",
  1: "الاثنين",
  2: "الثلاثاء",
  3: "الأربعاء",
  4: "الخميس",
  5: "الجمعة",
  6: "السبت",
};

const MONTH_NAMES: Record<number, string> = {
  0: "جانفي",
  1: "فيفري",
  2: "مارس",
  3: "أفريل",
  4: "ماي",
  5: "جوان",
  6: "جويلية",
  7: "أوت",
  8: "سبتمبر",
  9: "أكتوبر",
  10: "نوفمبر",
  11: "ديسمبر",
};

const defaultTaskSeed: Array<Omit<PlanningTask, "id" | "done">> = [
  { date: "2026-04-21", startTime: "05:00", endTime: "08:00", subject: "فيزياء", title: "قوانين نيوتن + الأقمار" },
  { date: "2026-04-21", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 2 (عمار)" },
  { date: "2026-04-21", startTime: "14:00", endTime: "16:30", subject: "رياضيات", title: "موضوع باك 2021" },
  { date: "2026-04-21", startTime: "17:00", endTime: "21:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-21", startTime: "22:00", endTime: "23:30", subject: "إسلامية + فلسفة", title: "استرجاع + مقالة الذات والغير" },
  { date: "2026-04-22", startTime: "05:00", endTime: "08:00", subject: "فيزياء", title: "القذيفة (باك 2019/2021)" },
  { date: "2026-04-22", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 3 (عمار)" },
  { date: "2026-04-22", startTime: "14:00", endTime: "17:00", subject: "رياضيات", title: "موضوع باك 2020" },
  { date: "2026-04-22", startTime: "17:30", endTime: "19:30", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-22", startTime: "20:30", endTime: "23:00", subject: "اجتماعيات + عربية", title: "الحرب الباردة + تقويم نقدي" },
  { date: "2026-04-23", startTime: "05:00", endTime: "08:00", subject: "فيزياء", title: "المستوي المائل والاحتجاز" },
  { date: "2026-04-23", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 4 (عمار)" },
  { date: "2026-04-23", startTime: "13:30", endTime: "15:30", subject: "رياضيات", title: "موضوع باك 2019" },
  { date: "2026-04-23", startTime: "16:00", endTime: "18:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-23", startTime: "19:00", endTime: "22:30", subject: "فلسفة + إسلامية", title: "الحرية والمسؤولية + الميراث والربا" },
  { date: "2026-04-24", startTime: "07:00", endTime: "11:00", subject: "علوم", title: "موضوع باك 5 (عمار)" },
  { date: "2026-04-24", startTime: "11:30", endTime: "14:30", subject: "رياضيات", title: "موضوعا باك 2017/2018" },
  { date: "2026-04-24", startTime: "15:00", endTime: "18:00", subject: "فيزياء", title: "موضوع شامل" },
  { date: "2026-04-24", startTime: "19:00", endTime: "23:00", subject: "اجتماعيات + عربية", title: "جغرافيا + بناء فكري" },
  { date: "2026-04-25", startTime: "08:00", endTime: "10:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-25", startTime: "10:30", endTime: "14:30", subject: "علوم", title: "موضوع باك 6 (عمار)" },
  { date: "2026-04-25", startTime: "15:00", endTime: "16:30", subject: "رياضيات", title: "موضوع باك 2016" },
  { date: "2026-04-25", startTime: "17:00", endTime: "19:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-25", startTime: "19:30", endTime: "23:30", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-26", startTime: "05:00", endTime: "08:00", subject: "فيزياء", title: "السقوط الشاقولي والحر" },
  { date: "2026-04-26", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 7 (عمار)" },
  { date: "2026-04-26", startTime: "14:00", endTime: "16:30", subject: "رياضيات", title: "موضوع باك 2015" },
  { date: "2026-04-26", startTime: "17:00", endTime: "19:30", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-26", startTime: "20:30", endTime: "23:00", subject: "اجتماعيات + فلسفة", title: "الثورة + العنف والتسامح" },
  { date: "2026-04-27", startTime: "05:00", endTime: "07:30", subject: "فيزياء", title: "القذيفة + المستوي المائل" },
  { date: "2026-04-27", startTime: "08:00", endTime: "10:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-27", startTime: "10:30", endTime: "14:30", subject: "علوم", title: "موضوع باك 8 - وحدة المناعة" },
  { date: "2026-04-27", startTime: "15:00", endTime: "16:30", subject: "رياضيات", title: "الدوال الأسية واللوغاريتمية" },
  { date: "2026-04-27", startTime: "17:00", endTime: "19:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-27", startTime: "20:00", endTime: "23:00", subject: "إسلامية + فلسفة", title: "المعاملات المالية + الحرية والمسؤولية" },
  { date: "2026-04-28", startTime: "05:00", endTime: "08:30", subject: "فيزياء", title: "حركة الأقمار (بكالوريات)" },
  { date: "2026-04-28", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 9 - الاتصال العصبي" },
  { date: "2026-04-28", startTime: "13:30", endTime: "16:30", subject: "رياضيات", title: "موضوع باك 2016" },
  { date: "2026-04-28", startTime: "17:00", endTime: "21:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-28", startTime: "22:00", endTime: "23:30", subject: "عربية + اجتماعيات", title: "أدب المهجر + الجغرافيا" },
  { date: "2026-04-29", startTime: "05:00", endTime: "08:00", subject: "فيزياء", title: "السقوط الحقيقي والشاقولي" },
  { date: "2026-04-29", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 10 (عمار)" },
  { date: "2026-04-29", startTime: "14:00", endTime: "17:00", subject: "رياضيات", title: "موضوع باك 2015" },
  { date: "2026-04-29", startTime: "17:30", endTime: "19:30", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-29", startTime: "20:30", endTime: "23:00", subject: "اجتماعيات + فلسفة", title: "الثورة 54-62 + العنف والتسامح" },
  { date: "2026-04-30", startTime: "05:00", endTime: "08:00", subject: "فيزياء", title: "مراجعة الكهرباء والنووي" },
  { date: "2026-04-30", startTime: "09:00", endTime: "13:00", subject: "علوم", title: "موضوع باك 11 (عمار)" },
  { date: "2026-04-30", startTime: "13:30", endTime: "15:30", subject: "رياضيات", title: "موضوع باك 2014" },
  { date: "2026-04-30", startTime: "16:00", endTime: "18:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-04-30", startTime: "19:00", endTime: "22:30", subject: "إسلامية + فرنسية/إنجليزية", title: "مراجعة شاملة + قواعد" },
  { date: "2026-05-01", startTime: "07:00", endTime: "11:30", subject: "علوم", title: "موضوع باك 12 (محاكاة امتحان حقيقي)" },
  { date: "2026-05-01", startTime: "14:00", endTime: "17:30", subject: "فيزياء", title: "موضوع شامل (ميكانيك + كهرباء + أكسدة)" },
  { date: "2026-05-01", startTime: "18:30", endTime: "21:00", subject: "اجتماعيات", title: "مراجعة الخرائط + التواريخ" },
  { date: "2026-05-01", startTime: "21:30", endTime: "23:00", subject: "فلسفة", title: "مراجعة كل المقالات" },
  { date: "2026-05-02", startTime: "08:00", endTime: "10:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-05-02", startTime: "10:30", endTime: "13:00", subject: "علوم + فيزياء", title: "الرسومات + القوانين" },
  { date: "2026-05-02", startTime: "14:00", endTime: "16:30", subject: "عربية", title: "التقويمات النقدية" },
  { date: "2026-05-02", startTime: "17:00", endTime: "19:00", subject: "—", title: "دروس خصوصية" },
  { date: "2026-05-02", startTime: "19:30", endTime: "23:30", subject: "—", title: "آخر حصص خصوصية" },
];

export function createDefaultPlanningTasks(): PlanningTask[] {
  return defaultTaskSeed.map((task, index) => ({
    id: `planning-default-${index + 1}`,
    ...task,
    done: false,
  }));
}

export function getPlanningDayTitle(date: string) {
  return DEFAULT_DAY_TITLES[date] ?? "يوم الإنجاز";
}

export function formatPlanningDate(date: string) {
  const parsed = new Date(`${date}T00:00:00`);
  const weekday = WEEKDAY_NAMES[parsed.getDay()] ?? "";
  const month = MONTH_NAMES[parsed.getMonth()] ?? "";
  return `${weekday} ${parsed.getDate()} ${month}`;
}

export function getPlanningDateLabel(date: string) {
  const parsed = new Date(`${date}T00:00:00`);
  const weekday = WEEKDAY_NAMES[parsed.getDay()] ?? "";
  return `${weekday} ${parsed.getDate()}`;
}

export function sortPlanningTasks(tasks: PlanningTask[]) {
  return [...tasks].sort((left, right) => {
    if (left.date !== right.date) {
      return left.date.localeCompare(right.date);
    }

    if (left.startTime !== right.startTime) {
      return left.startTime.localeCompare(right.startTime);
    }

    return left.endTime.localeCompare(right.endTime);
  });
}

export function getPlanningDates(tasks: PlanningTask[]) {
  return Array.from(new Set(tasks.map((task) => task.date))).sort((left, right) => left.localeCompare(right));
}

export function toPlanningDateKey(value: Date | string) {
  return toDateKey(value);
}

function toDateKey(value: Date | string) {
  const parsed = typeof value === "string" ? new Date(value) : new Date(value);
  const year = parsed.getFullYear();
  const month = `${parsed.getMonth() + 1}`.padStart(2, "0");
  const day = `${parsed.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}
