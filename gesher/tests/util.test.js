// npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/util.js');
const S = require('../js/scam.js');

test('csvCell quotes commas, quotes and new lines', () => {
  assert.equal(U.csvCell('a,b', ','), '"a,b"');
  assert.equal(U.csvCell('say "hi"', ','), '"say ""hi"""');
  assert.equal(U.csvCell('two\nlines', ','), '"two\nlines"');
  assert.equal(U.csvCell(null, ','), '');
  assert.equal(U.csvCell(12, ','), '12');
});

test('csvCell defuses spreadsheet formulas', () => {
  assert.equal(U.csvCell('=HYPERLINK("x")', ','), `"'=HYPERLINK(""x"")"`);
  assert.equal(U.csvCell('-5', ','), "'-5");
  assert.equal(U.csvCell('+972', ','), "'+972");
  assert.equal(U.csvCell('@x b', '\t'), "'@x b");
});

test('csvCell for tab-separated copy flattens tabs and new lines', () => {
  assert.equal(U.csvCell('a\tb\nc', '\t'), 'a b c');
});

test('safeReasons keeps only harmless explanations', () => {
  const ai = { verdict: 'scam', reasons: [
    'אל תלחצו על הקישור',
    'בנק לא מבקש קוד בהודעה',
    'התקשרו למספר 03-1234567 כדי לבדוק',
    'היכנסו לאתר bank-secure.com',
    '',
    42
  ] };
  assert.deepEqual(U.safeReasons(ai, 'suspicious', S.LEVEL), ['אל תלחצו על הקישור', 'בנק לא מבקש קוד בהודעה']);
});

test('safeReasons ignores an AI that is calmer than the rules', () => {
  assert.deepEqual(U.safeReasons({ verdict: 'clear', reasons: ['נראה בסדר'] }, 'clear', S.LEVEL), []);
  assert.deepEqual(U.safeReasons({ verdict: 'suspicious', reasons: ['כדאי לבדוק'] }, 'scam', S.LEVEL), []);
  assert.deepEqual(U.safeReasons({ verdict: 'whatever', reasons: ['x'] }, 'clear', S.LEVEL), []);
  assert.deepEqual(U.safeReasons(null, 'scam', S.LEVEL), []);
});

test('safeReasons keeps at most three short reasons', () => {
  const long = 'א'.repeat(300);
  const out = U.safeReasons({ verdict: 'scam', reasons: [long, 'ב', 'ג', 'ד'] }, 'scam', S.LEVEL);
  assert.equal(out.length, 3);
  assert.equal(out[0].length, 160);
});
