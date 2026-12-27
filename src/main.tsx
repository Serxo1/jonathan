import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import ptBR from '@astryxdesign/core/locales/pt-BR.generated.js';
import { Theme } from '@astryxdesign/core/theme';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import '@astryxdesign/theme-neutral/fonts.css';
import { jonathanTheme } from './tema/jonathan.js';
import './tema/jonathan.css';

createRoot(document.getElementById('raiz')!).render(
  <StrictMode>
    <InternationalizationProvider locale="pt-BR" messages={{ 'pt-BR': ptBR }}>
      <Theme theme={jonathanTheme}>
        <App />
      </Theme>
    </InternationalizationProvider>
  </StrictMode>,
);
