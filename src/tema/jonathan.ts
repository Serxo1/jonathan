import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

const DO_SISTEMA = '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif';

// Ciano da marca (#06B6D4). No claro ele é mais escuro, para o texto continuar legível.
export const jonathanTheme = defineTheme({
  name: 'jonathan',
  extends: neutralTheme,
  components: {
    'side-nav-item': { selected: { backgroundColor: 'var(--color-overlay-pressed)' } },
  },
  tokens: {
    '--font-family-body': DO_SISTEMA,
    '--font-family-heading': DO_SISTEMA,
    '--color-background-surface': ['#FFFFFF', '#1A1A1A'],
    '--color-background-card': ['#FFFFFF', '#232323'],
    '--color-background-muted': ['#F3F4F5', '#1F1F1F'],
    '--color-background-popover': ['#FFFFFF', '#242424'],
    '--color-text-primary': ['#141414', '#EDEDED'],
    '--color-accent': ['#0E7490', '#22D3EE'],
    '--color-on-accent': ['#FFFFFF', '#082F3A'],
    '--color-text-accent': ['#0E7490', '#22D3EE'],
    '--color-icon-accent': ['#0E7490', '#22D3EE'],
    '--color-accent-muted': ['#06B6D41F', '#06B6D42E'],
  },
});
