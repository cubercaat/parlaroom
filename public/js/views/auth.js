import { state, navigate, refreshUser } from '../app.js';
import { t, getLang } from '../i18n.js';
import { post } from '../api.js';
import { h, logoMark, errorText } from '../ui.js';

export default function auth({ props }) {
  const signup = props.mode === 'signup';
  const err = h('p', { class: 'form-error', role: 'alert' });
  const btn = h('button', { class: 'btn btn-lg btn-block', type: 'submit' }, t(signup ? 'auth.signup.btn' : 'auth.login.btn'));

  const field = (name, label, attrs, hint) => h('label', { class: 'field' },
    h('span', null, label), h('input', { class: 'input', name, required: true, ...attrs }), hint ? h('small', null, hint) : null);

  const form = h('form', {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      const data = Object.fromEntries(new FormData(form));
      btn.disabled = true;
      try {
        await post(signup ? '/auth/register' : '/auth/login', { ...data, uiLang: getLang() });
        const user = await refreshUser();
        navigate(user.onboarded ? '/home' : '/onboarding', { replace: true });
      } catch (ex) {
        err.textContent = errorText(ex);
        btn.disabled = false;
      }
    },
  },
  h('div', null, h('h2', null, t(signup ? 'auth.signup.title' : 'auth.login.title')), h('p', { class: 'muted', style: { marginTop: '.5rem' } }, t(signup ? 'auth.signup.sub' : 'auth.login.sub'))),
  signup ? field('name', t('auth.name'), { autocomplete: 'given-name', maxlength: 40 }) : null,
  field('email', t('auth.email'), { type: 'email', autocomplete: 'email', inputmode: 'email' }),
  field('password', t('auth.password'), { type: 'password', autocomplete: signup ? 'new-password' : 'current-password', minlength: 8 }, signup ? t('auth.password.hint') : null),
  err, btn,
  signup ? h('p', { class: 'faint' }, t('auth.terms')) : null,
  h('a', { href: signup ? '/login' : '/signup', 'data-link': '' }, t(signup ? 'auth.toLogin' : 'auth.toSignup')));

  return h('div', { class: 'auth-wrap' },
    h('aside', { class: 'auth-art' },
      h('a', { class: 'logo', href: '/', 'data-link': '' }, logoMark(), state.config.brand),
      h('blockquote', null, t('auth.quote')),
      h('p', { class: 'faint' }, state.config.languages.map((l) => l.native).join('  ·  '))),
    h('div', { class: 'auth-form' }, form));
}
