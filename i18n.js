// i18n.js
// "i18n" is short for "internationalization" (i + 18 letters + n) —
// common shorthand in web dev. This file SWAPS the text on the page when
// a language is picked, and drives the language dropdown in the header.
// It relies on the `translations` object defined in translations.js,
// loaded just before this file.

const LANG_SHORT_LABELS = { en: 'EN', es: 'ES', de: 'DE', ar: 'AR', am: 'አማ' };

function setLanguage(lang) {
  const dict = translations[lang];
  if (!dict) return; // safety check: bail out if we don't have this language

  // Find every element on the page tagged with data-i18n="someKey"
  // and replace its text with the matching translation.
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n; // reads the data-i18n="..." value
    if (dict[key]) {
      el.textContent = dict[key];
    }
  });

  // Placeholders (the grey hint text inside a box): data-i18n-ph="someKey"
  document.querySelectorAll('[data-i18n-ph]').forEach(el => {
    const key = el.dataset.i18nPh;
    if (dict[key]) el.placeholder = dict[key];
  });

  // Arabic reads right-to-left. Setting the `dir` attribute on <html>
  // is a built-in browser feature — it flips text direction and
  // punctuation automatically for anything not overridden by CSS.
  document.documentElement.dir = (lang === 'ar') ? 'rtl' : 'ltr';
  document.documentElement.lang = lang;

  // Highlight the active language inside the dropdown menu
  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
  });

  // Update the visible toggle button (e.g. "EN ▾") to match
  const label = document.getElementById('langToggleLabel');
  if (label) label.textContent = LANG_SHORT_LABELS[lang] || lang.toUpperCase();

  // Re-apply any admin-edited site settings (custom hero text, contact email)
  // on top of the translated text. Defined in api-client.js.
  if (typeof applySiteSettings === 'function') applySiteSettings();

  // Re-apply admin-edited page content (About page) in this language. Defined in about-render.js.
  if (typeof applyPageContent === 'function') applyPageContent(lang);
  // ...and the home page "Who We Are" section. Defined in home-render.js.
  if (typeof applyHomeContent === 'function') applyHomeContent(lang);
  // ...and Things To Do (tours.html cards, region.html). Defined in things-render.js.
  if (typeof applyThingsContent === 'function') applyThingsContent(lang);

  // Remember the choice first, so t('...') in the page's own code uses the new language.
  localStorage.setItem('site-language', lang);
  // Pages with text drawn by their own code (e.g. the sign-up page) redraw it here.
  if (typeof onPageLanguage === 'function') onPageLanguage(lang);

  // Remember the choice so it persists across pages and future visits.
  // localStorage saves data in the visitor's own browser, with no server needed.
  localStorage.setItem('site-language', lang);
}

// --- Dropdown open/close behavior ---
function initLangDropdown() {
  const toggle = document.getElementById('langToggle');
  const menu = document.getElementById('langMenu');
  if (!toggle || !menu) return;

  function openMenu() {
    menu.classList.add('open');
    toggle.setAttribute('aria-expanded', 'true');
  }
  function closeMenu() {
    menu.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  }

  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.classList.contains('open') ? closeMenu() : openMenu();
  });

  // Close when picking a language, or clicking anywhere else on the page
  menu.querySelectorAll('.lang-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setLanguage(btn.dataset.lang);
      closeMenu();
    });
  });
  document.addEventListener('click', (e) => {
    if (!menu.contains(e.target) && e.target !== toggle) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initLangDropdown();

  // On page load, use whatever language was last selected (default: English)
  const savedLang = localStorage.getItem('site-language') || 'en';
  setLanguage(savedLang);
});
