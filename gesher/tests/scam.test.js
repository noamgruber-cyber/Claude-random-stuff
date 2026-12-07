// npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/scam.js');

const ids = r => r.signs.map(s => s.id).sort();

test('parcel scam with a link and urgency is flagged as a scam', () => {
  const r = S.analyze('דואר ישראל: החבילה שלך מעוכבת במכס. יש להסדיר תשלום של 7.90 ש"ח תוך 24 שעות, אחרת החבילה תוחזר לשולח: https://doar-il-delivery.example/pay');
  assert.equal(r.verdict, 'scam');
  for (const id of ['link', 'urgent', 'brand', 'money', 'threat']) assert.ok(ids(r).includes(id), id);
});

test('"hi mom, new number" asking for money is flagged as a scam', () => {
  const r = S.analyze('היי אמא, זה המספר החדש שלי, הטלפון נפל ונשבר. אני צריך דחוף להעביר תשלום ואין לי גישה לחשבון. תוכלי להעביר לי 2,400 ש"ח בביט? אחזיר מחר');
  assert.equal(r.verdict, 'scam');
  assert.ok(ids(r).includes('family'));
  assert.ok(ids(r).includes('money'));
});

test('bank asking for a verification code is a scam', () => {
  const r = S.analyze('הבנק: זיהינו פעילות חריגה בחשבונך. החשבון ייחסם. שלחו מיד את קוד האימות שקיבלתם');
  assert.equal(r.verdict, 'scam');
  assert.ok(ids(r).includes('code'));
  assert.ok(ids(r).includes('threat'));
});

test('remote-access request is caught', () => {
  const r = S.analyze('שלום מדברים מהתמיכה של הבנק, תתקיני בבקשה את אנידסק כדי שנעזור לך');
  assert.ok(ids(r).includes('remote'));
  assert.notEqual(r.verdict, 'clear');
});

test('a plain appointment reminder has no warning signs', () => {
  const r = S.analyze('שלום רחל, תזכורת: התור שלך לד"ר כהן ביום שלישי 10.12 בשעה 09:30. לביטול השיבו "בטל".');
  assert.equal(r.verdict, 'clear');
  assert.equal(r.signs.length, 0);
});

test('"קודם" is not mistaken for "קוד"', () => {
  const r = S.analyze('קודם כל תודה רבה על העזרה אתמול');
  assert.equal(r.signs.length, 0);
});

test('any link alone is at least suspicious', () => {
  assert.equal(S.analyze('תראי את זה www.example.com').verdict, 'suspicious');
});

test('looksLikeMessage tells a pasted message from a question', () => {
  assert.equal(S.looksLikeMessage('איך קובעים תור לרופא'), false);
  assert.equal(S.looksLikeMessage('זכית בפרס! היכנסו עכשיו https://win.example'), true);
});

test('hasLink spots web addresses only', () => {
  assert.ok(S.hasLink('תשלמו כאן https://pay.example/x'));
  assert.ok(S.hasLink('www.example.com'));
  assert.ok(!S.hasLink('איך שולחים תמונה לנכד?'));
});
