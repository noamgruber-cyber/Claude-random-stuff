/*
 * גשר – פונקציות עזר קטנות שאפשר לבדוק גם ב-Node.
 */
(function (root) {
  'use strict';

  /**
   * תא בטבלה לייצוא (CSV עם פסיקים, או טבלה עם טאבים להדבקה).
   * תא שמתחיל ב- = + - @ מקבל גרש בהתחלה, כדי שאקסל וגוגל שיטס לא יריצו אותו כנוסחה.
   */
  function csvCell(v, sep) {
    let s = String(v == null ? '' : v).replace(/\r\n?/g, '\n');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (sep === '\t') return s.replace(/[\t\n]/g, ' ');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  // סיבה שמכילה קישור, מספר טלפון או הוראה לפעול, לא מוצגת: היא עלולה להגיע מההודעה החשודה עצמה.
  // אזהרה בשלילה ("אל תלחצו") היא בסדר, לכן מורידים קודם את המילה שאחרי אל/לא/אין.
  const LINKISH = /(https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\b|\d[\d\s\-]{6,}\d)/i;
  const ACTION = /(לחצ|היכנס|הכנס|התקשר|חייג|השיב|תשיב|שלמו|תשלמ|העביר|תעביר|הורד|התקינ|מסר)/;
  const isRisky = r => LINKISH.test(r) || ACTION.test(r.replace(/(^|\s)(אל|לא|אין|אסור)\s+\S+/g, ' '));

  /**
   * מסנן את הסיבות שהעוזר החכם נתן להודעה חשודה.
   * מציגים אותן רק כשהעוזר מזהיר לפחות כמו הכללים שלנו, ורק סיבות שלא מבקשות לעשות משהו.
   */
  function safeReasons(ai, ruleVerdict, levels) {
    if (!ai || !Array.isArray(ai.reasons)) return [];
    if (ai.verdict === 'clear' || !(ai.verdict in levels)) return [];
    if (levels[ai.verdict] < levels[ruleVerdict]) return [];
    return ai.reasons
      .filter(r => typeof r === 'string' && r.trim() && !isRisky(r))
      .map(r => r.trim().slice(0, 160))
      .slice(0, 3);
  }

  const api = { csvCell, safeReasons };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GesherUtil = api;
})(typeof window !== 'undefined' ? window : globalThis);
