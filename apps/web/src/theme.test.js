import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cssVariablesResolver, theme, tokens } from './theme.js';


const lin = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

// __dirname (set by vitest) is this file's folder, so the suite passes from any working directory.
const appCss = readFileSync(join(__dirname, 'styles/app.css'), 'utf8');

const { heritage, bronze, sage, kumkum } = theme.colors;

describe('heritage palette', () => {
  it('has 10 shades per palette with the token at shade 6', () => {
    for (const p of [heritage, bronze, sage, kumkum]) expect(p).toHaveLength(10);
    expect(heritage[6]).toBe('#4B3527');
    expect(bronze[6]).toBe('#87653B');
    expect(sage[6]).toBe('#7E8A6D');
    expect(kumkum[6]).toBe('#8C2E2C');
  });

  it('keeps the old names as aliases', () => {
    expect(theme.colors.indigo).toBe(heritage);
    expect(theme.colors.haldi).toBe(bronze);
    expect(theme.colors.yellow).toBe(bronze);
    expect(theme.colors.neem).toBe(sage);
    expect(theme.colors.green).toBe(sage);
    expect(theme.colors.red).toBe(kumkum);
    expect(theme.primaryColor).toBe('heritage');
    expect(theme.primaryShade).toBe(6);
  });

  it('exposes tokens under new and old keys', () => {
    expect(tokens).toMatchObject({
      ivory: '#F6F1E8', sandal: '#D9C7AE', clay: '#C2A484', heritage: '#4B3527', charcoal: '#1D1A18',
      bronze: '#87653B', sage: '#7E8A6D', chalk: '#F6F1E8', ink: '#1D1A18', indigo: '#4B3527',
      kumkum: '#8C2E2C', haldi: '#87653B', neem: '#7E8A6D',
    });
  });

  it('meets WCAG AA for text and filled buttons', () => {
    expect(contrast(tokens.ink, tokens.chalk)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens.muted, tokens.chalk)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(tokens.muted, tokens.sandal)).toBeGreaterThanOrEqual(4.5);
    for (const shade of [heritage[6], bronze[6], kumkum[6]]) {
      expect(contrast('#FFFFFF', shade)).toBeGreaterThanOrEqual(4.5);
    }
    // sage[6] is too light for white text; auto-contrast gives it charcoal text instead.
    expect(theme.autoContrast).toBe(true);
    expect(lum(sage[6])).toBeGreaterThan(theme.luminanceThreshold);
    expect(contrast(tokens.charcoal, sage[6])).toBeGreaterThanOrEqual(4.5);
    expect(lum(bronze[6])).toBeGreaterThan(0);
    expect(lum(bronze[6])).toBeLessThanOrEqual(theme.luminanceThreshold);
    for (const shade of [bronze[8], sage[8], kumkum[6]]) {
      expect(contrast(shade, tokens.ivory)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('remaps the css variables', () => {
    const text = appCss.toLowerCase();
    expect(text).toContain('--vs-chalk: #f6f1e8');
    expect(text).toContain('--vs-indigo: #4b3527');
    expect(text).toContain('--vs-ivory: #f6f1e8');
  });

  it('draws light and subtle text for sage and bronze from shade 8', () => {
    for (const color of ['bronze', 'haldi', 'yellow', 'sage', 'neem', 'green']) {
      for (const variant of ['light', 'subtle']) {
        const r = theme.variantColorResolver({ color, theme, variant });
        expect(r.color).toBe(`var(--mantine-color-${color}-8)`);
      }
      expect(theme.variantColorResolver({ color, theme, variant: 'filled' }).color).not.toContain('-8)');
    }
    // other colours keep Mantine's defaults
    expect(theme.variantColorResolver({ color: 'red', theme, variant: 'light' }).color).toBe('var(--mantine-color-red-light-color)');
    const tint = (hex, over) => {
      const mixc = (i) => Math.round(parseInt(over.slice(i, i + 2), 16) * 0.9 + parseInt(hex.slice(i, i + 2), 16) * 0.1);
      return '#' + [1, 3, 5].map((i) => mixc(i).toString(16).padStart(2, '0')).join('');
    };
    for (const shade of [bronze, sage]) {
      for (const bg of [tokens.ivory, '#FBF8F2']) {
        expect(contrast(shade[8], tint(shade[6], bg))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('warms gray and tints towards ivory', () => {
    const { gray } = theme.colors;
    expect(gray).toHaveLength(10);
    expect(contrast(gray[6], tokens.ivory)).toBeGreaterThanOrEqual(4.5); // dimmed text, descriptions
    expect(contrast(gray[5], '#FBF8F2')).toBeGreaterThanOrEqual(3); // placeholders
    for (const p of [heritage, bronze, sage, kumkum, gray]) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(p[0].slice(i, i + 2), 16));
      expect(r).toBeGreaterThanOrEqual(g); // warm: red >= green >= blue
      expect(g).toBeGreaterThanOrEqual(b - 2);
      expect(r).toBeLessThan(250); // not pure white
    }
  });

  it('maps dimmed text and the body to the vs variables', () => {
    const { light } = cssVariablesResolver(theme);
    expect(light['--mantine-color-dimmed']).toBe('var(--vs-muted)');
    expect(light['--mantine-color-body']).toBe('var(--vs-card)');
  });

  it('keeps the sidebar focus ring visible on heritage brown', () => {
    const block = appCss.match(/\.vs-nav-link:focus-visible[^{]*\{[^}]*\}/)[0];
    expect(block).toContain('var(--vs-clay)');
    expect(contrast(tokens.clay, tokens.heritage)).toBeGreaterThanOrEqual(3);
  });
});
