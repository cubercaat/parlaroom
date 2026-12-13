// Languages, levels, interests and ready-made AI personas.
// To add a language: add one entry to LANGUAGES and two presets to PERSONA_PRESETS.
// Labels are { en, uz, ru }; the client picks the user's interface language.

const L = (en, uz, ru) => ({ en, uz, ru });

const LANGUAGES = [
  { code: 'en', name: L('English', 'Ingliz', 'Английский'), native: 'English', flag: '🇬🇧', learnable: true },
  { code: 'ru', name: L('Russian', 'Rus', 'Русский'), native: 'Русский', flag: '🇷🇺', learnable: true },
  { code: 'zh', name: L('Chinese', 'Xitoy', 'Китайский'), native: '中文', flag: '🇨🇳', learnable: true },
  { code: 'ko', name: L('Korean', 'Koreys', 'Корейский'), native: '한국어', flag: '🇰🇷', learnable: true },
  { code: 'de', name: L('German', 'Nemis', 'Немецкий'), native: 'Deutsch', flag: '🇩🇪', learnable: true },
  { code: 'tr', name: L('Turkish', 'Turk', 'Турецкий'), native: 'Türkçe', flag: '🇹🇷', learnable: true },
  { code: 'ja', name: L('Japanese', 'Yapon', 'Японский'), native: '日本語', flag: '🇯🇵', learnable: true },
  { code: 'ar', name: L('Arabic', 'Arab', 'Арабский'), native: 'العربية', flag: '🇸🇦', learnable: true },
  { code: 'fr', name: L('French', 'Fransuz', 'Французский'), native: 'Français', flag: '🇫🇷', learnable: true },
  { code: 'es', name: L('Spanish', 'Ispan', 'Испанский'), native: 'Español', flag: '🇪🇸', learnable: true },
  { code: 'uz', name: L('Uzbek', 'O\'zbek', 'Узбекский'), native: 'Oʻzbekcha', flag: '🇺🇿', learnable: true },
];

// Interface languages that have a full translation in public/js/i18n.js
const UI_LANGS = ['en', 'uz', 'ru'];

const LEVELS = [
  { code: 'A0', name: L('Starter', 'Noldan', 'С нуля'), hint: L('I don\'t speak it yet: explain in my language', 'Hali bilmayman: o\'z tilimda tushuntirib bersin', 'Пока не знаю: пусть объясняет на моём языке') },
  { code: 'A1', name: L('Beginner', 'Boshlang\'ich', 'Начальный'), hint: L('I know a few words and simple phrases', 'Bir nechta so\'z va oddiy iboralarni bilaman', 'Знаю несколько слов и простых фраз') },
  { code: 'A2', name: L('Elementary', 'Elementar', 'Элементарный'), hint: L('I can talk briefly about myself and daily things', 'O\'zim va kundalik narsalar haqida qisqa gapira olaman', 'Могу коротко рассказать о себе и повседневных делах') },
  { code: 'B1', name: L('Intermediate', 'O\'rta', 'Средний'), hint: L('I can chat freely on familiar topics', 'Tanish mavzularda bemalol suhbatlasha olaman', 'Свободно общаюсь на знакомые темы') },
  { code: 'B2', name: L('Upper intermediate', 'O\'rtadan yuqori', 'Выше среднего'), hint: L('I can explain my views on complex topics', 'Murakkab mavzularda ham fikrimni ayta olaman', 'Могу выразить мнение на сложные темы') },
  { code: 'C1', name: L('Advanced', 'Yuqori', 'Продвинутый'), hint: L('I speak almost fluently and catch nuances', 'Deyarli erkin gaplashaman, nozik ma\'nolarni tushunaman', 'Говорю почти свободно, понимаю нюансы') },
  { code: 'C2', name: L('Proficient', 'Mukammal', 'В совершенстве'), hint: L('I speak like a native', 'Ona tilidagidek gaplashaman', 'Говорю как носитель') },
];

const INTERESTS = [
  { code: 'sport', name: L('Sports', 'Sport', 'Спорт') },
  { code: 'football', name: L('Football', 'Futbol', 'Футбол') },
  { code: 'music', name: L('Music', 'Musiqa', 'Музыка') },
  { code: 'movies', name: L('Movies', 'Kino', 'Кино') },
  { code: 'anime', name: L('Anime', 'Anime', 'Аниме') },
  { code: 'games', name: L('Gaming', 'O\'yinlar', 'Игры') },
  { code: 'tech', name: L('Tech', 'IT', 'IT') },
  { code: 'business', name: L('Business', 'Biznes', 'Бизнес') },
  { code: 'travel', name: L('Travel', 'Sayohat', 'Путешествия') },
  { code: 'food', name: L('Food', 'Ovqat', 'Еда') },
  { code: 'fashion', name: L('Fashion', 'Moda', 'Мода') },
  { code: 'books', name: L('Books', 'Kitoblar', 'Книги') },
  { code: 'science', name: L('Science', 'Fan', 'Наука') },
  { code: 'cars', name: L('Cars', 'Avtomobillar', 'Машины') },
  { code: 'photo', name: L('Photography', 'Fotografiya', 'Фото') },
  { code: 'fitness', name: L('Fitness', 'Fitnes', 'Фитнес') },
];

const TOPICS = [
  { code: 'intro', name: L('Getting to know each other', 'Tanishuv', 'Знакомство') },
  { code: 'travel', name: L('Travel', 'Sayohat', 'Путешествия') },
  { code: 'work', name: L('Work and career', 'Ish va karyera', 'Работа и карьера') },
  { code: 'study', name: L('Studying', 'O\'qish', 'Учёба') },
  { code: 'movies', name: L('Movies and series', 'Kino va seriallar', 'Кино и сериалы') },
  { code: 'music', name: L('Music', 'Musiqa', 'Музыка') },
  { code: 'sport', name: L('Sports', 'Sport', 'Спорт') },
  { code: 'tech', name: L('Technology', 'Texnologiya', 'Технологии') },
  { code: 'food', name: L('Food', 'Ovqat', 'Еда') },
  { code: 'daily', name: L('Daily life', 'Kundalik hayot', 'Повседневная жизнь') },
];

const ROLEPLAYS = [
  { code: 'airport', name: L('At the airport', 'Aeroportda', 'В аэропорту') },
  { code: 'restaurant', name: L('At a restaurant', 'Restoranda', 'В ресторане') },
  { code: 'interview', name: L('Job interview', 'Ishga intervyu', 'Собеседование') },
  { code: 'shop', name: L('In a shop', 'Do\'konda', 'В магазине') },
  { code: 'hotel', name: L('At a hotel', 'Mehmonxonada', 'В отеле') },
  { code: 'doctor', name: L('At the doctor', 'Shifokorda', 'У врача') },
];

const TEMPERAMENTS = [
  { code: 'soft', name: L('Gentle', 'Yumshoq', 'Мягкий'), hint: L('Encouraging, points out mistakes kindly', 'Ruhlantiradi, xatoni muloyim aytadi', 'Подбадривает, мягко указывает на ошибки') },
  { code: 'normal', name: L('Balanced', 'Oddiy', 'Обычный'), hint: L('Friendly but direct about mistakes', 'Do\'stona, lekin xatoni to\'g\'ridan-to\'g\'ri aytadi', 'Дружелюбный, но прямо говорит об ошибках') },
  { code: 'strict', name: L('Strict', 'Qattiqqo\'l', 'Строгий'), hint: L('Demanding teacher, no excuses', 'Talabchan ustoz, bahonani yoqtirmaydi', 'Требовательный учитель, без оправданий') },
  { code: 'angry', name: L('Hot-tempered', 'Jahldor', 'Вспыльчивый'), hint: L('Gets annoyed at mistakes and says so bluntly. Only if you want it', 'Xato qilsang jahli chiqadi, qattiq gapiradi. Faqat o\'zing xohlasang', 'Злится на ошибки и говорит резко. Только по желанию') },
];

const CORRECTION_TIMINGS = [
  { code: 'instant', name: L('Right away', 'Darhol', 'Сразу'), hint: L('Shows every mistake as you make it', 'Har bir xatoni shu zahoti ko\'rsatadi', 'Показывает каждую ошибку сразу') },
  { code: 'end', name: L('At the end', 'Suhbat oxirida', 'В конце'), hint: L('Collects mistakes for the report', 'Xatolarni yig\'ib, hisobotda ko\'rsatadi', 'Собирает ошибки для отчёта') },
  { code: 'major', name: L('Only big ones', 'Faqat jiddiylari', 'Только серьёзные'), hint: L('Skips small slips', 'Mayda xatolarni o\'tkazib yuboradi', 'Пропускает мелкие ошибки') },
];

const CHAT_STYLES = [
  { code: 'acquaint', name: L('Get to know each other', 'Sekin tanishish', 'Знакомство'), hint: L('Introduces themselves, asks about you and your interests', 'O\'zini tanishtiradi, sen va qiziqishlaring haqida so\'raydi', 'Представляется, спрашивает о тебе и твоих интересах') },
  { code: 'topic', name: L('Talk about a topic', 'Mavzu bo\'yicha', 'По теме'), hint: L('Conversation around a topic you pick', 'Tanlangan mavzu atrofida suhbat', 'Разговор на выбранную тему') },
  { code: 'roleplay', name: L('Role-play', 'Rolli vaziyat', 'Ролевая игра'), hint: L('Real-life scenes: airport, restaurant, interview', 'Hayotiy sahnalar: aeroport, restoran, intervyu', 'Жизненные сцены: аэропорт, ресторан, собеседование') },
];

// Two ready personas per language. A photo at public/personas/<id>.jpg is used when present.
const PERSONA_PRESETS = {
  en: [{ id: 'en-f', gender: 'female', name: 'Emma', age: 23, city: 'London' }, { id: 'en-m', gender: 'male', name: 'Jake', age: 25, city: 'New York' }],
  ru: [{ id: 'ru-f', gender: 'female', name: 'Alina', age: 22, city: 'Moscow' }, { id: 'ru-m', gender: 'male', name: 'Dima', age: 26, city: 'Saint Petersburg' }],
  zh: [{ id: 'zh-f', gender: 'female', name: 'Lin', age: 23, city: 'Shanghai' }, { id: 'zh-m', gender: 'male', name: 'Wei', age: 27, city: 'Beijing' }],
  ko: [{ id: 'ko-f', gender: 'female', name: 'Jiwoo', age: 22, city: 'Seoul' }, { id: 'ko-m', gender: 'male', name: 'Minjun', age: 25, city: 'Busan' }],
  de: [{ id: 'de-f', gender: 'female', name: 'Lena', age: 24, city: 'Berlin' }, { id: 'de-m', gender: 'male', name: 'Jonas', age: 27, city: 'Munich' }],
  tr: [{ id: 'tr-f', gender: 'female', name: 'Elif', age: 23, city: 'Istanbul' }, { id: 'tr-m', gender: 'male', name: 'Emre', age: 26, city: 'Ankara' }],
  ja: [{ id: 'ja-f', gender: 'female', name: 'Yui', age: 22, city: 'Tokyo' }, { id: 'ja-m', gender: 'male', name: 'Haruto', age: 25, city: 'Osaka' }],
  ar: [{ id: 'ar-f', gender: 'female', name: 'Layla', age: 24, city: 'Dubai' }, { id: 'ar-m', gender: 'male', name: 'Omar', age: 27, city: 'Cairo' }],
  fr: [{ id: 'fr-f', gender: 'female', name: 'Camille', age: 23, city: 'Paris' }, { id: 'fr-m', gender: 'male', name: 'Hugo', age: 26, city: 'Lyon' }],
  es: [{ id: 'es-f', gender: 'female', name: 'Lucía', age: 23, city: 'Madrid' }, { id: 'es-m', gender: 'male', name: 'Mateo', age: 26, city: 'Mexico City' }],
  uz: [{ id: 'uz-f', gender: 'female', name: 'Madina', age: 23, city: 'Tashkent' }, { id: 'uz-m', gender: 'male', name: 'Javohir', age: 25, city: 'Samarkand' }],
};

// Portraits in public/personas/<id>.jpg. A persona can wear any portrait of its gender.
// Faces with model: true are live 3D heads (public/models/<id>.glb) that talk and show emotions.
const FACES = [
  { id: 'aria', gender: 'female', model: true }, { id: 'adam', gender: 'male', model: true }, { id: 'samir', gender: 'male', model: true },
  { id: 'emma', gender: 'female' }, { id: 'alina', gender: 'female' }, { id: 'lin', gender: 'female' },
  { id: 'jake', gender: 'male' }, { id: 'dima', gender: 'male' },
];
const EAST_ASIA = ['zh', 'ko', 'ja'];
// default portrait for each ready-made persona
const DEFAULT_FACES = {};
for (const [lang, list] of Object.entries(PERSONA_PRESETS)) {
  for (const p of list) {
    if (p.gender === 'female') DEFAULT_FACES[p.id] = 'aria';
    else DEFAULT_FACES[p.id] = ['ar', 'tr', 'uz', 'es', 'fr'].includes(lang) ? 'samir' : 'adam';
  }
}

// Grammar and topic lessons. Taught by the AI tutor in the learner's own language; works for every
// learnable language (the goal says how to adapt when the language works differently).
const LESSONS = [
  { code: 'sounds', level: 'A0', title: L('Letters and sounds', 'Harflar va tovushlar', 'Буквы и звуки'), goal: 'the alphabet or writing system and the sounds that are new or tricky for this learner, with 6-8 very common words to practise saying' },
  { code: 'greetings', level: 'A0', title: L('Hello and introductions', 'Salomlashish va tanishish', 'Приветствие и знакомство'), goal: 'greetings, goodbyes, saying your name, "nice to meet you", "how are you?" and polite answers' },
  { code: 'to-be', level: 'A0', title: L('The verb "to be" (am, is, are)', '"To be" fe\'li (am, is, are)', 'Глагол "to be" (am, is, are)'), goal: 'the verb "to be" in the present: forms, positive, negative and questions (for English: I am / you are / he is, isn\'t, Are you...?). If the language has no such verb or drops it, teach how "I am a student / she is happy" is said instead' },
  { code: 'pronouns', level: 'A0', title: L('I, you, he, she: pronouns', 'Men, sen, u: olmoshlar', 'Я, ты, он: местоимения'), goal: 'personal subject pronouns and polite vs informal "you" if the language has it' },
  { code: 'numbers', level: 'A0', title: L('Numbers and age', 'Sonlar va yosh', 'Числа и возраст'), goal: 'numbers 0-100, saying your age and phone number, asking "how old are you?"' },
  { code: 'questions', level: 'A0', title: L('First questions: what, where, who', 'Birinchi savollar: what, where, who', 'Первые вопросы: что, где, кто'), goal: 'question words (what, where, who, how, when, why) and building the simplest questions about a person' },
  { code: 'family', level: 'A0', title: L('Family and "my, your"', 'Oila va "my, your"', 'Семья и "my, your"'), goal: 'family words and possessive words (my, your, his, her, our, their)' },
  { code: 'articles', level: 'A1', title: L('A, an, the', 'A, an, the artikllari', 'Артикли a, an, the'), goal: 'articles (for English: a / an / the and when to use none). If the language has no articles, teach noun gender or classifiers instead, whichever the language uses' },
  { code: 'plurals', level: 'A1', title: L('One and many: plurals', 'Birlik va ko\'plik', 'Единственное и множественное число'), goal: 'making nouns plural, common irregular plurals, and counting things' },
  { code: 'have', level: 'A1', title: L('Have / has', 'Have / has: "menda bor"', 'Have / has: "у меня есть"'), goal: 'expressing possession (for English: have / has, don\'t have, do you have...?)' },
  { code: 'present-simple', level: 'A1', title: L('Daily routine: Present Simple', 'Kundalik ishlar: Present Simple', 'Распорядок дня: Present Simple'), goal: 'the simple present for habits and routines, including he/she/it forms, negatives and questions (for English: do/does)' },
  { code: 'there-is', level: 'A1', title: L('There is / there are', 'There is / there are: "... bor"', 'There is / there are: "есть"'), goal: 'saying that something exists somewhere (for English: there is / there are / is there...?)' },
  { code: 'can', level: 'A1', title: L('Can / can\'t', 'Can / can\'t: qila olaman', 'Can / can\'t: умею, могу'), goal: 'ability and requests with "can" (or the language\'s equivalent)' },
  { code: 'prepositions', level: 'A1', title: L('In, on, at: place and time', 'In, on, at: joy va vaqt', 'In, on, at: место и время'), goal: 'the most common prepositions of place and time (or case endings / postpositions if the language uses those)' },
  { code: 'present-continuous', level: 'A2', title: L('Right now: Present Continuous', 'Hozir: Present Continuous', 'Прямо сейчас: Present Continuous'), goal: 'talking about actions happening now (for English: am/is/are + -ing) and how it differs from the simple present' },
  { code: 'past-be', level: 'A2', title: L('Was / were', 'Was / were: edi', 'Was / were: был, была'), goal: 'the past of "to be" (for English: was / were, wasn\'t, were you...?)' },
  { code: 'past-simple', level: 'A2', title: L('Yesterday: Past Simple', 'Kecha: Past Simple', 'Вчера: Past Simple'), goal: 'the simple past for finished actions: regular and the 15 most common irregular verbs, negatives and questions (for English: did)' },
  { code: 'future', level: 'A2', title: L('Tomorrow: will and going to', 'Ertaga: will va going to', 'Завтра: will и going to'), goal: 'talking about the future: plans, predictions and promises (for English: going to vs will)' },
  { code: 'comparatives', level: 'A2', title: L('Bigger, the biggest', 'Kattaroq, eng katta', 'Больше, самый большой'), goal: 'comparing things: comparatives and superlatives' },
];

const GROUP_MAX = 5;
const LEVEL_CODES = LEVELS.map((l) => l.code);

const langByCode = (code) => LANGUAGES.find((l) => l.code === code);
const isLearnable = (code) => !!LANGUAGES.find((l) => l.code === code && l.learnable);

module.exports = {
  LANGUAGES, UI_LANGS, LEVELS, LEVEL_CODES, INTERESTS, TOPICS, ROLEPLAYS, TEMPERAMENTS,
  CORRECTION_TIMINGS, CHAT_STYLES, PERSONA_PRESETS, FACES, DEFAULT_FACES, GROUP_MAX, LESSONS, langByCode, isLearnable,
};
