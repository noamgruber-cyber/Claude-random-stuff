/*
 * גשר – "בדקו לי הודעה".
 * בדיקה לפי כללים: מחפשים בהודעה את הסימנים המוכרים של הונאות טלפון וּוואטסאפ.
 * הבדיקה עובדת גם בלי חיבור ל-AI. כשיש חיבור, העוזר מוסיף דעה שנייה (ראו services.js),
 * ותמיד נבחרת התוצאה הזהירה יותר.
 */
(function (root) {
  'use strict';

  const M = (typeof module !== 'undefined' && module.exports) ? require('./matcher.js') : root.GesherMatcher;

  const LINK = /(https?:\/\/|www\.)\S+|\b[a-z0-9][a-z0-9-]*\.(?:com|co|net|org|info|xyz|top|site|online|link|ly|me|io|il|app|click|shop|biz|live|example)(?:\/\S*)?/i;
  const SHORT = /\b(?:bit\.ly|tinyurl\.com|t\.co|cutt\.ly|is\.gd|rb\.gy|tiny\.cc|shorturl\.at|ow\.ly|goo\.gl)\b/i;

  const RULES = [
    { id: 'link', w: 2, title: 'יש בהודעה קישור',
      why: 'נוכלים שולחים קישורים לאתרים מזויפים שנראים בדיוק כמו האמיתיים.',
      test: raw => LINK.test(raw) },
    { id: 'short', w: 2, title: 'הקישור מקוצר ומסתיר לאן הוא מוביל',
      why: 'קישור מקוצר מסתיר את הכתובת האמיתית של האתר.',
      test: raw => SHORT.test(raw) },
    { id: 'code', w: 3, title: 'מבקשים קוד, סיסמה או פרטים אישיים',
      why: 'בנק, קופת חולים או משטרה לא יבקשו לעולם קוד שקיבלתם בהודעה, סיסמה או פרטי אשראי.',
      words: ['קוד', 'קוד אימות', 'סיסמה', 'סיסמא', 'תעודת זהות', 'פרטי אשראי', 'מספר כרטיס', 'כרטיס אשראי', '3 ספרות', 'שלוש הספרות', 'תוקף הכרטיס', 'פרטי חשבון', 'פרטים אישיים', 'קוד סודי'] },
    { id: 'urgent', w: 2, title: 'לוחצים עליכם למהר',
      why: 'לחץ זמן נועד לגרום לכם לפעול לפני שתספיקו לחשוב או להתייעץ.',
      words: ['דחוף', 'דחופה', 'מיידי', 'מיידית', 'מיד', 'בהקדם', 'תוך 24 שעות', '24 שעות', 'היום בלבד', 'הזדמנות אחרונה', 'התראה אחרונה', 'עד מחר', 'לפני שיהיה מאוחר'] },
    { id: 'threat', w: 2, title: 'מאיימים בחסימה, קנס או תביעה',
      why: 'איום מפחיד הוא טריק נפוץ, כדי שתלחצו בלי לבדוק.',
      words: ['ייחסם', 'יחסם', 'נחסם', 'נחסמה', 'חסימת', 'הושעה', 'מושעה', 'קנס', 'תביעה', 'הוצאה לפועל', 'עיקול', 'מעצר', 'יבוטל', 'תבוטל', 'יוחזר לשולח', 'תוחזר לשולח'] },
    { id: 'prize', w: 2, title: 'מבטיחים פרס, החזר או מתנה',
      why: 'אם זה נשמע טוב מדי, כנראה שזה לא אמיתי. החזר כספי אמיתי לא מגיע בהודעה עם קישור.',
      words: ['זכית', 'זכיתם', 'זכייה', 'פרס', 'מתנה', 'הגרלה', 'החזר', 'החזר מס', 'מענק', 'הטבה', 'שובר', 'קופון', 'בחינם'] },
    { id: 'money', w: 2, title: 'מבקשים להעביר כסף או לשלם',
      why: 'בקשה להעביר כסף, בביט, בפייבוקס או בהעברה בנקאית, היא סימן אזהרה חזק.',
      words: ['להעביר', 'תעביר', 'תעבירי', 'תעבירו', 'העברה', 'העבירו', 'ביט', 'פייבוקס', 'paybox', 'העברה בנקאית', 'דמי משלוח', 'דמי מכס', 'עמלה', 'להסדיר תשלום', 'תשלום מיידי', 'לשלם עכשיו'] },
    { id: 'family', w: 3, title: 'מישהו טוען שהוא בן משפחה עם מספר חדש',
      why: '"היי אמא, זה המספר החדש שלי" היא הונאה מוכרת מאוד. התקשרו למספר הישן והמוכר כדי לבדוק.',
      words: ['מספר חדש', 'המספר החדש שלי', 'החלפתי מספר', 'הטלפון שלי נשבר', 'הטלפון נשבר', 'הטלפון נפל', 'הטלפון שלי נפל', 'אין לי גישה'] },
    { id: 'brand', w: 1, title: 'ההודעה משתמשת בשם של גוף רשמי',
      why: 'נוכלים משתמשים בשמות של בנקים, הדואר וחברות משלוחים. גוף אמיתי לא יבקש פרטים דרך קישור.',
      words: ['בנק', 'דואר ישראל', 'חבילה', 'משלוח', 'מכס', 'ביטוח לאומי', 'רשות המסים', 'מס הכנסה', 'חברת החשמל', 'משטרה', 'משטרת ישראל', 'קופת חולים', 'כרטיס האשראי שלך', 'נטפליקס', 'אמזון'] },
    { id: 'remote', w: 3, title: 'מבקשים להתקין אפליקציה או לתת שליטה על הטלפון',
      why: 'אפליקציות "שליטה מרחוק" נותנות לזר גישה מלאה לטלפון ולחשבון הבנק.',
      words: ['anydesk', 'אנידסק', 'teamviewer', 'טימוויוור', 'שליטה מרחוק', 'שיתוף מסך', 'להתקין', 'התקינו', 'תתקין', 'תתקיני', 'להוריד אפליקציה', 'הורידו את האפליקציה'] },
    { id: 'secret', w: 2, title: 'מבקשים לשמור את זה בסוד',
      why: 'מי שמבקש שלא תספרו לאף אחד רוצה שלא תתייעצו. תמיד מותר לשאול.',
      words: ['אל תספר', 'אל תספרי', 'אל תספרו', 'בסוד', 'לא לספר', 'רק בינינו'] }
  ];

  const ADVICE = {
    scam: [
      'לא לוחצים על הקישור ולא עונים להודעה.',
      'לא מוסרים שום קוד, סיסמה או פרטי אשראי.',
      'אפשר למחוק את ההודעה ולחסום את השולח.',
      'כבר לחצתם או מסרתם פרטים? מתקשרים מיד לבנק, למספר שעל גב הכרטיס.',
      'לדיווח ולייעוץ: מוקד 119 של מערך הסייבר הלאומי.'
    ],
    suspicious: [
      'לא ממהרים. מי שבאמת צריך אתכם יחכה שתבדקו.',
      'לא לוחצים על קישורים. נכנסים לאפליקציה או לאתר הרשמיים בעצמכם.',
      'כתוב שזה בן משפחה ממספר חדש? מתקשרים אליו למספר הישן שאתם מכירים.',
      'לא בטוחים? שולחים לתלמיד מתנדב לבדיקה.'
    ],
    clear: [
      'לא מצאנו סימנים מוכרים של הונאה, אבל אין בדיקה מושלמת.',
      'גם כאן: לא מוסרים קודים וסיסמאות לאף אחד.',
      'יש לכם תחושה לא טובה? היא חשובה. שאלו תלמיד מתנדב.'
    ]
  };

  const HEADLINE = {
    scam: 'זו כנראה הונאה',
    suspicious: 'יש כאן סימנים חשודים',
    clear: 'לא מצאנו סימני הונאה מוכרים'
  };

  const LEVEL = { clear: 0, suspicious: 1, scam: 2 };

  /** האם מילת אזהרה מופיעה בטקסט (מתחשב באותיות שימוש ובסיומות קצרות). */
  function hasWord(toks, kw) {
    const words = M.normalize(kw).split(' ').filter(Boolean);
    if (!words.length) return false;
    const fits = (formsSet, w) => {
      for (const f of formsSet) {
        if (f === w || f === M.stem(w)) return true;
        if (w.length >= 4 && f.startsWith(w) && f.length - w.length <= 3) return true;
      }
      return false;
    };
    for (let i = 0; i + words.length <= toks.length; i++) {
      if (words.every((w, j) => fits(toks[i + j], w))) return true;
    }
    return false;
  }

  function rawForms(text) {
    const n = M.normalize(text);
    if (!n) return [];
    return n.split(' ').map(tok => {
      const set = M.forms(tok);
      set.add(tok);
      for (const p of ['ה', 'ו', 'ב', 'ל', 'מ', 'ש', 'כ', 'וה', 'שה', 'וב', 'ול']) {
        if (tok.startsWith(p) && tok.length - p.length >= 2) set.add(tok.slice(p.length));
      }
      return set;
    });
  }

  function analyze(text) {
    const raw = String(text || '');
    const toks = rawForms(raw);
    const hit = new Set();
    for (const r of RULES) {
      const ok = r.test ? r.test(raw) : r.words.some(w => hasWord(toks, w));
      if (ok) hit.add(r.id);
    }
    let score = RULES.filter(r => hit.has(r.id)).reduce((s, r) => s + r.w, 0);
    if (hit.has('link') && ['code', 'money', 'prize', 'threat'].some(id => hit.has(id))) score += 2;
    if (hit.has('family') && hit.has('money')) score += 2;

    const verdict = score >= 5 ? 'scam' : score >= 2 ? 'suspicious' : 'clear';
    return {
      score,
      verdict,
      headline: HEADLINE[verdict],
      signs: RULES.filter(r => hit.has(r.id)).map(r => ({ id: r.id, title: r.title, why: r.why })),
      advice: ADVICE[verdict].slice()
    };
  }

  /** האם הטקסט שהוקלד בצ'אט הוא בעצם הודעה שהועתקה לבדיקה. */
  function looksLikeMessage(text) {
    const raw = String(text || '');
    if (LINK.test(raw)) return true;
    return raw.length >= 50 && analyze(raw).score >= 3;
  }

  /** האם יש בטקסט קישור (כתובת אתר). */
  const hasLink = text => LINK.test(String(text == null ? '' : text));

  const api = { analyze, looksLikeMessage, hasLink, RULES, ADVICE, HEADLINE, LEVEL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GesherScam = api;
})(typeof window !== 'undefined' ? window : globalThis);
