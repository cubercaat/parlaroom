import { state, navigate, currentPath } from '../app.js';
import { t, L, setLang, getLang, UI_LANG_NAMES } from '../i18n.js';
import { h, icon, logoMark, personaAvatar, userAvatar, optionTiles, flagImg } from '../ui.js';

// Scenes for the live voice card: the partner speaks (words light up), the learner answers, the red pen fixes it.
const SCENES = [
  { persona: { presetId: 'en-f', face: 'emma', name: 'Emma', gender: 'female' }, meta: 'London · English · B1',
    ai: 'Hi! I\'m Emma. What do you usually do at the weekend?', me: 'I am play football with my friends every Saturday.', fix: ['I am play', 'I play'] },
  { persona: { presetId: 'ru-m', face: 'dima', name: 'Dima', gender: 'male' }, meta: 'Санкт-Петербург · Русский · A2',
    ai: 'Привет! Я Дима. Как прошли твои выходные?', me: 'Привет! Я ходил в кино с моя сестра.', fix: ['с моя сестра', 'с моей сестрой'] },
  { persona: { presetId: 'zh-f', face: 'lin', name: 'Lin', gender: 'female' }, meta: '上海 · 中文 · A2',
    ai: '你好！我叫林。你喜欢吃中国菜吗？', me: '喜欢！我最喜欢饺子。', fix: null },
];

function voiceCard(onLeave) {
  const head = h('div', { class: 'vc-head' });
  const core = h('div', { class: 'core' });
  const sphere = h('div', { class: 'sphere face' }, h('div', { class: 'ring' }), h('div', { class: 'ring' }), core);
  const caps = h('div', { class: 'vc-captions', 'aria-live': 'off' });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timers = []; let raf = 0; let idx = 0;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  // fake voice amplitude so the sphere "talks"
  const pulse = (on) => {
    cancelAnimationFrame(raf);
    if (!on || reduce) { sphere.style.setProperty('--level', 0); return; }
    const start = performance.now();
    const tick = (now) => {
      const x = (now - start) / 1000;
      const lv = Math.max(0, (Math.sin(x * 11) * 0.5 + Math.sin(x * 4.3) * 0.35 + 0.35)) * 0.8;
      sphere.style.setProperty('--level', lv.toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };

  const play = () => {
    const s = SCENES[idx % SCENES.length];
    core.replaceChildren(personaAvatar(s.persona));
    head.replaceChildren(flagImg(['en', 'ru', 'zh'][idx % 3], 'lg'), h('div', { class: 'who' }, h('b', null, s.persona.name), h('small', null, s.meta)),
      h('span', { class: 'live' }, h('i'), t('land.live')));
    const words = s.ai.split(' ');
    const aiLine = h('p', { class: 'caption', lang: 'x' }, words.flatMap((w, i) => [h('span', { class: `wd ${reduce ? 'on' : ''}` }, w), i < words.length - 1 ? ' ' : '']));
    caps.replaceChildren(aiLine);
    if (reduce) {
      caps.append(h('p', { class: 'caption me' }, s.me));
      if (s.fix) caps.append(h('span', { class: 'caption-fix' }, h('del', null, s.fix[0]), h('ins', null, s.fix[1])));
      return;
    }
    sphere.className = 'sphere face speaking'; pulse(true);
    const spans = aiLine.querySelectorAll('.wd');
    spans.forEach((sp, i) => later(() => sp.classList.add('on'), 300 + i * 260));
    const tAi = 300 + spans.length * 260 + 500;
    later(() => { pulse(false); sphere.className = 'sphere face listening'; }, tAi);
    const me = h('p', { class: 'caption me' });
    later(() => caps.append(me), tAi + 200);
    const meWords = s.me.split(' ');
    meWords.forEach((_, i) => later(() => { me.textContent = meWords.slice(0, i + 1).join(' '); }, tAi + 300 + i * 220));
    const tMe = tAi + 300 + meWords.length * 220 + 400;
    later(() => { sphere.className = 'sphere face thinking'; if (s.fix) caps.append(h('span', { class: 'caption-fix' }, h('del', null, s.fix[0]), h('ins', null, s.fix[1]))); }, tMe);
    later(() => { sphere.className = 'sphere face'; idx++; play(); }, tMe + 2600);
  };
  play();
  onLeave(() => { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(raf); });
  return h('div', { class: 'voice-card' }, head, h('div', { class: 'vc-center' }, sphere), caps,
    h('div', { class: 'vc-foot', 'aria-hidden': 'true' }, h('span', { class: 'vc-say' }, icon('mic'), `${t('drill.say')} · 92%`), h('span', { class: 'mic small' }, icon('mic'))));
}

function temperDemo() {
  const persona = { presetId: 'en-f', face: 'emma', name: 'Emma', gender: 'female' };
  const stage = h('div', { class: 'temper-stage', 'aria-live': 'polite' });
  const show = (code) => {
    stage.replaceChildren(
      h('div', { class: 'msg me' }, h('div', { class: 'stack' }, h('div', { class: 'bubble spoken' }, 'How old you are?'))),
      h('div', { class: 'fixes' }, h('div', { class: 'fix' }, h('div', { class: 'pen' }, h('del', null, 'How old you are'), h('ins', null, 'How old are you')))),
      h('div', { class: 'msg' }, personaAvatar(persona, 'sm'), h('div', { class: 'bubble' }, t(`ai.sample.${code}`))),
    );
  };
  const tiles = optionTiles(state.config.temperaments.map((x) => ({ value: x.code, label: L(x.name), hint: L(x.hint) })),
    { selected: 'angry', cols: 1, onchange: show, dangerValue: 'angry' });
  show('angry');
  return h('div', { class: 'temper' }, h('div', { class: 'temper-picker' }, tiles), stage);
}

function langSwitch() {
  return h('select', { class: 'lang-switch', 'aria-label': 'Language', onchange: (e) => { setLang(e.target.value); navigate(currentPath(), { replace: true }); } },
    state.config.uiLangs.map((c) => h('option', { value: c, selected: c === getLang() }, UI_LANG_NAMES[c])));
}

const waveBars = () => h('div', { class: 'wave', 'aria-hidden': 'true' }, [10, 22, 34, 18, 40, 26, 14, 30, 44, 20, 12, 28, 36, 16, 8].map((x) => h('i', { style: { height: `${x}px` } })));

export default function landing({ onLeave }) {
  const { brand, languages } = state.config;
  const crowd = [{ id: 7, name: 'Lena M' }, { id: 3, name: 'Kenji' }, { id: 11, name: 'Aziz R' }, { id: 5, name: 'Sofia' }, { id: 9, name: 'Omar' }];

  return h('div', null,
    h('header', { class: 'site-header' },
      h('a', { class: 'logo', href: '/', 'data-link': '' }, logoMark(), brand),
      h('nav', null, langSwitch(),
        state.user
          ? h('a', { class: 'btn', href: '/onboarding', 'data-link': '' }, t('ob.next'))
          : [h('a', { class: 'btn btn-quiet hide-sm', href: '/login', 'data-link': '' }, t('nav.login')),
            h('a', { class: 'btn', href: '/signup', 'data-link': '' }, t('nav.signup'))])),

    h('section', { class: 'hero' },
      h('div', { class: 'hero-copy' },
        h('h1', null, t('land.title')),
        h('p', null, t('land.sub')),
        h('div', { class: 'hero-actions' },
          h('a', { class: 'btn btn-sun btn-lg', href: '/signup', 'data-link': '' }, t('land.cta')),
          h('a', { class: 'btn btn-ghost btn-lg', href: '/login', 'data-link': '' }, t('land.cta2'))),
        h('div', { class: 'hero-langs', 'aria-label': t('land.langs') }, languages.map((l) => h('span', null, flagImg(l.code), l.native)))),
      voiceCard(onLeave)),

    h('section', { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', null, t('land.modes.title')), h('p', null, t('land.modes.sub'))),
      h('div', { class: 'modes' },
        h('article', { class: 'mode feature' },
          h('div', { class: 'visual' }, h('div', { class: 'people' }, ['emma', 'dima', 'lin'].map((f) => personaAvatar({ face: f, name: f }, 'lg')))),
          h('h3', null, t('land.mode.ai')), h('p', null, t('land.mode.ai.text'))),
        h('article', { class: 'mode' },
          h('div', { class: 'visual' }, h('div', { class: 'people pair' }, ['jake', 'alina'].map((f) => personaAvatar({ face: f, name: f }, 'lg')))),
          h('h3', null, t('land.mode.dm')), h('p', null, t('land.mode.dm.text'))),
        h('article', { class: 'mode' },
          h('div', { class: 'visual' }, h('div', { class: 'people' }, ['lin', 'dima', 'emma', 'jake', 'alina'].map((f) => personaAvatar({ face: f, name: f }, 'lg')))),
          h('h3', null, t('land.mode.group')), h('p', null, t('land.mode.group.text'))))),

    h('section', { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', null, t('land.how.title'))),
      h('div', { class: 'steps' }, [1, 2, 3].map((n) => h('div', { class: 'step-card' }, h('h3', null, t(`land.how.${n}`)), h('p', null, t(`land.how.${n}.text`)))))),

    h('section', { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', null, t('land.temper.title')), h('p', null, t('land.temper.sub'))),
      temperDemo()),

    h('section', { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', null, t('land.lang.title'))),
      h('div', { class: 'lang-wall' }, languages.map((l) => h('span', { lang: l.code }, l.native)))),

    h('div', { class: 'cta-band' },
      h('div', null, h('h2', null, t('land.cta.title')), h('p', null, t('land.cta.sub'))),
      h('a', { class: 'btn btn-lg', href: '/signup', 'data-link': '' }, t('land.cta'))),

    h('footer', { class: 'site-footer' },
      h('span', null, `© ${new Date().getFullYear()} ${brand}. ${t('land.footer')}`),
      h('span', null, 'parlaroom.com')));
}
