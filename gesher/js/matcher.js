/*
 * גשר – זיהוי הבקשה.
 * מתאים את מה שהוותיק כתב או אמר לאחד המדריכים הבדוקים, לפי מילות מפתח.
 * מטפל בעברית: אותיות סופיות, ניקוד, אותיות שימוש בתחילת מילה (ו, ה, ב, ל, מ, ש, כ)
 * וסיומות רבים ונקבה (ים, ות, ית, ה).
 */
(function (root) {
  'use strict';

  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  const PREFIXES = ['וכש', 'וש', 'וה', 'וב', 'ול', 'ומ', 'שה', 'שב', 'של', 'כש', 'מה', 'בה', 'לה', 'ה', 'ו', 'ב', 'ל', 'מ', 'ש', 'כ'];

  function normalize(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(/[֑-ׇ]/g, '')
      .replace(/[ךםןףץ]/g, c => FINALS[c])
      .replace(/["'`׳״]/g, '')
      .replace(/[^א-תa-z0-9]+/g, ' ')
      .trim();
  }

  /** מוריד סיומת רבים/נקבה. מקבל מילה אחרי normalize, כלומר ם כבר הפכה ל-מ. */
  function stem(w) {
    w = normalize(w);
    if (w.length > 5 && w.endsWith('יות')) return w.slice(0, -3);
    if (w.length > 4 && /(ות|ימ|ית)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('ה')) return w.slice(0, -1);
    return w;
  }

  // אחרי מ, ש או כ בודדות חייבות להישאר 4 אותיות לפחות: "מכתב" הוא לא "כתב", "שמים" הוא לא "מים".
  const STRICT = new Set(['מ', 'ש', 'כ']);

  /** כל הצורות האפשריות של מילה: עם ובלי אותיות שימוש, אחרי הורדת סיומת. */
  function forms(tok) {
    tok = normalize(tok);
    const out = new Set([stem(tok)]);
    for (const p of PREFIXES) {
      const rest = tok.length - p.length;
      if (tok.startsWith(p) && rest >= (STRICT.has(p) ? 4 : 2)) out.add(stem(tok.slice(p.length)));
    }
    return out;
  }

  function tokens(text) {
    const n = normalize(text);
    return n ? n.split(' ').map(forms) : [];
  }

  function phraseIn(toks, phrase) {
    const words = normalize(phrase).split(' ').filter(Boolean).map(stem);
    if (!words.length) return false;
    for (let i = 0; i + words.length <= toks.length; i++) {
      if (words.every((w, j) => toks[i + j].has(w))) return true;
    }
    return false;
  }

  /**
   * מדרג את הכוונות לפי הטקסט.
   * מחזיר { ranked, top, confident, candidates }.
   * confident – יש התאמה ברורה (3 נקודות לפחות, ופער של 2 מהבאה בתור).
   */
  function match(text, intents) {
    const toks = tokens(text);
    const ranked = intents.map(it => {
      let score = 0;
      for (const k of it.keywords.strong || []) if (phraseIn(toks, k)) score += 3;
      for (const k of it.keywords.weak || []) if (phraseIn(toks, k)) score += 1;
      return { id: it.id, score };
    }).filter(r => r.score > 0).sort((a, b) => b.score - a.score);

    const top = ranked[0] || null;
    const second = ranked[1] || null;
    const confident = !!top && top.score >= 3 && (!second || top.score - second.score >= 2);
    const candidates = confident ? [] : ranked.slice(0, 4);
    return { ranked, top, confident, candidates };
  }

  const api = { normalize, stem, forms, tokens, phraseIn, match };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GesherMatcher = api;
})(typeof window !== 'undefined' ? window : globalThis);
