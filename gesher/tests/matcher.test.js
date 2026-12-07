// npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/matcher.js');
const G = require('../js/guides.js');

const route = text => {
  const r = M.match(text, G.INTENTS);
  return r.confident ? r.top.id : null;
};

test('normalize: final letters, niqqud and punctuation', () => {
  assert.equal(M.normalize('שָׁלוֹם, עולם!'), 'שלומ עולמ');
  assert.equal(M.normalize('ד"ר כהן'), 'דר כהנ');
});

test('forms strip Hebrew prefixes and plural endings', () => {
  assert.ok(M.forms('לרופא').has('רופא'));
  assert.ok(M.forms('בוידאו').has('וידאו'));
  assert.ok(M.forms('התמונות').has(M.stem('תמונה')));
  assert.ok(M.forms('לנכדים').has(M.stem('נכד')));
  assert.ok(M.forms('רופאים').has('רופא'), 'plural after the final mem is normalized');
  assert.ok(M.forms('תורים').has('תור'));
});

test('strict prefixes מ/ש/כ need a long enough remainder', () => {
  assert.ok(!M.forms('מכתב').has('כתב'), '"מכתב" is a letter, not "writing"');
  assert.ok(!M.forms('שמים').has('מים'));
  assert.ok(M.forms('מהטלפון').has('טלפונ'));
});

const cases = [
  ['איך קובעים תור לרופא?', 'doctor'],
  ['אני צריכה לקבוע תור במכבי', 'doctor'],
  ['איך משלמים ארנונה', 'bill'],
  ['הגיע לי חשבון חשמל ואני רוצה לשלם', 'bill'],
  ['אני רוצה לשלוח לנכדה תמונה בווטסאפ', 'wa-photo'],
  ['לדבר עם הנכדים בוידאו', 'wa-video'],
  ['איך שולחים הודעה קולית', 'wa-voice'],
  ['הכתב קטן מדי ואני לא רואה', 'text-size'],
  ['איך עושים צילום מסך', 'screenshot'],
  ['מישהו מטריד אותי, איך חוסמים? רוצה לחסום אותו', 'block'],
  ['קיבלתי הודעה חשודה', 'scam'],
  ['רוצה לדבר עם תלמיד', 'human'],
  ['איך מגדילים את הכתב', 'text-size'],
  ['הרופאים שלי במכבי, איך קובעים', 'doctor'],
  ['קבעתי תורים ורוצה עוד אחד', 'doctor'],
  ['יש לי מספרים מטרידים, רוצה לחסום', 'block']
];

for (const [text, id] of cases) {
  test(`routes "${text}" → ${id}`, () => assert.equal(route(text), id));
}

test('"מכתב" does not send to the text-size guide', () => {
  assert.equal(route('קיבלתי מכתב מביטוח לאומי ולא הבנתי'), null);
});

test('no guide for an unrelated request', () => {
  const r = M.match('מה מזג האוויר מחר בתל אביב', G.INTENTS);
  assert.equal(r.top, null);
});

test('an ambiguous request returns candidates instead of guessing', () => {
  const r = M.match('וואטסאפ', G.INTENTS);
  assert.equal(r.confident, false);
  assert.ok(r.candidates.length >= 2);
  assert.ok(r.candidates.every(c => c.id.startsWith('wa-') || c.id === 'block'));
});

test('every guide is well formed', () => {
  const ids = new Set();
  for (const g of G.GUIDES) {
    assert.ok(!ids.has(g.id), `duplicate id ${g.id}`);
    ids.add(g.id);
    assert.ok(g.title && g.steps.length >= 3, g.id);
    assert.match(g.checked, /^\d{4}-\d{2}-\d{2}$/);
    g.steps.forEach((s, i) => {
      for (const phone of ['android', 'iphone']) {
        const st = G.stepOf(g, i, phone);
        assert.ok(st.text && st.text.length > 10, `${g.id} step ${i} (${phone})`);
      }
    });
  }
});
