import React from 'react'
import { darkMediaQuery, themeLocalStorageKey } from '../shared'

// Apply the palette before first paint. The default CSS remains readable if
// the script never runs. Storage is optional, even when scripting is on.
export const InitTheme: React.FC = () => (
  <script
    dangerouslySetInnerHTML={{
      __html: `(function () {
        var theme;
        try { theme = window.localStorage.getItem('${themeLocalStorageKey}'); } catch {}
        if (theme !== 'dark' && theme !== 'light') {
          theme = window.matchMedia('${darkMediaQuery}').matches ? 'dark' : 'light';
        }
        document.documentElement.setAttribute('data-theme', theme);
      })();`,
    }}
    id="theme-script"
  />
)
