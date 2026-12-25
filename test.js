const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Minimal browser stub so data.js + app.js load unchanged in Node
const noop = () => {};
const elStub = () => ({
  classList: { add: noop, remove: noop, toggle: noop, contains: () => true },
  style: {},
  addEventListener: noop,
  appendChild: noop,
  focus: noop,
  textContent: '',
  innerHTML: '',
  value: ''
});

const sandbox = {
  console,
  Math,
  JSON,
  Number,
  String,
  Array,
  Object,
  Date,
  URLSearchParams: class { get() { return null; } },
  window: { location: { search: '' }, scrollTo: noop },
  document: {
    body: { classList: { add: noop } },
    getElementById: elStub,
    createElement: elStub
  },
  fetch: async () => ({ ok: true, json: async () => [] }),
  setTimeout,
  requestAnimationFrame: noop
};

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('data.js', 'utf8'), sandbox);
vm.runInContext(fs.readFileSync('app.js', 'utf8'), sandbox);

const get = expr => vm.runInContext(expr, sandbox);

// 1. Data integrity: 30 questions (4 choices each) & all 64 unique types in TIERS
assert.equal(get('QUESTIONS.length'), 30);
assert.ok(get('QUESTIONS.every(q => Array.isArray(q.choices) && q.choices.length === 4)'));
assert.equal(get('Object.keys(BASE_DETAIL).length'), 16);
assert.ok(get('Object.values(BASE_DETAIL).every(d => d.summary && d.strength && d.trap)'));
const tierTypes = get('TIERS.flatMap(t => t.types)');
assert.equal(tierTypes.length, 64);
assert.equal(new Set(tierTypes).size, 64);

// 2. Scoring: extreme +2 -> ESTJ-AH (100%), extreme -2 -> INFP-OC (100%)
get('answers = Array(30).fill(2); finishQuiz();');
assert.equal(get('myCode'), 'ESTJ-AH');
assert.equal(get('overallClarity'), 100);

get('answers = Array(30).fill(-2); finishQuiz();');
assert.equal(get('myCode'), 'INFP-OC');
assert.equal(get('overallClarity'), 100);

// 3. Tie-breaker: sum === 0 uses first question of each axis, clarity = 51%
get('answers = Array.from({length: 30}, (_, i) => [2, 2, -2, -1, -1][i % 5]); finishQuiz();');
assert.equal(get('myCode'), 'ESTJ-AH');
assert.equal(get('overallClarity'), 51);

// 4. Compatibility bounds & mode sensitivity
const same = sandbox.computeMatchPair('ESTJ-AH', 'ESTJ-AH', 'friend');
const diff = sandbox.computeMatchPair('ESTJ-AH', 'INFP-OC', 'work');
assert.equal(same.details.length, 6);
assert.ok(same.posPct >= 15 && same.posPct <= 99);
assert.ok(diff.negPct >= 10 && diff.negPct <= 99);
assert.ok(same.posPct > diff.posPct);
assert.ok(diff.negPct > same.negPct);

// 5. normalizeParticipants filters invalid codes, parses string scores, and keeps latest per name
const norm = sandbox.normalizeParticipants([
  { name: 'Alice', mode: 'work', code: 'intj-oc', scores: '{"EI":-4}', clarity: 80 },
  { name: ' Alice ', mode: 'friend', code: 'ENFP-AH', scores: { EI: 6 }, clarity: 85 },
  { name: 'Bad', code: 'INVALID' }
]);
assert.equal(norm.length, 1);
assert.equal(norm[0].name, 'Alice');
assert.equal(norm[0].code, 'ENFP-AH');
assert.equal(norm[0].scores.EI, 6);

// 6. buildHostAiPrompt includes mode context, stats, pairs, Canvas HTML guess mode, and JSON
const promptText = sandbox.buildHostAiPrompt(norm, 'work');
assert.ok(promptText.includes('직장 동료 모임'));
assert.ok(promptText.includes('그룹 6축 분포'));
assert.ok(promptText.includes('사전 계산 베스트 TOP 3'));
assert.ok(promptText.includes('Gemini Canvas'));
assert.ok(promptText.includes('정체 공개'));
assert.ok(promptText.includes('닮은꼴 유명 캐릭터'));
assert.ok(promptText.includes('ENFP-AH'));
assert.equal(typeof sandbox.clearSheetData, 'function');

console.log('All 6 checks passed.');
