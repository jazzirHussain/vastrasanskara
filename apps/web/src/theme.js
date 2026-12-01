import { createTheme } from '@mantine/core';

// The heritage palette: Heritage Brown, Kumkum Red, Antique Bronze, Moss Sage on Silk Ivory.
// Each tuple is centred on its token at shade 6 (Mantine's primary shade in light mode):
// shades 0-5 tint towards white, 7-9 shade towards Charcoal.
const heritage = ['#F1EFEE', '#DFDBD8', '#C2BAB6', '#A1968F', '#817268', '#645145', '#4B3527', '#423024', '#392A21', '#2F251E'];
const kumkum = ['#F6EEEE', '#EAD9D9', '#D8B8B7', '#C39291', '#AF6D6B', '#9C4B4A', '#8C2E2C', '#762A28', '#602624', '#492220'];
const bronze = ['#F5F3EF', '#E9E3DC', '#D6CBBC', '#C1AF99', '#AB9376', '#987B56', '#87653B', '#725634', '#5D472D', '#473826'];
const sage = ['#F5F6F3', '#E8EAE5', '#D3D7CD', '#BCC2B3', '#A5AD99', '#909A81', '#7E8A6D', '#6B745C', '#575D4B', '#44473A'];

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

// Light-variant alerts colour their title and icon with shade 6, which is too pale for sage and
// borderline for bronze as small text; draw them from shade 8 instead.
const ALERT_TEXT = { neem: sage[8], green: sage[8], haldi: bronze[8], yellow: bronze[8] };
export const alertStyles = (_theme, props) => {
  const text = ALERT_TEXT[props.color];
  return text ? { title: { color: text }, icon: { color: text } } : {};
};

export const theme = createTheme({
  colors: { heritage, bronze, sage, kumkum, indigo: heritage, haldi: bronze, neem: sage, red: kumkum, yellow: bronze, green: sage },
  primaryColor: 'heritage',
  primaryShade: 6,
  // Sage[6] is too light for white text; auto-contrast gives filled sage charcoal text.
  // Note: autoContrast also applies to Mantine's built-in colours when they are filled.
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
    Alert: { styles: alertStyles },
    Badge: { defaultProps: { tt: 'none' } },
    Button: { defaultProps: { fw: 600 } },
  },
});
