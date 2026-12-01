import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PdfPrinter from 'pdfmake';

const fontDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../assets/fonts');
const regular = path.join(fontDir, 'NotoSans-Regular.ttf');
const bold = path.join(fontDir, 'NotoSans-Bold.ttf');
const serif = path.join(fontDir, 'NotoSerif-Bold.ttf');
export const FONT_FILES = Object.freeze({ regular, bold, serif });

// Noto Sans (SIL OFL) has the rupee sign; the standard PDF fonts do not. Noto Serif Bold sets the
// business name in the document header; it is the only serif weight bundled, so every style maps to it.
const printer = new PdfPrinter({
  NotoSans: { normal: regular, bold, italics: regular, bolditalics: bold },
  NotoSerif: { normal: serif, bold: serif, italics: serif, bolditalics: serif },
});

/** Renders a pdfmake document definition to a PDF Buffer (A4, Noto Sans). A `background` in the definition is kept. */
export function renderPdf(docDefinition) {
  return new Promise((resolve, reject) => {
    const doc = printer.createPdfKitDocument({
      pageSize: 'A4',
      pageMargins: [40, 40, 40, 48],
      ...docDefinition,
      defaultStyle: { font: 'NotoSans', fontSize: 9, ...docDefinition.defaultStyle },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}
