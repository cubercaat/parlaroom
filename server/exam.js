// Mock exams: IELTS-style for English, CEFR-style for every other language.
// Four sections: listening, reading, writing, speaking. Content is generated per attempt and graded by AI.

const { langByCode } = require('./catalog');

const langName = (code) => langByCode(code)?.name.en || code;
const isIelts = (lang) => lang === 'en';

// Listening and reading raw score (out of 8) to an IELTS-like band
const BAND_TABLE = [2.5, 3.5, 4.5, 5, 5.5, 6, 7, 8, 9];
const rawToBand = (correct, total) => BAND_TABLE[Math.round((correct / Math.max(1, total)) * 8)];
const bandToCefr = (b) => (b >= 8.5 ? 'C2' : b >= 7 ? 'C1' : b >= 5.5 ? 'B2' : b >= 4 ? 'B1' : b >= 3 ? 'A2' : 'A1');

function generatePrompt(section, lang, level) {
  const L = langName(lang);
  const style = isIelts(lang) ? 'an IELTS Academic/General style' : `a CEFR ${level} level exam (like Goethe, DELF, TORFL or TOPIK style for ${L})`;
  const common = `You write ${style} mock test material in ${L} for a learner around CEFR ${level}. Make it realistic, natural and original. Respond with ONLY JSON, no markdown.`;
  if (section === 'listening') {
    return `${common}
Create a listening section: a natural conversation or short talk between 2 speakers (about 180-230 words total, 10-16 turns), then 8 multiple-choice questions about details and meaning (4 options each, one correct; questions in ${L}).
JSON: {"title": string, "context": string (one line in ${L} saying who is talking and where), "script": [{"speaker": "A"|"B", "gender": "female"|"male", "text": string}], "questions": [{"q": string, "options": [string, string, string, string], "answer": 0-3}]}`;
  }
  if (section === 'reading') {
    return `${common}
Create a reading section: one passage of 260-320 words with a title, then 8 questions: mix multiple choice and True/False/Not Given (express those as 3 options in ${L}). Questions in ${L}.
JSON: {"title": string, "passage": string (paragraphs separated by \\n\\n), "questions": [{"q": string, "options": [string, ...], "answer": index}]}`;
  }
  if (section === 'writing') {
    return `${common}
Create one writing task like ${isIelts(lang) ? 'IELTS Writing Task 2 (opinion or discuss-both-views essay)' : `a ${level} writing task (letter, email or short essay)`}. Task text in ${L}.
JSON: {"task": string, "minWords": ${isIelts(lang) ? 250 : level.startsWith('A') ? 80 : 150}, "minutes": ${isIelts(lang) ? 40 : 25}}`;
  }
  return `${common}
Create a speaking test like ${isIelts(lang) ? 'IELTS Speaking' : `a ${level} oral exam`}: part 1 (4 short personal questions), part 2 (a cue card: a topic and 3-4 points to talk about for 1-2 minutes), part 3 (3 deeper discussion questions linked to part 2). All in ${L}.
JSON: {"part1": [string], "part2": {"topic": string, "points": [string]}, "part3": [string]}`;
}

function gradePrompt({ lang, level, native, writing, speaking, listening, reading }) {
  const L = langName(lang);
  const scale = isIelts(lang)
    ? 'IELTS bands 0-9 in half steps. Writing criteria: Task Response, Coherence and Cohesion, Lexical Resource, Grammatical Range and Accuracy. Speaking criteria: Fluency and Coherence, Lexical Resource, Grammatical Range and Accuracy, Pronunciation (judge pronunciation only from how natural the transcribed speech is, and say so).'
    : `bands 0-9 in half steps that map to CEFR (A1≈2-3, A2≈3-4, B1≈4-5.5, B2≈5.5-7, C1≈7-8.5, C2≈8.5-9), with the same four criteria per skill as IELTS.`;
  return `You are a strict but fair certified ${L} examiner. Grade this mock exam using ${scale}
The candidate's target is around CEFR ${level}. Write all feedback in ${langName(native)}, short and specific, quoting their own words where useful.
Listening raw score: ${listening ? `${listening.correct}/${listening.total}` : 'not taken'}. Reading raw score: ${reading ? `${reading.correct}/${reading.total}` : 'not taken'}.

WRITING TASK: ${writing ? writing.task : 'not taken'}
CANDIDATE'S ANSWER (${writing ? writing.words : 0} words):
${writing ? writing.text.slice(0, 6000) : '-'}

SPEAKING (answers were transcribed from speech):
${speaking && speaking.length ? speaking.map((x, i) => `Q${i + 1}: ${x.q}\nA: ${x.a || '(no answer)'}`).join('\n').slice(0, 8000) : 'not taken'}

Respond with ONLY JSON:
{"writing": {"band": number, "criteria": {"task": number, "coherence": number, "lexical": number, "grammar": number}, "feedback": string, "improved": string (their first 2-3 sentences rewritten at a higher band)} | null,
 "speaking": {"band": number, "criteria": {"fluency": number, "lexical": number, "grammar": number, "pronunciation": number}, "feedback": string, "tips": [string]} | null,
 "summary": string (2 sentences: overall level and the single most important thing to work on)}`;
}

function finalize({ lang, listening, reading, graded }) {
  const sections = {};
  if (listening) sections.listening = { band: rawToBand(listening.correct, listening.total), raw: `${listening.correct}/${listening.total}` };
  if (reading) sections.reading = { band: rawToBand(reading.correct, reading.total), raw: `${reading.correct}/${reading.total}` };
  if (graded?.writing) sections.writing = graded.writing;
  if (graded?.speaking) sections.speaking = graded.speaking;
  const bands = Object.values(sections).map((x) => Number(x.band) || 0);
  const overall = bands.length ? Math.round((bands.reduce((a, b) => a + b, 0) / bands.length) * 2) / 2 : 0;
  return { format: isIelts(lang) ? 'ielts' : 'cefr', overall, cefr: bandToCefr(overall), sections, summary: graded?.summary || '' };
}

// ---------------------------------------------------------------- demo content (no AI key)
const DEMO = {
  listening: {
    title: 'Booking a weekend trip', context: 'A customer calls a travel agency in Edinburgh.',
    script: [
      { speaker: 'A', gender: 'female', text: 'Good morning, Highland Tours. How can I help you?' },
      { speaker: 'B', gender: 'male', text: 'Hi, I would like to book the weekend trip to Loch Ness for two people.' },
      { speaker: 'A', gender: 'female', text: 'Of course. We have trips on Saturday and Sunday. Which day would you prefer?' },
      { speaker: 'B', gender: 'male', text: 'Saturday, please. What time does the bus leave?' },
      { speaker: 'A', gender: 'female', text: 'It leaves at half past eight from Waverley Station and comes back at about six in the evening.' },
      { speaker: 'B', gender: 'male', text: 'Great. And how much is it?' },
      { speaker: 'A', gender: 'female', text: 'It is forty-five pounds per person, but students get a ten percent discount.' },
      { speaker: 'B', gender: 'male', text: 'My friend is a student, so that helps. Is lunch included?' },
      { speaker: 'A', gender: 'female', text: 'Lunch is not included, but we stop at a small café in Fort Augustus. You can also bring sandwiches.' },
      { speaker: 'B', gender: 'male', text: 'Perfect. Should we bring anything else?' },
      { speaker: 'A', gender: 'female', text: 'Yes, a warm jacket. It can be very windy on the boat, even in summer.' },
      { speaker: 'B', gender: 'male', text: 'Thanks. The name is Daniel Brooks, B-R-O-O-K-S.' },
    ],
    questions: [
      { q: 'Which day does Daniel choose?', options: ['Friday', 'Saturday', 'Sunday', 'Monday'], answer: 1 },
      { q: 'Where does the bus leave from?', options: ['The airport', 'The castle', 'Waverley Station', 'Fort Augustus'], answer: 2 },
      { q: 'What time does the bus leave?', options: ['8:00', '8:15', '8:30', '9:30'], answer: 2 },
      { q: 'How much is the trip for one adult?', options: ['£40', '£45', '£50', '£54'], answer: 1 },
      { q: 'Who gets a discount?', options: ['Children', 'Families', 'Students', 'Groups'], answer: 2 },
      { q: 'What is said about lunch?', options: ['It is included', 'It is not included', 'It is free for students', 'It is served on the boat'], answer: 1 },
      { q: 'What should they bring?', options: ['An umbrella', 'A camera', 'A warm jacket', 'Their passports'], answer: 2 },
      { q: 'What is Daniel\'s surname?', options: ['Brooke', 'Brooks', 'Brookes', 'Brooker'], answer: 1 },
    ],
  },
  reading: {
    title: 'The return of the night train',
    passage: 'Twenty years ago, night trains in Europe seemed to be disappearing. Cheap flights were faster, and many railway companies closed their sleeper services because they lost money.\n\nToday the situation is changing. More travellers want to reduce their carbon footprint, and a night train lets them sleep while they travel, saving the cost of a hotel. New routes now connect cities such as Vienna, Paris, Amsterdam and Berlin.\n\nHowever, the comeback is not easy. Sleeper carriages are expensive to build, and trains must pay fees in every country they cross. Some passengers also complain that tickets are hard to book because each company uses a different website.\n\nExperts believe night trains will keep growing, but only if governments help with costs and make booking simpler. For now, many travellers say that waking up in a new city is worth a slightly slower journey.',
    questions: [
      { q: 'Why did many night trains close in the past?', options: ['They were unsafe', 'They lost money', 'Nobody liked sleeping on trains', 'Governments banned them'], answer: 1 },
      { q: 'Night trains help travellers save money on hotels.', options: ['True', 'False', 'Not given'], answer: 0 },
      { q: 'Which city is NOT mentioned?', options: ['Vienna', 'Paris', 'Rome', 'Berlin'], answer: 2 },
      { q: 'Night trains are now cheaper than flights.', options: ['True', 'False', 'Not given'], answer: 2 },
      { q: 'What makes sleeper services expensive?', options: ['Staff salaries', 'Building carriages and paying fees', 'Food on board', 'Advertising'], answer: 1 },
      { q: 'Why is booking difficult?', options: ['Tickets sell out in minutes', 'Each company has a different website', 'You must book by phone', 'Tickets are only sold at stations'], answer: 1 },
      { q: 'Experts think night trains will disappear again.', options: ['True', 'False', 'Not given'], answer: 1 },
      { q: 'What do many travellers enjoy most?', options: ['The food', 'Meeting people', 'Waking up in a new city', 'The low price'], answer: 2 },
    ],
  },
  writing: { task: 'Some people think that young people should be required to do unpaid community work in their free time. To what extent do you agree or disagree? Give reasons for your answer and include any relevant examples from your own knowledge or experience.', minWords: 250, minutes: 40 },
  speaking: {
    part1: ['Where are you from, and what do you like about your hometown?', 'Do you work or study?', 'How do you usually spend your weekends?', 'Do you prefer reading books or watching films? Why?'],
    part2: { topic: 'Describe a journey you remember well.', points: ['where you went', 'who you went with', 'what happened during the journey', 'and explain why you remember it'] },
    part3: ['Why do people enjoy travelling to other countries?', 'How has travel changed in the last 20 years?', 'Do you think people will travel less in the future? Why?'],
  },
};

function demoGrade({ writing, speaking }) {
  const w = writing ? Math.min(7, 4 + Math.min(3, writing.words / 120)) : null;
  const sWords = (speaking || []).reduce((n, x) => n + (x.a || '').split(/\s+/).filter(Boolean).length, 0);
  const sp = speaking && speaking.length ? Math.min(7, 4 + Math.min(3, sWords / 150)) : null;
  const r = (x) => Math.round(x * 2) / 2;
  return {
    writing: writing ? { band: r(w), criteria: { task: r(w), coherence: r(w), lexical: r(w - 0.5), grammar: r(w - 0.5) }, feedback: 'Demo grading by length only. Connect an AI key for real examiner feedback.', improved: '' } : null,
    speaking: speaking && speaking.length ? { band: r(sp), criteria: { fluency: r(sp), lexical: r(sp), grammar: r(sp - 0.5), pronunciation: r(sp) }, feedback: 'Demo grading by length only.', tips: ['Give longer answers with reasons and examples.'] } : null,
    summary: 'Demo result. With an AI key every section is graded by an examiner model.',
  };
}

module.exports = { generatePrompt, gradePrompt, finalize, rawToBand, bandToCefr, isIelts, DEMO, demoGrade };
