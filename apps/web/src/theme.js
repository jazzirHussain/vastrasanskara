import { createTheme, defaultVariantColorsResolver } from '@mantine/core';

// The heritage palette: Heritage Brown, Kumkum Red, Antique Bronze, Moss Sage on Silk Ivory.
// Each tuple is centred on its token at shade 6 (Mantine's primary shade in light mode):
// shades 0-5 tint towards Silk Ivory (so tints are warm, never pure white), 7-9 shade towards Charcoal.
const heritage = ['#E8E2D9', '#D7CFC5', '#BCB1A6', '#A19388', '#827165', '#655144', '#4B3527', '#423024', '#392A21', '#2F251E'];
const kumkum = ['#EEE1D9', '#E3CEC6', '#D2AFA8', '#C1908A', '#AE6C68', '#9C4B48', '#8C2E2C', '#762A28', '#602624', '#492220'];
const bronze = ['#EDE6DA', '#E2D8C9', '#D0C1AD', '#BFAB92', '#AB9272', '#987A55', '#87653B', '#725634', '#5D472D', '#473826'];
const gray = ['#EBE5DC', '#DDD6CD', '#C7BFB5', '#B1A79D', '#978C81', '#807368', '#6B5D51', '#5A4E44', '#4A4038', '#3A322C'];
const sage = ['#ECE9DE', '#E0DED2', '#CDCEBE', '#BABEAB', '#A4AB94', '#90997F', '#7E8A6D', '#6B745C', '#575D4B', '#44473A'];

export const tokens = Object.freeze({
  ivory: '#F6F1E8',
  sandal: '#D9C7AE',
  clay: '#C2A484',
  heritage: '#4B3527',
  charcoal: '#1D1A18',
  bronze: '#87653B',
  sage: '#7E8A6D',
  kumkum: '#8C2E2C',
  // Old names, kept so existing call sites keep working.
  indigo: '#4B3527',
  ink: '#1D1A18',
  chalk: '#F6F1E8',
  haldi: '#87653B',
  neem: '#7E8A6D',
  rule: '#E4D8C6',
  muted: '#5E4F42',
});

const UI_FONT = 'Figtree, system-ui, -apple-system, "Segoe UI", sans-serif';
export const DISPLAY_FONT = '"Young Serif", Georgia, serif';

// Light and subtle text on a tint of the same hue: shade 6 of sage (3.1:1) and bronze (4.4:1)
// is too pale for small text, so sage and bronze (and their aliases) use shade 8. This covers
// Badge, Button, ActionIcon and Alert titles/icons in one place.
const DARK_TEXT_COLORS = new Set(['bronze', 'haldi', 'yellow', 'sage', 'neem', 'green']);
const variantColorResolver = (input) => {
  const result = defaultVariantColorsResolver(input);
  if ((input.variant === 'light' || input.variant === 'subtle') && DARK_TEXT_COLORS.has(input.color)) {
    return { ...result, color: `var(--mantine-color-${input.color}-8)` };
  }
  return result;
};

// Dimmed text and the page/body surface come from the app's own warm variables.
export const cssVariablesResolver = () => ({
  variables: {},
  light: {
    '--mantine-color-dimmed': 'var(--vs-muted)',
    '--mantine-color-body': 'var(--vs-card)',
  },
  dark: {},
});

export const theme = createTheme({
  colors: { gray, heritage, bronze, sage, kumkum, indigo: heritage, haldi: bronze, neem: sage, red: kumkum, yellow: bronze, green: sage },
  primaryColor: 'heritage',
  primaryShade: 6,
  // Sage[6] is too light for white text; auto-contrast gives filled sage charcoal text.
  // Note: autoContrast also applies to Mantine's built-in colours when they are filled.
  variantColorResolver,
  autoContrast: true,
  luminanceThreshold: 0.2,
  black: tokens.charcoal,
  fontFamily: UI_FONT,
  fontFamilyMonospace: 'ui-monospace, Consolas, monospace',
  fontSizes: { xs: '13px', sm: '15px', md: '15px', lg: '18px', xl: '24px' },
  lineHeights: { xs: '1.45', sm: '1.55', md: '1.55', lg: '1.45', xl: '1.3' },
  headings: {
    fontFamily: UI_FONT,
    fontWeight: '600',
    sizes: {
      h1: { fontSize: '32px', lineHeight: '1.2' },
      h2: { fontSize: '24px', lineHeight: '1.25' },
      h3: { fontSize: '18px', lineHeight: '1.35' },
      h4: { fontSize: '15px', lineHeight: '1.45' },
    },
  },
  radius: { xs: '4px', sm: '6px', md: '10px', lg: '10px', xl: '10px' },
  defaultRadius: 'sm',
  shadows: { md: '0 8px 24px rgba(75, 53, 39, 0.14)', lg: '0 12px 32px rgba(75, 53, 39, 0.16)' },
  focusRing: 'auto',
  cursorType: 'pointer',
  other: { chalk: tokens.chalk, rule: tokens.rule, ink: tokens.ink },
  components: {
    Paper: { defaultProps: { radius: 'md' } },
    Modal: { defaultProps: { radius: 'md', shadow: 'lg' } },
    Drawer: { defaultProps: { shadow: 'lg' } },
    Menu: { defaultProps: { shadow: 'md', radius: 'md' } },
    Badge: { defaultProps: { tt: 'none' } },
    Button: { defaultProps: { fw: 600 } },
  },
});
