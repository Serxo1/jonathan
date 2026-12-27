import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

// Ciano da marca (#06B6D4). No claro ele é mais escuro, para o texto continuar legível.
export const jonathanTheme = defineTheme({
  name: 'jonathan',
  extends: neutralTheme,
  components: {
    'side-nav-item': { selected: { backgroundColor: 'var(--color-accent-muted)', color: 'var(--color-text-accent)' } },
  },
  tokens: {
    '--color-accent': ['#0E7490', '#22D3EE'],
    '--color-on-accent': ['#FFFFFF', '#082F3A'],
    '--color-text-accent': ['#0E7490', '#22D3EE'],
    '--color-icon-accent': ['#0E7490', '#22D3EE'],
    '--color-accent-muted': ['#06B6D41F', '#06B6D42E'],
  },
});
