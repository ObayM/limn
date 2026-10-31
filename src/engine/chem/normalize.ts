const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_INDIC = '۰۱۲۳۴۵۶۷۸۹';

export function normalizeName(text: string): string {
  let out = text.normalize('NFKC');
  out = out.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)));
  out = out.replace(/[۰-۹]/g, (d) => String(EXTENDED_INDIC.indexOf(d)));
  out = out.replace(/[ً-ٰٟـ]/g, '');
  out = out.replace(/[ىي]/g, 'ي').replace(/ة/g, 'ه').replace(/[أإآ]/g, 'ا');
  out = out.replace(/[،٫٬,;]/g, ',');
  out = out.replace(/[‐-―−]/g, '-');
  out = out.replace(/حمض\s+ال/g, 'حمض ');
  out = out.replace(/[\s\-,()$]/g, '');
  return out.toLowerCase();
}
