import React from 'react'

export const LANGUAGE_KEY = 'lunas-language'

// Choose the language before the first paint: a ?lang= link, then the
// visitor's last choice, then the phone's own language. English otherwise.
export const InitLanguage: React.FC = () => (
  <script
    dangerouslySetInnerHTML={{
      __html: `(function () {
        var lang = new URLSearchParams(location.search).get('lang');
        if (lang !== 'fil' && lang !== 'en') {
          try { lang = window.localStorage.getItem('${LANGUAGE_KEY}'); } catch {}
        }
        if (lang !== 'fil' && lang !== 'en') {
          lang = /^(fil|tl)\\b/i.test(navigator.language || '') ? 'fil' : 'en';
        }
        document.documentElement.setAttribute('data-lang', lang);
        document.documentElement.lang = lang;
      })();`,
    }}
    id="language-script"
  />
)
