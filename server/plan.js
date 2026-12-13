// Study plan: "I want IELTS 7 in 12 months" -> a week-by-week roadmap and a short list of tasks for every day.
// The plan itself is computed (no AI cost); written tasks are checked by the AI.
const { LESSONS, LEVELS, langByCode } = require('./catalog');

const L = (en, uz, ru) => ({ en, uz, ru });
const CODES = LEVELS.map((l) => l.code); // A0..C2

// IELTS band -> CEFR (official IELTS/CEFR alignment, rounded)
function bandToCefr(b) {
  if (b >= 8.5) return 'C2';
  if (b >= 7) return 'C1';
  if (b >= 5.5) return 'B2';
  if (b >= 4) return 'B1';
  if (b >= 3) return 'A2';
  return 'A1';
}
// rough guided-learning hours to move up one CEFR step (Cambridge English guidance, rounded)
const STEP_HOURS = { A0: 80, A1: 120, A2: 180, B1: 200, B2: 250, C1: 300 };

const SKILLS = [
  { code: 'listening-forms', skill: 'listening', title: L('Listening: forms, names and numbers', 'Tinglash: anketa, ism va raqamlar', 'Аудирование: анкеты, имена и числа') },
  { code: 'reading-scan', skill: 'reading', title: L('Reading: skimming and scanning', 'O\'qish: tez ko\'z yugurtirish va qidirish', 'Чтение: просмотр и поиск') },
  { code: 'writing-opinion', skill: 'writing', title: L('Writing: opinion essay', 'Yozish: fikr bildiruvchi insho', 'Письмо: эссе-мнение') },
  { code: 'speaking-part1', skill: 'speaking', title: L('Speaking: talking about yourself', 'Gapirish: o\'zingiz haqingizda', 'Говорение: рассказ о себе') },
  { code: 'listening-maps', skill: 'listening', title: L('Listening: maps, plans and directions', 'Tinglash: xarita va yo\'nalishlar', 'Аудирование: карты и направления') },
  { code: 'reading-tfng', skill: 'reading', title: L('Reading: True / False / Not Given', 'O\'qish: True / False / Not Given', 'Чтение: True / False / Not Given') },
  { code: 'writing-charts', skill: 'writing', title: L('Writing: describing charts and data', 'Yozish: grafik va ma\'lumotni tasvirlash', 'Письмо: описание графиков') },
  { code: 'speaking-part2', skill: 'speaking', title: L('Speaking: a 2-minute story', 'Gapirish: 2 daqiqalik hikoya', 'Говорение: 2-минутный рассказ') },
  { code: 'listening-lectures', skill: 'listening', title: L('Listening: lectures and discussions', 'Tinglash: ma\'ruza va muhokama', 'Аудирование: лекции и обсуждения') },
  { code: 'reading-headings', skill: 'reading', title: L('Reading: matching headings', 'O\'qish: sarlavhalarni moslash', 'Чтение: подбор заголовков') },
  { code: 'writing-discuss', skill: 'writing', title: L('Writing: discuss both views', 'Yozish: ikki tomonni muhokama qilish', 'Письмо: обсуждение двух мнений') },
  { code: 'speaking-part3', skill: 'speaking', title: L('Speaking: opinions and reasons', 'Gapirish: fikr va dalillar', 'Говорение: мнения и аргументы') },
];
const THEMES = [
  L('education', 'ta\'lim', 'образование'), L('work and jobs', 'ish va kasblar', 'работа'), L('technology', 'texnologiya', 'технологии'),
  L('environment', 'atrof-muhit', 'экология'), L('health', 'sog\'liq', 'здоровье'), L('travel', 'sayohat', 'путешествия'),
  L('city life', 'shahar hayoti', 'жизнь в городе'), L('family', 'oila', 'семья'), L('media and news', 'OAV va yangiliklar', 'СМИ'),
  L('food', 'ovqat', 'еда'), L('sport', 'sport', 'спорт'), L('culture and art', 'madaniyat va san\'at', 'культура и искусство'),
];

function makePlan({ lang, level, target, months, minutes = null }) {
  const isEn = lang === 'en';
  const goal = isEn ? bandToCefr(target) : target; // non-English targets are CEFR levels
  const from = Math.max(0, CODES.indexOf(level || 'A0'));
  const to = Math.max(from, CODES.indexOf(goal));
  let hours = isEn ? 40 : 20; // exam technique
  for (let i = from; i < to; i++) hours += STEP_HOURS[CODES[i]] || 200;
  const days = Math.round(months * 30.4);
  const studyDays = Math.max(7, Math.round(days * 6 / 7));
  const needMinutes = Math.ceil((hours * 60) / studyDays / 5) * 5;
  const daily = Math.max(20, Math.min(240, minutes || needMinutes));
  const realistic = needMinutes <= 180 ? (needMinutes <= 90 ? 'ok' : 'hard') : 'unrealistic';
  const monthsNeeded = Math.ceil((hours * 60) / (120 * (6 / 7) * 30.4));

  // phases in weeks: foundations (grammar lessons) -> skills -> exam practice
  const weeks = Math.max(2, Math.round(days / 7));
  const lessons = LESSONS.filter((l) => CODES.indexOf(l.level) >= Math.min(from, 2));
  const needFoundation = from < CODES.indexOf('B1');
  const examWeeks = Math.max(1, Math.round(weeks * 0.15));
  const foundationWeeks = needFoundation ? Math.max(1, Math.min(weeks - examWeeks - 1, Math.ceil(lessons.length / 3))) : 0;
  const roadmap = [];
  let li = 0;
  const perWeek = foundationWeeks ? Math.ceil(lessons.length / foundationWeeks) : 0;
  for (let w = 0; w < weeks; w++) {
    const phase = w < foundationWeeks ? 'foundation' : w >= weeks - examWeeks ? 'exam' : 'skills';
    const week = { n: w + 1, phase, theme: THEMES[w % THEMES.length] };
    if (phase === 'foundation') { week.lessons = lessons.slice(li, li + perWeek).map((l) => l.code); li += perWeek; }
    else week.skill = SKILLS[(w - foundationWeeks) % SKILLS.length].code;
    roadmap.push(week);
  }
  return {
    lang, from: CODES[from], goal, target, months, isEn, hours, daily, needMinutes, realistic, monthsNeeded,
    phases: { foundation: foundationWeeks, skills: weeks - foundationWeeks - examWeeks, exam: examWeeks }, roadmap,
  };
}

// Tasks for one day of the plan. dayIndex = days since the start (0-based).
function tasksForDay(plan, dayIndex) {
  const week = plan.roadmap[Math.min(plan.roadmap.length - 1, Math.floor(dayIndex / 7))];
  const wd = dayIndex % 7;
  const M = plan.daily;
  const theme = week.theme;
  const tasks = [];
  const talk = (mins, topic) => tasks.push({ kind: 'talk', minutes: mins, title: L(`Speak with your AI partner for ${mins} minutes`, `AI suhbatdosh bilan ${mins} daqiqa gaplashing`, `Поговорите с AI-собеседником ${mins} минут`), topic });
  if (wd === 6) { // rest day: light review only
    tasks.push({ kind: 'review', minutes: 10, title: L('Review this week\'s mistakes and words', 'Hafta xatolari va so\'zlarini takrorlang', 'Повторите ошибки и слова недели') });
    return { week, tasks };
  }
  if (week.phase === 'foundation') {
    // lessons on days 0, 2, 4; the day after each, the rule is written from memory
    const ls = week.lessons || [];
    const code = ls[Math.min(ls.length - 1, Math.floor(wd / 2))];
    const lesson = LESSONS.find((l) => l.code === code);
    if (lesson && wd % 2 === 0 && Math.floor(wd / 2) < ls.length) tasks.push({ kind: 'lesson', minutes: 15, lesson: lesson.code, title: lesson.title });
    if (lesson && wd % 2 === 1) tasks.push({ kind: 'rule', minutes: 10, lesson: lesson.code, title: L(`Write the rule from memory: ${lesson.title.en}`, `Qoidani yoddan yozing: ${lesson.title.uz}`, `Напишите правило по памяти: ${lesson.title.ru}`), prompt: lesson.goal });
    tasks.push({ kind: 'notebook', minutes: Math.max(10, Math.round(M * 0.25)), title: L(`Notebook: 6 sentences about ${theme.en}`, `Daftarga: "${theme.uz}" mavzusida 6 ta gap yozing`, `Тетрадь: 6 предложений на тему «${theme.ru}»`), prompt: `6 simple sentences about ${theme.en}${lesson ? `, using ${lesson.goal}` : ''}` });
    talk(Math.max(10, Math.round(M * 0.4)), theme.en);
    return { week, tasks };
  }
  const skill = SKILLS.find((s) => s.code === week.skill) || SKILLS[0];
  const exam = (section, mins) => tasks.push({ kind: 'exam', section, minutes: mins, title: L(`Mock test: ${section}`, `Sinov: ${{ listening: 'tinglash', reading: 'o\'qish', writing: 'yozish', speaking: 'gapirish' }[section]}`, `Пробный тест: ${{ listening: 'аудирование', reading: 'чтение', writing: 'письмо', speaking: 'говорение' }[section]}`) });
  if (week.phase === 'exam' && wd === 5) { exam('listening', 10); exam('reading', 15); exam('writing', 40); exam('speaking', 12); return { week, tasks }; }
  const focusTitle = skill.title;
  tasks.push({ kind: 'focus', minutes: 5, title: L(`This week: ${focusTitle.en}`, `Bu hafta: ${focusTitle.uz}`, `На этой неделе: ${focusTitle.ru}`), skill: skill.skill });
  if (skill.skill === 'listening' || skill.skill === 'reading') exam(skill.skill, skill.skill === 'reading' ? 15 : 10);
  if (skill.skill === 'writing' || wd === 2 || wd === 4) {
    const essay = plan.isEn ? (wd % 2 ? 'an IELTS Writing Task 2 introduction and one body paragraph (about 150 words)' : 'an IELTS Writing Task 1 overview paragraph describing a trend (about 80 words)') : 'a short text of about 120 words';
    tasks.push({ kind: 'notebook', minutes: Math.max(15, Math.round(M * 0.3)), title: L(`Writing: ${theme.en}`, `Yozish: "${theme.uz}" mavzusida`, `Письмо: тема «${theme.ru}»`), prompt: `${essay} on the theme "${theme.en}"` });
  }
  if (skill.skill === 'speaking' || wd % 2 === 0) talk(Math.max(10, Math.round(M * 0.35)), `${skill.title.en}; theme: ${theme.en}`);
  tasks.push({ kind: 'notebook', minutes: 10, title: L(`10 new words: ${theme.en}`, `10 ta yangi so'z: ${theme.uz}`, `10 новых слов: ${theme.ru}`), prompt: `10 useful words about "${theme.en}" for this learner's level, each in an example sentence` });
  return { week, tasks };
}

function gradePrompt({ task, lang, native, level, hasImage }) {
  const L2 = langByCode(lang)?.name.en || lang;
  const N = langByCode(native)?.name.en || native;
  return `You are a kind but honest ${L2} teacher checking a homework task for a ${level} learner whose native language is ${N}.
TASK: ${task.kind === 'rule' ? `The learner wrote, from memory, the rule for: ${task.prompt}. Check that the rule is correct and complete enough for their level, and that any examples are right.` : `Write ${task.prompt}.`}
${hasImage ? 'The learner sent a photo of their notebook: read the handwriting first. If you cannot read it, say so.' : ''}
Score 0-10 (10 = perfect for their level). Write "feedback" in ${N}: what was good, the most important things to fix, one tip (max 70 words). List up to 6 corrections (wrong fragment as written, corrected fragment, a short note in ${N}).${task.kind === 'notebook' && lang === 'en' && /IELTS/.test(task.prompt) ? ' Also give "band": an estimated IELTS writing band for this piece.' : ''}
Respond with ONLY JSON: {"score": number, "feedback": string, "corrections": [{"wrong": string, "right": string, "note": string}], "band": number|null}`;
}

function demoGrade({ text }) {
  const words = (String(text || '').match(/[\p{L}']+/gu) || []).length;
  const score = Math.max(2, Math.min(9, Math.round(words / 3)));
  return { score, feedback: 'Demo mode: checked by length only. Add an AI key for a real teacher check.', corrections: [], band: null };
}

module.exports = { makePlan, tasksForDay, gradePrompt, demoGrade, bandToCefr, SKILLS, THEMES };
