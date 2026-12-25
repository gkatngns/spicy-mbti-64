// 0. Google Sheets Web App Endpoint
const SHEET_API_URL = "https://script.google.com/macros/s/AKfycby10I9reEo6QMDkrJERRE1XwWQh55CPLjGCMO7QrDGedH51812U5dRbEN2CG20hcBR3/exec";

// 1. State
let currentMode = 'friend'; // 'friend' | 'work'
let participantName = '';
let currentIdx = 0;
let answers = []; // stores +2, +1, -1, -2 per question
let myCode = '';
let axisResults = [];
let overallClarity = 0;

// Host Dashboard State
let hostMode = 'friend';
let hostParticipants = [];

const AXES_META = [
  { key: 'EI', label: '에너지 방향', left: 'E', right: 'I' },
  { key: 'SN', label: '정보 처리', left: 'S', right: 'N' },
  { key: 'TF', label: '판단 기준', left: 'T', right: 'F' },
  { key: 'JP', label: '실행 양식', left: 'J', right: 'P' },
  { key: 'AO', label: '멘탈/자기확신', left: 'A', right: 'O' },
  { key: 'HC', label: '소통/대인관계', left: 'H', right: 'C' }
];

// Init Partner Dropdown
const MBTI_LIST = Object.keys(BASE_DESC);
const pSelect = document.getElementById('partner-mbti');
MBTI_LIST.forEach(m => {
  const opt = document.createElement('option');
  opt.value = m;
  opt.textContent = m;
  pSelect.appendChild(opt);
});

// Clear name error on input
const nameInputEl = document.getElementById('participant-name');
if (nameInputEl) {
  nameInputEl.addEventListener('input', () => {
    nameInputEl.classList.remove('invalid');
    document.getElementById('name-error').classList.add('hidden');
  });
  nameInputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') startQuiz();
  });
}

function setMode(mode) {
  currentMode = mode;
  document.getElementById('btn-mode-friend').classList.toggle('active', mode === 'friend');
  document.getElementById('btn-mode-work').classList.toggle('active', mode === 'work');
}

function startQuiz() {
  const input = document.getElementById('participant-name');
  const err = document.getElementById('name-error');
  const trimmed = input.value.trim();

  if (!trimmed) {
    input.classList.add('invalid');
    err.classList.remove('hidden');
    input.focus();
    return;
  }

  participantName = trimmed;
  currentIdx = 0;
  answers = [];
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('quiz-screen').classList.remove('hidden');
  renderQuestion('next');
}

function renderQuestion(direction) {
  const q = QUESTIONS[currentIdx];
  document.getElementById('progress-bar').style.width = `${((currentIdx + 1) / QUESTIONS.length) * 100}%`;
  document.getElementById('q-counter').textContent = `${currentIdx + 1} / ${QUESTIONS.length}`;
  document.getElementById('q-axis-label').textContent = `상황 ${currentIdx + 1}`;
  document.getElementById('q-text').textContent = q.q;
  document.getElementById('back-btn').style.visibility = currentIdx === 0 ? 'hidden' : 'visible';

  const prevVal = answers[currentIdx];
  const listEl = document.getElementById('choice-list');
  listEl.innerHTML = '';
  q.choices.forEach((c, idx) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn' + (prevVal === c.score ? ' selected' : '');
    btn.innerHTML = `<span class="choice-num">${idx + 1}</span><span>${escapeHtml(c.text)}</span>`;
    btn.onclick = () => answerScore(c.score);
    listEl.appendChild(btn);
  });

  const stage = document.getElementById('q-stage');
  stage.classList.remove('slide-next', 'slide-prev');
  void stage.offsetWidth;
  stage.classList.add(direction === 'prev' ? 'slide-prev' : 'slide-next');
}

function answerScore(score) {
  answers[currentIdx] = score;
  currentIdx++;
  if (currentIdx < QUESTIONS.length) {
    renderQuestion('next');
  } else {
    finishQuiz();
  }
}

function prevQuestion() {
  if (currentIdx > 0) {
    currentIdx--;
    renderQuestion('prev');
  }
}

function finishQuiz(skipSheet = false) {
  axisResults = AXES_META.map(meta => {
    const indices = [];
    QUESTIONS.forEach((q, idx) => {
      if (q.axis === meta.key) indices.push(idx);
    });

    const sum = indices.reduce((acc, idx) => acc + (answers[idx] || 0), 0);
    const firstScore = answers[indices[0]] || 1;
    const isTie = sum === 0;
    const isLeft = isTie ? firstScore > 0 : sum > 0;
    const winner = isLeft ? meta.left : meta.right;
    const clarity = isTie ? 51 : Math.round(50 + (Math.abs(sum) / 10) * 50);

    return {
      key: meta.key,
      label: meta.label,
      left: meta.left,
      right: meta.right,
      sum,
      isTie,
      isLeft,
      winner,
      clarity,
      leftPct: isLeft ? clarity : 100 - clarity,
      rightPct: isLeft ? 100 - clarity : clarity
    };
  });

  const base = axisResults.slice(0, 4).map(r => r.winner).join('');
  const ext = axisResults.slice(4, 6).map(r => r.winner).join('');
  myCode = `${base}-${ext}`;
  overallClarity = Math.round(axisResults.reduce((acc, r) => acc + r.clarity, 0) / axisResults.length);

  const scoresPayload = {};
  axisResults.forEach(r => {
    scoresPayload[r.key] = r.sum;
  });

  const payload = {
    name: participantName,
    mode: currentMode,
    code: myCode,
    scores: scoresPayload,
    clarity: overallClarity
  };

  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('quiz-screen').classList.add('hidden');
  document.getElementById('result-screen').classList.remove('hidden');
  renderResult();
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (skipSheet) {
    document.getElementById('sync-status').textContent = '👀 데모 미리보기';
    return;
  }

  // Background POST to Google Sheets
  submitResultToSheet(payload);
}

async function submitResultToSheet(payload) {
  const statusEl = document.getElementById('sync-status');
  statusEl.classList.remove('error');
  statusEl.textContent = '📡 모임 보드 전송 중...';

  try {
    const res = await fetch(SHEET_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    statusEl.textContent = '✅ 모임 보드 등록 완료';
  } catch (err) {
    console.warn('Sheet POST failed:', err);
    statusEl.classList.add('error');
    statusEl.textContent = '⚠️ 보드 전송 지연 (결과는 정상)';
  }
}

function switchResultMode(mode) {
  currentMode = mode;
  renderResult();
  if (!document.getElementById('match-output').classList.contains('hidden')) {
    calcMatch();
  }
}

function getClarityBadge(clarity) {
  if (clarity >= 85) return { text: '🔥 극강 찐', cls: 'strong' };
  if (clarity >= 65) return { text: '✅ 뚜렷함', cls: 'clear' };
  return { text: '⚖️ 경계선(하이브리드)', cls: 'borderline' };
}

function renderClarityChart() {
  const list = document.getElementById('clarity-list');
  list.innerHTML = '';

  axisResults.forEach(r => {
    const badge = getClarityBadge(r.clarity);
    const item = document.createElement('div');
    item.className = 'clarity-item';

    const fillWidth = r.clarity - 50;
    const fillLeft = r.isLeft ? (100 - r.clarity) : 50;
    const dotLeft = r.isLeft ? (100 - r.clarity) : r.clarity;

    item.innerHTML = `
      <div class="clarity-head">
        <span class="clarity-axis-name">${r.label}${r.isTie ? ' (대표문항 판정)' : ''}</span>
        <span class="clarity-status ${badge.cls}">${badge.text}</span>
      </div>
      <div class="clarity-bar-row">
        <span class="clarity-side ${r.isLeft ? 'win-a' : ''}">${r.left} ${r.leftPct}%</span>
        <div class="clarity-track">
          <div class="clarity-center-tick"></div>
          <div class="clarity-fill ${r.isLeft ? 'fill-a' : 'fill-b'}" style="left:${fillLeft}%; width:${fillWidth}%;"></div>
          <div class="clarity-dot ${r.isLeft ? '' : 'dot-b'}" style="left:${dotLeft}%;"></div>
        </div>
        <span class="clarity-side right ${!r.isLeft ? 'win-b' : ''}">${r.rightPct}% ${r.right}</span>
      </div>
    `;
    list.appendChild(item);
  });
}

function renderDeepBoxHtml(base, ext) {
  const detail = BASE_DETAIL[base];
  return `
    <div class="deep-row"><b>🔎 성향 해설</b>${escapeHtml(detail.summary)}</div>
    <div class="deep-row"><b>✨ 핵심 무기</b>${escapeHtml(detail.strength)}</div>
    <div class="deep-row"><b>⚠️ 주의할 함정</b>${escapeHtml(detail.trap)}</div>
    <div class="deep-row"><b>🧩 멘탈·소통</b>${escapeHtml(EXT_DESC[ext].trait)}</div>
  `;
}

function renderResult() {
  const [base, ext] = myCode.split('-');
  const tier = TIERS.find(t => t.types.includes(myCode)) || TIERS[0];

  document.getElementById('res-user-name').textContent = participantName || '참여자';
  document.getElementById('res-tier-badge').textContent = `${tier.name} (${tier.pct})`;
  document.getElementById('res-mode-label').textContent = currentMode === 'friend' ? '🍻 친구/동창 모드' : '💼 직장 동료 모드';
  document.getElementById('res-code').textContent = myCode;
  document.getElementById('res-title').textContent = EXT_DESC[ext].title;
  document.getElementById('res-clarity-summary').textContent = `종합 성향 명확도 ${overallClarity}% · 6개 축 정밀 분석`;
  document.getElementById('res-roast').textContent = BASE_DESC[base][currentMode];
  document.getElementById('res-ext-desc').textContent = EXT_DESC[ext][currentMode];
  document.getElementById('res-deep-box').innerHTML = renderDeepBoxHtml(base, ext);

  document.getElementById('res-btn-friend').classList.toggle('active', currentMode === 'friend');
  document.getElementById('res-btn-work').classList.toggle('active', currentMode === 'work');

  const tags = [
    base[0] === 'E' ? '#외향에너지' : '#내향충전',
    base[1] === 'S' ? '#현실감각' : '#상상직관',
    base[2] === 'T' ? '#이성팩트' : '#감성공감',
    base[3] === 'J' ? '#계획통제' : '#즉흥유연',
    ext[0] === 'A' ? '#강철멘탈' : '#과몰입신중',
    ext[1] === 'H' ? '#평화조화' : '#직설효율'
  ];
  document.getElementById('res-tags').innerHTML = tags.map(t => `<span class="tag">${t}</span>`).join('');

  renderClarityChart();

  const pWrap = document.getElementById('pyramid-wrap');
  pWrap.innerHTML = '';
  TIERS.forEach(t => {
    const isMe = t.types.includes(myCode);
    const row = document.createElement('div');
    row.className = 'p-row' + (isMe ? ' my-tier' : '');
    row.style.background = t.color;
    row.style.width = t.width;
    row.innerHTML = `<span class="p-row-name">${t.name}</span>${isMe ? `<span class="p-me-badge">👈 나 (${myCode})</span>` : `<span class="p-row-pct">${t.pct}</span>`}`;
    pWrap.appendChild(row);
  });
}

// Save Result Card as PNG via html2canvas
async function saveResultCard() {
  const btn = document.getElementById('save-card-btn');
  const card = document.getElementById('capture-card');
  if (typeof html2canvas !== 'function') {
    alert('이미지 저장 라이브러리를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
    return;
  }

  const originalText = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ 카드 이미지 생성 중...';

  try {
    const canvas = await html2canvas(card, {
      backgroundColor: '#090d16',
      scale: 2,
      useCORS: true
    });
    const link = document.createElement('a');
    link.download = `MBTI64_${myCode}_${currentMode}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();

    btn.textContent = '✅ 저장 완료!';
    setTimeout(() => {
      btn.textContent = originalText;
      btn.disabled = false;
    }, 1800);
  } catch (err) {
    console.error(err);
    btn.textContent = originalText;
    btn.disabled = false;
    alert('이미지 저장 중 오류가 발생했습니다.');
  }
}

// Shared 6-Axis Weighted Compatibility Core (Preserved)
function computeMatchPair(codeA, codeB, mode) {
  const me = codeA.replace('-', '');
  const pt = codeB.replace('-', '');

  const W = mode === 'friend'
    ? { EI: 1.3, SN: 1.0, TF: 1.3, JP: 0.9, AO: 1.0, HC: 1.2 }
    : { EI: 0.9, SN: 1.2, TF: 1.0, JP: 1.4, AO: 1.0, HC: 1.3 };

  let pos = 0, neg = 0, maxPos = 0, maxNeg = 0;
  const details = [];

  const add = (axis, p, n, msg) => {
    const w = W[axis];
    pos += p * w; neg += n * w;
    maxPos += 20 * w; maxNeg += 25 * w;
    details.push(msg);
  };

  if (me[0] === pt[0]) add('EI', 15, 5, `[E/I 일치] 노는 텐션과 충전 타이밍이 비슷함`);
  else add('EI', 10, 15, `[E/I 다름] 한 명은 더 놀자고 하고 한 명은 집에 가고 싶음`);

  if (me[1] === pt[1]) add('SN', 20, 5, `[S/N 일치] 대화 주파수가 잘 맞고 이해가 빠름`);
  else add('SN', 10, 20, `[S/N 다름] 현실 얘기 vs 뜬구름 얘기로 가끔 평행선`);

  if (me[2] === pt[2]) add('TF', 15, 5, `[T/F 일치] 위로 방식과 판단 기준이 비슷해 오해 적음`);
  else add('TF', 10, 25, `[T/F 충돌] 해결책 팩트폭격 vs 감정 공감 요구로 최대 갈등 구간`);

  if (me[3] === pt[3]) add('JP', 15, 5, `[J/P 일치] 약속 시간·일정 관리 스타일이 맞아 편안함`);
  else add('JP', 15, 20, `[J/P 충돌] 계획표 강박 vs 즉흥 본능의 환장 콜라보`);

  if (me[4] === 'A' && pt[4] === 'A') add('AO', 15, 10, `[A-A] 서로 쿨해서 뒤끝은 없는데 고집 싸움하면 안 짐`);
  else if (me[4] === 'O' && pt[4] === 'O') add('AO', 15, 20, `[O-O] 서로 속마음은 잘 아는데 같이 있으면 불안/과몰입 증폭`);
  else add('AO', 20, 20, `[A-O] A가 O를 진정시켜 주지만, O는 A를 너무 무심하다고 서운해함`);

  if (me[5] === 'H' && pt[5] === 'H') add('HC', 20, 5, `[H-H] 평화 그 자체. 단, 둘이 메뉴 고르는 데 30분 걸림`);
  else if (me[5] === 'C' && pt[5] === 'C') add('HC', 15, 25, `[C-C] 효율 최강. 근데 의견 갈리면 뼈도 못 추리게 싸움`);
  else add('HC', 15, 20, `[H-C] H가 C의 직설 화법에 은근히 내상 입는 구도`);

  const posPct = Math.min(99, Math.max(15, Math.round((pos / maxPos) * 100)));
  const negPct = Math.min(99, Math.max(10, Math.round((neg / maxNeg) * 100)));

  return { posPct, negPct, details };
}

function calcMatch() {
  const partnerCode = `${document.getElementById('partner-mbti').value}-${document.getElementById('partner-ext').value}`;
  const { posPct, negPct, details } = computeMatchPair(myCode, partnerCode, currentMode);

  const output = document.getElementById('match-output');
  const posBar = document.getElementById('pos-bar');
  const negBar = document.getElementById('neg-bar');
  const posVal = document.getElementById('pos-val');
  const negVal = document.getElementById('neg-val');

  let verdict = '';
  if (currentMode === 'friend') {
    if (posPct >= 75 && negPct <= 45) verdict = `🏆 [${myCode} × ${partnerCode}] 찐친 확정! 밤새 술 마셔도 싸울 일 없는 천생연분 모임 메이트.`;
    else if (posPct >= 65 && negPct >= 60) verdict = `💥 [${myCode} × ${partnerCode}] 애증의 톰과 제리! 만나면 티격태격하는데 묘하게 계속 붙어 다님.`;
    else if (negPct >= 65) verdict = `🚨 [${myCode} × ${partnerCode}] 1박 2일 여행 가면 2일 차 아침에 절교각. 딱 2시간짜리 카페 모임 권장.`;
    else verdict = `🙂 [${myCode} × ${partnerCode}] 무난하게 어울리는 사이. 서로 선만 안 넘으면 오래 감.`;
  } else {
    if (posPct >= 75 && negPct <= 45) verdict = `🏆 [${myCode} × ${partnerCode}] 환상의 업무 파트너! 같은 프로젝트 배정되면 야근이 줄어듦.`;
    else if (posPct >= 65 && negPct >= 60) verdict = `⚡ [${myCode} × ${partnerCode}] 아이디어 회의 땐 최고인데 마감 3일 전부터 서로 뒷목 잡는 조합.`;
    else if (negPct >= 65) verdict = `🚨 [${myCode} × ${partnerCode}] 보고 방식부터 일정까지 극상극. 메신저 오해 주의, 회의록 필수.`;
    else verdict = `💼 [${myCode} × ${partnerCode}] 깔끔한 비즈니스 관계. 역할 분담만 명확하면 트러블 없음.`;
  }

  document.getElementById('match-comment').textContent = verdict;
  document.getElementById('match-details').innerHTML = details.map(d => `<li>${d}</li>`).join('');

  output.classList.remove('hidden');
  posBar.style.transition = 'none';
  negBar.style.transition = 'none';
  posBar.style.width = '0%';
  negBar.style.width = '0%';
  posVal.textContent = `${posPct}%`;
  negVal.textContent = `${negPct}%`;

  void posBar.offsetWidth;

  requestAnimationFrame(() => {
    posBar.style.transition = '';
    negBar.style.transition = '';
    posBar.style.width = `${posPct}%`;
    negBar.style.width = `${negPct}%`;
  });
}

/* =========================================
   HOST DASHBOARD (?mode=host)
   ========================================= */
const DEMO_PARTICIPANTS = [
  { name: '김민수', mode: 'friend', code: 'ENTP-AC', scores: { EI: 6, SN: -6, TF: 8, JP: -4, AO: 4, HC: -6 }, clarity: 80 },
  { name: '박지은', mode: 'friend', code: 'ISFJ-OH', scores: { EI: -4, SN: 6, TF: -8, JP: 8, AO: -6, HC: 8 }, clarity: 83 },
  { name: '이도현', mode: 'work', code: 'INTJ-OC', scores: { EI: -8, SN: -8, TF: 10, JP: 6, AO: -4, HC: -8 }, clarity: 87 },
  { name: '최수진', mode: 'friend', code: 'ENFP-AH', scores: { EI: 8, SN: -4, TF: -6, JP: -8, AO: 6, HC: 6 }, clarity: 82 },
  { name: '정우성', mode: 'work', code: 'ESTJ-AC', scores: { EI: 4, SN: 8, TF: 6, JP: 10, AO: 8, HC: -4 }, clarity: 83 },
  { name: '한소희', mode: 'friend', code: 'INFJ-AC', scores: { EI: -6, SN: -8, TF: -4, JP: 6, AO: 4, HC: -4 }, clarity: 77 }
];

function normalizeParticipants(raw) {
  const arr = Array.isArray(raw) ? raw : (raw?.data || raw?.rows || raw?.records || []);
  if (!Array.isArray(arr)) return [];

  const valid = arr
    .map(item => {
      let parsedScores = item.scores;
      if (typeof parsedScores === 'string') {
        try { parsedScores = JSON.parse(parsedScores); } catch { parsedScores = {}; }
      }
      return {
        name: String(item.name || '익명').trim(),
        mode: item.mode === 'work' ? 'work' : 'friend',
        code: String(item.code || '').trim().toUpperCase(),
        scores: parsedScores || {},
        clarity: Number(item.clarity) || 0
      };
    })
    .filter(p => /^[EI][SN][TF][JP]-[AO][HC]$/.test(p.code));

  // shortcut: deduplicates by exact name; homonyms need a room or participant ID
  const byName = new Map();
  valid.forEach(p => byName.set(p.name, p));
  return [...byName.values()];
}

function setHostMode(mode) {
  hostMode = mode;
  document.getElementById('host-btn-friend').classList.toggle('active', mode === 'friend');
  document.getElementById('host-btn-work').classList.toggle('active', mode === 'work');
  document.getElementById('host-matrix-mode-label').textContent =
    mode === 'friend' ? '친구 모드 가중치 기준' : '직장 모드 가중치 기준';
  renderHostMatrix();
}

async function fetchHostData(useDemo) {
  const pollEl = document.getElementById('host-poll-status');
  if (useDemo) {
    hostParticipants = DEMO_PARTICIPANTS;
    pollEl.textContent = '● 데모 데이터 미리보기';
    renderHostDashboard();
    return;
  }

  try {
    const res = await fetch(SHEET_API_URL, { method: 'GET', cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    hostParticipants = normalizeParticipants(json);
    const now = new Date();
    const hhmmss = now.toTimeString().slice(0, 8);
    pollEl.textContent = `● 실시간 동기화 (${hhmmss})`;
    renderHostDashboard();
  } catch (err) {
    console.warn('Host poll error:', err);
    pollEl.textContent = '⚠️ 갱신 재시도 중 (5초 간격)';
  } finally {
    // Schedule next poll only after the current request settles to avoid overlap
    setTimeout(() => fetchHostData(false), 5000);
  }
}

const HIDDEN_STORAGE_KEY = 'mbti64_hidden_names';
let hiddenNames = loadHiddenNames();

function loadHiddenNames() {
  try {
    const raw = localStorage.getItem(HIDDEN_STORAGE_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
}

function saveHiddenNames() {
  try {
    localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify([...hiddenNames]));
  } catch {}
}

function getVisibleParticipants() {
  return hostParticipants.filter(p => !hiddenNames.has(p.name));
}

function removeHostParticipant(name) {
  hiddenNames.add(name);
  saveHiddenNames();
  closeHostModal();
  renderHostDashboard();
}

function restoreHiddenParticipants() {
  hiddenNames.clear();
  saveHiddenNames();
  renderHostDashboard();
}

function renderHostDashboard() {
  const visible = getVisibleParticipants();
  document.getElementById('host-count-badge').textContent = `현재 참여 인원 ${visible.length}명`;
  const hiddenInCurrent = hostParticipants.filter(p => hiddenNames.has(p.name)).length;
  const restoreBtn = document.getElementById('host-restore-btn');
  restoreBtn.classList.toggle('hidden', hiddenInCurrent === 0);
  document.getElementById('host-hidden-count').textContent = hiddenInCurrent;

  renderHostPyramid();
  renderHostAxisDist();
  renderHostMatrix();
}

function makeParticipantChip(m) {
  const chip = document.createElement('span');
  chip.className = 'host-chip';
  chip.innerHTML = `${escapeHtml(m.name)}<b>${m.code}</b>`;
  chip.onclick = () => openParticipantModal(m.name);

  const rm = document.createElement('button');
  rm.className = 'host-chip-remove';
  rm.type = 'button';
  rm.title = '목록에서 제외';
  rm.textContent = '×';
  rm.onclick = e => {
    e.stopPropagation();
    removeHostParticipant(m.name);
  };
  chip.appendChild(rm);
  return chip;
}

function renderHostPyramid() {
  const wrap = document.getElementById('host-pyramid');
  const visible = getVisibleParticipants();
  wrap.innerHTML = '';

  // Render 8층 -> 1층 (top rare to bottom common)
  [...TIERS].reverse().forEach(tier => {
    const members = visible.filter(p => tier.types.includes(p.code));
    const row = document.createElement('div');
    row.className = 'host-tier-row';

    row.innerHTML = `
      <div class="host-tier-top">
        <span class="host-tier-pill" style="background:${tier.color}">${tier.name}</span>
        <span class="host-tier-pct">${tier.pct} · ${members.length}명</span>
      </div>
    `;
    const chipsWrap = document.createElement('div');
    chipsWrap.className = 'host-tier-chips';
    if (members.length > 0) {
      members.forEach(m => chipsWrap.appendChild(makeParticipantChip(m)));
    } else {
      chipsWrap.innerHTML = `<span class="host-empty-note">해당 인원 없음</span>`;
    }
    row.appendChild(chipsWrap);
    wrap.appendChild(row);
  });
}

function renderHostAxisDist() {
  const wrap = document.getElementById('host-axis-dist');
  const visible = getVisibleParticipants();
  wrap.innerHTML = '';

  if (visible.length === 0) {
    wrap.innerHTML = `<div class="host-placeholder">아직 참여한 인원이 없습니다. QR/링크로 테스트를 시작해 주세요!</div>`;
    return;
  }

  AXES_META.forEach((axis, idx) => {
    const charIndex = idx < 4 ? idx : idx + 1; // skip '-' at index 4
    let leftCount = 0;
    let rightCount = 0;
    visible.forEach(p => {
      if (p.code[charIndex] === axis.left) leftCount++;
      else rightCount++;
    });

    const total = leftCount + rightCount;
    const leftPct = Math.round((leftCount / total) * 100);
    const rightPct = 100 - leftPct;

    const card = document.createElement('div');
    card.className = 'dist-card';
    card.innerHTML = `
      <div class="dist-top">
        <span class="dist-title">${axis.label} (${axis.left}/${axis.right})</span>
        <span class="dist-counts">${leftCount}명 vs ${rightCount}명</span>
      </div>
      <div class="dist-bar-wrap">
        <span class="dist-side left">${axis.left} ${leftPct}%</span>
        <div class="dist-track">
          <div class="dist-fill-left" style="width:${leftPct}%"></div>
        </div>
        <span class="dist-side right">${rightPct}% ${axis.right}</span>
      </div>
    `;
    wrap.appendChild(card);
  });
}

function renderHostMatrix() {
  const wrap = document.getElementById('host-matrix-wrap');
  const visible = getVisibleParticipants();
  wrap.innerHTML = '';

  if (visible.length < 2) {
    wrap.innerHTML = `<div class="host-placeholder">2명 이상 참여하면 전원 1:1 상성 TOP 3가 자동 계산됩니다.</div>`;
    return;
  }

  const pairs = [];
  for (let i = 0; i < visible.length; i++) {
    for (let j = i + 1; j < visible.length; j++) {
      const a = visible[i];
      const b = visible[j];
      const { posPct, negPct } = computeMatchPair(a.code, b.code, hostMode);
      pairs.push({ a, b, posPct, negPct, net: posPct - negPct });
    }
  }

  const bestTop3 = [...pairs]
    .sort((x, y) => (y.net - x.net) || (y.posPct - x.posPct))
    .slice(0, 3);

  const worstTop3 = [...pairs]
    .sort((x, y) => (y.negPct - x.negPct) || (x.posPct - y.posPct))
    .slice(0, 3);

  const renderPairCards = (list, labelPrefix) => list.map((p, idx) => `
    <div class="pair-card">
      <div class="pair-top">
        <span class="pair-rank">${labelPrefix} ${idx + 1}위</span>
        <div class="pair-scores">
          <span class="pair-pos">💚 ${p.posPct}%</span>
          <span class="pair-neg">🔥 ${p.negPct}%</span>
        </div>
      </div>
      <div class="pair-names">${escapeHtml(p.a.name)} × ${escapeHtml(p.b.name)}</div>
      <div class="pair-codes">${p.a.code} × ${p.b.code}</div>
    </div>
  `).join('');

  wrap.innerHTML = `
    <div>
      <div class="matrix-section-title best">🏆 환상의 짝꿍 TOP 3</div>
      <div class="pair-list">${renderPairCards(bestTop3, 'BEST')}</div>
    </div>
    <div>
      <div class="matrix-section-title worst">🚨 절대 상극 TOP 3</div>
      <div class="pair-list">${renderPairCards(worstTop3, 'ALERT')}</div>
    </div>
  `;
}

function closeHostModal() {
  document.getElementById('host-modal').classList.add('hidden');
}

function openParticipantModal(name) {
  const p = getVisibleParticipants().find(item => item.name === name);
  if (!p) return;

  const [base, ext] = p.code.split('-');
  const tier = TIERS.find(t => t.types.includes(p.code)) || TIERS[0];
  const detail = BASE_DETAIL[base];
  const modeLabel = p.mode === 'work' ? '💼 직장 모드' : '🍻 친구 모드';

  const axesHtml = AXES_META.map((axis, idx) => {
    const charIndex = idx < 4 ? idx : idx + 1;
    const winner = p.code[charIndex];
    const isLeft = winner === axis.left;
    const rawSum = Number(p.scores?.[axis.key]);
    const clarity = Number.isFinite(rawSum) && rawSum !== 0
      ? Math.round(50 + (Math.abs(rawSum) / 10) * 50)
      : (p.clarity || 65);
    const leftPct = isLeft ? clarity : 100 - clarity;
    const rightPct = 100 - leftPct;
    return `
      <div class="dist-card">
        <div class="dist-top">
          <span class="dist-title">${axis.label}</span>
          <span class="dist-counts">우세: ${winner} (${clarity}%)</span>
        </div>
        <div class="dist-bar-wrap">
          <span class="dist-side left">${axis.left} ${leftPct}%</span>
          <div class="dist-track"><div class="dist-fill-left" style="width:${leftPct}%"></div></div>
          <span class="dist-side right">${rightPct}% ${axis.right}</span>
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('host-modal-title').textContent = `👤 ${p.name}님의 상세 결과`;
  const body = document.getElementById('host-modal-body');
  body.innerHTML = `
    <div class="capture-card">
      <div class="result-top-row">
        <span class="tier-badge">${tier.name} (${tier.pct})</span>
        <span class="mode-pill">${modeLabel}</span>
      </div>
      <div class="result-code">${p.code}</div>
      <div class="result-title">${EXT_DESC[ext].title}</div>
      <div class="clarity-summary">종합 성향 명확도 ${p.clarity || '-'}%</div>
      <div class="roast-box">${escapeHtml(BASE_DESC[base][p.mode])}</div>
      <p class="ext-desc">${escapeHtml(EXT_DESC[ext][p.mode])}</p>
      <div class="res-deep-box">${renderDeepBoxHtml(base, ext)}</div>
    </div>
    <div class="axis-detail-grid">${axesHtml}</div>
    <button class="secondary-btn" id="modal-remove-btn">🗑️ 이 참여자를 호스트 보드에서 제외</button>
  `;
  document.getElementById('modal-remove-btn').onclick = () => removeHostParticipant(p.name);
  document.getElementById('host-modal').classList.remove('hidden');
}

function buildRadarSvg(visible) {
  const cx = 140, cy = 135, r = 90;
  const pts = AXES_META.map((axis, idx) => {
    const charIndex = idx < 4 ? idx : idx + 1;
    const leftCount = visible.filter(p => p.code[charIndex] === axis.left).length;
    const pct = visible.length ? leftCount / visible.length : 0.5;
    const angle = (-Math.PI / 2) + (idx * 2 * Math.PI / 6);
    return {
      x: cx + Math.cos(angle) * r * (0.2 + 0.8 * pct),
      y: cy + Math.sin(angle) * r * (0.2 + 0.8 * pct),
      lx: cx + Math.cos(angle) * (r + 24),
      ly: cy + Math.sin(angle) * (r + 24),
      label: `${axis.left} ${Math.round(pct * 100)}%`
    };
  });

  const rings = [0.25, 0.5, 0.75, 1].map(scale => {
    const ringPts = AXES_META.map((_, idx) => {
      const a = (-Math.PI / 2) + (idx * 2 * Math.PI / 6);
      return `${cx + Math.cos(a) * r * scale},${cy + Math.sin(a) * r * scale}`;
    }).join(' ');
    return `<polygon points="${ringPts}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="1" />`;
  }).join('');

  const poly = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const labels = pts.map(p =>
    `<text x="${p.lx.toFixed(1)}" y="${p.ly.toFixed(1)}" fill="#e2e8f0" font-size="11" font-weight="700" text-anchor="middle" dominant-baseline="middle">${p.label}</text>`
  ).join('');

  return `<svg width="280" height="270" viewBox="0 0 280 270">${rings}<polygon points="${poly}" fill="rgba(244,63,94,0.28)" stroke="#fb7185" stroke-width="2.5" />${labels}</svg>`;
}

function openHostDetail(kind) {
  const visible = getVisibleParticipants();
  const titleEl = document.getElementById('host-modal-title');
  const body = document.getElementById('host-modal-body');
  body.innerHTML = '';

  if (visible.length === 0) {
    titleEl.textContent = '상세 보기';
    body.innerHTML = `<div class="host-placeholder">표시할 참여자가 없습니다.</div>`;
    document.getElementById('host-modal').classList.remove('hidden');
    return;
  }

  if (kind === 'pyramid') {
    titleEl.textContent = '🔺 단체 8단 희귀도 피라미드 (상세)';
    const vp = document.createElement('div');
    vp.className = 'visual-pyramid';
    [...TIERS].reverse().forEach(tier => {
      const members = visible.filter(p => tier.types.includes(p.code));
      const share = Math.round((members.length / visible.length) * 100);
      const row = document.createElement('div');
      row.className = 'vp-row';
      row.style.width = tier.width;
      row.innerHTML = `
        <div class="vp-head">
          <span class="host-tier-pill" style="background:${tier.color}">${tier.name}</span>
          <span>${members.length}명 (${share}%) · ${tier.pct}</span>
        </div>
      `;
      const chipsWrap = document.createElement('div');
      chipsWrap.className = 'host-tier-chips';
      if (members.length) members.forEach(m => chipsWrap.appendChild(makeParticipantChip(m)));
      else chipsWrap.innerHTML = `<span class="host-empty-note">해당 인원 없음</span>`;
      row.appendChild(chipsWrap);
      vp.appendChild(row);
    });
    body.appendChild(vp);
  } else if (kind === 'axes') {
    titleEl.textContent = '📊 모임 전체 6축 분포 레이더 & 멤버';
    const radar = document.createElement('div');
    radar.className = 'radar-wrap';
    radar.innerHTML = buildRadarSvg(visible);
    body.appendChild(radar);

    const grid = document.createElement('div');
    grid.className = 'axis-detail-grid';
    AXES_META.forEach((axis, idx) => {
      const charIndex = idx < 4 ? idx : idx + 1;
      const leftM = visible.filter(p => p.code[charIndex] === axis.left);
      const rightM = visible.filter(p => p.code[charIndex] === axis.right);
      const leftPct = Math.round((leftM.length / visible.length) * 100);
      const card = document.createElement('div');
      card.className = 'dist-card';
      card.innerHTML = `
        <div class="dist-top">
          <span class="dist-title">${axis.label}</span>
          <span class="dist-counts">${axis.left} ${leftM.length}명 vs ${axis.right} ${rightM.length}명</span>
        </div>
        <div class="dist-bar-wrap">
          <span class="dist-side left">${axis.left} ${leftPct}%</span>
          <div class="dist-track"><div class="dist-fill-left" style="width:${leftPct}%"></div></div>
          <span class="dist-side right">${100 - leftPct}% ${axis.right}</span>
        </div>
        <div class="deep-row" style="margin-top:8px;"><b>${axis.left}:</b> ${leftM.map(m => escapeHtml(m.name)).join(', ') || '-'}</div>
        <div class="deep-row"><b>${axis.right}:</b> ${rightM.map(m => escapeHtml(m.name)).join(', ') || '-'}</div>
      `;
      grid.appendChild(card);
    });
    body.appendChild(grid);
  } else if (kind === 'matrix') {
    titleEl.textContent = `⚡ 전원 ${visible.length}×${visible.length} 상성 히트맵 (${hostMode === 'work' ? '직장' : '친구'} 모드)`;
    if (visible.length < 2) {
      body.innerHTML = `<div class="host-placeholder">2명 이상 참여 시 전체 매트릭스가 표시됩니다.</div>`;
    } else {
      const pairs = [];
      for (let i = 0; i < visible.length; i++) {
        for (let j = i + 1; j < visible.length; j++) {
          const res = computeMatchPair(visible[i].code, visible[j].code, hostMode);
          pairs.push({ key: `${i}-${j}`, posPct: res.posPct, negPct: res.negPct, net: res.posPct - res.negPct });
        }
      }
      const rankMap = new Map();
      [...pairs].sort((x, y) => (y.net - x.net) || (y.posPct - x.posPct)).slice(0, 3)
        .forEach((p, r) => rankMap.set(p.key, { cls: `rank-best-${r + 1}`, tag: `${['🥇', '🥈', '🥉'][r]} ${r + 1}위` }));
      [...pairs].sort((x, y) => (y.negPct - x.negPct) || (x.posPct - y.posPct)).slice(0, 3)
        .forEach((p, r) => {
          if (!rankMap.has(p.key)) rankMap.set(p.key, { cls: `rank-alert-${r + 1}`, tag: `🚨 ${r + 1}위` });
        });

      const legend = document.createElement('div');
      legend.className = 'heatmap-legend';
      legend.innerHTML = '<span>🟩 진한 초록: 베스트 1~3위</span><span>🟥 진한 빨강: 상극 1~3위</span><span>(셀 클릭 시 상세 이유 표시)</span>';
      body.appendChild(legend);

      const scroll = document.createElement('div');
      scroll.className = 'heatmap-scroll';
      const detailBox = document.createElement('div');
      detailBox.className = 'heatmap-detail-box';
      detailBox.textContent = '셀을 클릭하면 두 사람의 6축별 상성 이유를 자세히 볼 수 있습니다.';

      const table = document.createElement('table');
      table.className = 'heatmap-table';
      const thead = document.createElement('tr');
      thead.innerHTML = `<th>이름</th>${visible.map(p => `<th>${escapeHtml(p.name)}</th>`).join('')}`;
      table.appendChild(thead);

      visible.forEach((a, i) => {
        const tr = document.createElement('tr');
        const th = document.createElement('th');
        th.textContent = a.name;
        tr.appendChild(th);
        visible.forEach((b, j) => {
          const td = document.createElement('td');
          if (i === j) {
            td.textContent = '-';
            td.style.color = '#64748b';
          } else {
            const res = computeMatchPair(a.code, b.code, hostMode);
            const net = res.posPct - res.negPct;
            const pairKey = i < j ? `${i}-${j}` : `${j}-${i}`;
            const rankInfo = rankMap.get(pairKey);
            const bg = net >= 15 ? 'rgba(52,211,153,0.10)' : net <= 0 ? 'rgba(244,63,94,0.10)' : 'rgba(56,189,248,0.08)';
            td.className = 'heatmap-cell' + (rankInfo ? ` ${rankInfo.cls}` : '');
            td.style.background = bg;
            td.innerHTML = `<span style="color:var(--green)">${res.posPct}</span>/<span style="color:var(--accent-bright)">${res.negPct}</span>${rankInfo ? `<span class="heatmap-rank-tag">${rankInfo.tag}</span>` : ''}`;
            td.onclick = () => {
              detailBox.innerHTML = `<b>${escapeHtml(a.name)} (${a.code}) × ${escapeHtml(b.name)} (${b.code})</b> · 💚 ${res.posPct}% / 🔥 ${res.negPct}%<ul class="axis-list" style="margin-top:8px;">${res.details.map(d => `<li>${escapeHtml(d)}</li>`).join('')}</ul>`;
            };
          }
          tr.appendChild(td);
        });
        table.appendChild(tr);
      });
      scroll.appendChild(table);
      body.appendChild(scroll);
      body.appendChild(detailBox);
    }
  }

  document.getElementById('host-modal').classList.remove('hidden');
}

function buildHostAiPrompt(participants, mode) {
  const modeDesc = mode === 'work'
    ? '직장 동료 모임(협업·일정·소통·보고 스타일 중심)'
    : '친구/동창 모임(텐션·공감·술자리/여행 케미·아이스브레이킹 중심)';
  const axisSummary = participants.length
    ? AXES_META.map((axis, idx) => {
        const charIndex = idx < 4 ? idx : idx + 1;
        const leftCount = participants.filter(p => p.code[charIndex] === axis.left).length;
        const rightCount = participants.length - leftCount;
        return `${axis.label}: ${axis.left} ${leftCount}명 vs ${axis.right} ${rightCount}명`;
      }).join(' | ')
    : '데이터 없음';

  const pairs = [];
  for (let i = 0; i < participants.length; i++) {
    for (let j = i + 1; j < participants.length; j++) {
      const a = participants[i];
      const b = participants[j];
      const res = computeMatchPair(a.code, b.code, mode);
      pairs.push({ label: `${a.name}(${a.code}) × ${b.name}(${b.code})`, ...res, net: res.posPct - res.negPct });
    }
  }
  const bestSummary = [...pairs].sort((x, y) => (y.net - x.net) || (y.posPct - x.posPct)).slice(0, 3)
    .map((p, i) => `${i + 1}위 ${p.label} [케미 ${p.posPct}% / 충돌 ${p.negPct}%]`).join(', ') || '없음';
  const alertSummary = [...pairs].sort((x, y) => (y.negPct - x.negPct) || (x.posPct - y.posPct)).slice(0, 3)
    .map((p, i) => `${i + 1}위 ${p.label} [케미 ${p.posPct}% / 충돌 ${p.negPct}%]`).join(', ') || '없음';

  return [
    '당신은 모임·조직 심리 분석과 유쾌한 팩폭에 능한 전문 진행자(MC)입니다.',
    `아래는 64유형 매운맛 MBTI 테스트에 참여한 ${participants.length}명의 실제 결과입니다.`,
    '',
    `[모임 기준] ${modeDesc}`,
    `[그룹 6축 분포] ${axisSummary}`,
    `[사전 계산 베스트 TOP 3] ${bestSummary}`,
    `[사전 계산 상극 TOP 3] ${alertSummary}`,
    '',
    '위 데이터를 바탕으로 **Gemini Canvas에서 바로 실행 가능한 단일 HTML/CSS/JS 웹 페이지** 형태로 모임 종합 리포트를 만들어 주세요. (다크 테마 카드 UI, 깔끔한 한글 폰트, 반응형 그리드 적용)',
    '',
    '반드시 아래 3개 섹션을 포함해 한국어로 풍성하고 재치 있게 작성해 주세요:',
    '1. **모임 한눈에 보기 & 시각화**:',
    '   - 이 모임의 한 줄 별명 & 집단 캐릭터 총평 (6축 쏠림 때문에 생기는 웃긴 상황 묘사)',
    '   - **6축 분포 막대그래프**(HTML/CSS 바 또는 SVG)와 **베스트/상극 TOP 3 요약 카드**를 시각적으로 배치',
    '2. **참여자 전원 익명 추리 캐릭터 카드 (1인 1장 HTML 카드, 이름 & MBTI 코드 가리기 필수!)**:',
    '   - **게임 규칙:** 모임 현장에서 화면에 띄워놓고 "이 특징은 누구?" 맞히기 게임을 할 수 있도록, 각 참여자마다 **독립된 카드 1장**을 만들고 **정답을 공개하기 전까지는 실제 이름과 MBTI 코드(`ESTJ-AH` 등 알파벳)를 절대 노출하지 마세요**.',
    '   - 카드 상단에는 `🕵️ 미스터리 멤버 #1` (순서는 랜덤 섞기), **찰떡 별명**, **한 줄 요약**만 표시하고, 본문 전체에서도 실명·MBTI 약어를 쓰지 마세요.',
    '   - 각 카드 하단에는 **`[👀 정체 공개]` 버튼**을 만들어 클릭 시 해당 참여자의 **실제 이름 + 64유형 코드**가 스르륵 나타나게(다시 누르면 숨김) JS로 구현하고, 상단에 `[전체 정답 공개 / 숨기기]` 버튼도 넣어주세요.',
    '   - **각 카드(1인 1장)에 반드시 포함할 구성 요소**:',
    '     1) **찰떡 별명 & 한 줄 요약**: 이 사람의 성향을 단번에 각인시키는 별명과 핵심 한 문장 요약',
    '     2) **닮은꼴 유명 캐릭터 (실제 캐릭터명 필수, 3명 매칭 → 각 1줄씩 총 3줄)**: 삼국지, MCU(마블), 전 세계 유명 위인·역사 인물 등에서 **실제 캐릭터 이름**(예: 토니 스타크, 제갈량, 이순신 등)을 반드시 명시해 3명을 뽑고, 각 캐릭터의 특징과 왜 닮았는지를 **캐릭터당 1줄씩(총 3줄)** 작성',
    '     3) **성향 스펙 & 명확도 해석**: MBTI 알파벳 없이 에너지·사고방식·멘탈·소통 스타일과 `clarity` 수치(일관된 강성 vs 유연한 하이브리드)를 일상 언어로 설명',
    '     4) **모임 내 현실 모습 & 말버릇**: 현장에서 실제 나올 법한 행동·말투 대사 예시',
    '     5) **핵심 무기 & 사용 설명서(공략법/지뢰)**: 맡기면 본전 뽑는 역할, 편해지는 법 1가지, 긁으면 정색하는 트리거 1가지',
    '     6) **추리용 힌트 (MBTI 용어 금지!)**: 알파벳/유형명 없이 순수 행동·관계 설명만으로 "어떤 성향의 사람과 붙어 다니거나 부딪히기 쉬운지" 힌트 작성',
    '3. **추천 자리 배치도 (2단 레이아웃: 왼쪽 설명 / 오른쪽 자리 이미지)**:',
    '   - 반드시 **2단(좌우 분할) 레이아웃**으로 구성하세요 (`grid-template-columns: 1fr 1fr`, 모바일은 세로 스택).',
    '   - **왼쪽 영역(설명):** 베스트 케미 조합을 붙이고 상극 조합을 완충시키는 자리 배치 이유와 핵심 팁을 정리',
    '   - **오른쪽 영역(시각적 자리 배치 이미지):** HTML/CSS 테이블 다이어그램 또는 **SVG 좌석 배치도 그래픽**으로 실제 테이블·의자 위치, 좌석별 이름, 케미/주의 연결선을 한눈에 보이는 이미지 형태로 그려주세요.',
    '',
    '```json',
    JSON.stringify(participants, null, 2),
    '```'
  ].join('\n');
}

async function clearSheetData() {
  if (new URLSearchParams(window.location.search).get('demo') === '1') {
    alert('데모 모드에서는 새 시트를 만들지 않습니다.');
    return;
  }

  const pin = prompt('기존 데이터를 보관하고 새 시트로 시작하려면 호스트 PIN을 입력하세요:');
  if (!pin || !pin.trim()) return;
  if (!confirm('기존 시트는 그대로 두고, 새 시트 탭을 만들어 처음부터 시작할까요?')) return;

  const btn = document.getElementById('host-clear-btn');
  const original = btn.textContent;
  btn.disabled = true;
  btn.textContent = '⏳ 새 시트 생성 중...';

  try {
    const res = await fetch(SHEET_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'clear', pin: pin.trim() })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json().catch(() => ({}));
    if (data.ok === false) throw new Error(data.error || 'PIN이 일치하지 않거나 생성에 실패했습니다.');

    hostParticipants = [];
    hiddenNames.clear();
    saveHiddenNames();
    renderHostDashboard();
    alert(`✅ 새 시트(${data.sheetName || '신규 탭'})로 전환되었습니다. 기존 시트는 그대로 보관됩니다.`);
  } catch (err) {
    console.error('Sheet clear failed:', err);
    alert(`⚠️ 새 시트 전환 실패: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = original;
  }
}

async function copyHostJson() {
  const btn = document.getElementById('host-copy-btn');
  const original = btn.textContent;
  const text = buildHostAiPrompt(getVisibleParticipants(), hostMode);

  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = '✅ 데이터 복사 완료!';
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    btn.textContent = '✅ 데이터 복사 완료!';
  }

  setTimeout(() => {
    btn.textContent = original;
  }, 1800);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Bootstrap: Participant vs Host Dashboard
(function initApp() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('mode') === 'host') {
    const useDemo = params.get('demo') === '1';
    document.body.classList.add('host-mode');
    document.getElementById('participant-app').classList.add('hidden');
    document.getElementById('host-dashboard').classList.remove('hidden');

    fetchHostData(useDemo);
  } else if (params.get('demo') === '1') {
    participantName = '데모 참여자';
    answers = [2, 2, 1, 2, 1, 1, -2, -1, -2, -1, 2, 1, 2, 1, 2, -1, -2, -1, 1, -1, 2, 1, 2, 1, -1, -2, -1, -2, 1, -1];
    finishQuiz(true);
  }
})();
