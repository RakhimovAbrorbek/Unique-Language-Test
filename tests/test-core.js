(() => {
  const scriptEl = document.currentScript;
  const levelKey = (scriptEl.dataset.levelKey || 'beginner').toLowerCase();
  const levelLabel = scriptEl.dataset.levelLabel || levelKey.charAt(0).toUpperCase() + levelKey.slice(1);
  const textPath = scriptEl.dataset.txtPath;
  const PASSWORD = 'Abrorbek';
  const storageKey = 'ua_session';

  // ─────────────────────────────────────────────────────────────
  //  PLACEMENT BANDS  —  EDIT THESE to match your curriculum.
  //  LEVEL_INFO: the course name shown + the next level to suggest.
  //  MONTH_BANDS: score (as % of total) → which month of the level.
  //  (These are placeholder defaults until you give me the real bands.)
  // ─────────────────────────────────────────────────────────────
  const LEVEL_INFO = {
    beginner:        { name: 'Beginner (A1)',         next: 'Elementary (A2)' },
    elementary:      { name: 'Elementary (A2)',       next: 'Pre-Intermediate (B1)' },
    preintermediate: { name: 'Pre-Intermediate (B1)', next: 'Intermediate (B1+/B2)' },
    intermediate:    { name: 'Intermediate (B1+/B2)', next: 'IELTS Foundation' },
    ieltsfoundation: { name: 'IELTS Foundation',      next: 'IELTS Practice' },
    ieltspractice:   { name: 'IELTS Practice',        next: null },
  };

  const MONTH_BANDS = [
    { min: 0,  max: 39,  month: 'Month 1' },
    { min: 40, max: 59,  month: 'Month 2' },
    { min: 60, max: 79,  month: 'Month 3' },
    { min: 80, max: 89,  month: 'Month 4' },
    { min: 90, max: 100, month: null },   // null = finished the level
  ];

  function getPlacement(correct, total) {
    const pct  = total > 0 ? Math.round((correct / total) * 100) : 0;
    const info = LEVEL_INFO[levelKey] || { name: levelLabel, next: null };
    const band = MONTH_BANDS.find(b => pct >= b.min && pct <= b.max) || MONTH_BANDS[0];
    if (band.month === null) {
      return info.next
        ? { title: `${info.name} — Completed`, note: `Excellent work! You're ready to move up to ${info.next}.` }
        : { title: `${info.name} — Completed`, note: `Outstanding! You've mastered this level.` };
    }
    return {
      title: `${info.name} — ${band.month}`,
      note:  `Based on your score, we recommend you start at ${band.month} of ${info.name}.`,
    };
  }

  // Minimal comfort overrides — layout is handled by test-style.css
  const comfortStyle = document.createElement('style');
  comfortStyle.textContent = `
    .choice { min-height: 52px; }
    @media (max-width: 600px) { .choice { font-size: 0.9rem; } }
    .passage-title { font-size: 1.05rem; font-weight: 700; letter-spacing: -0.01em; color: var(--text); margin: 0 0 12px; }
  `;
  document.head.appendChild(comfortStyle);

  // SVG moon/sun icons for theme toggle
  const moonSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const sunSvg  = '<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>';
  const themeBtn = document.getElementById('themeToggle');
  if (themeBtn) {
    themeBtn.innerHTML = document.body.classList.contains('dark') ? sunSvg : moonSvg;
    new MutationObserver(() => {
      themeBtn.innerHTML = document.body.classList.contains('dark') ? sunSvg : moonSvg;
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  // Bottom bar = question navigator (progress + numbers + submit) on all screens
  const mobBar = document.querySelector('.mob-bar');
  if (mobBar && !mobBar._nav) {
    mobBar.innerHTML =
      '<span class="mob-progress" id="mobProgress">0 / 0</span>' +
      '<div id="qNavBottom" class="qnav-bottom"></div>';
    mobBar._nav = true;
    mobBar.addEventListener('click', e => {
      const sq = e.target.closest('[data-qjump]');
      if (sq) scrollToQuestion(sq.dataset.qjump);
    });
  }

  const shield      = document.getElementById('shield');
  const passwordForm  = document.getElementById('passwordForm');
  const passwordInput = document.getElementById('passwordInput');
  const passwordFeedback = document.getElementById('passwordFeedback');
  const nameForm    = document.getElementById('nameForm');
  const fullNameInput = document.getElementById('fullName');
  const testArea    = document.getElementById('testArea');
  const questionsEl = document.getElementById('questions');
  const passageEl   = document.getElementById('passage');
  const submitBtn   = document.getElementById('submitTest');
  const resultPanel = document.getElementById('resultPanel');
  const statusEl    = document.getElementById('statusBadge');

  let questions = [];
  let answerKey = {};
  let answers = {};
  let passageText = '';
  let passageTitle = '';
  let loaded = false;
  let submitted = false;

  const existing = JSON.parse(localStorage.getItem(storageKey) || '{}');
  if (existing.name) fullNameInput.value = existing.name;
  if (existing.tests?.[levelKey]?.answers) answers = { ...existing.tests[levelKey].answers };

  function sanitize(line) {
    return line.replace(/^[·•‣◦•‣•📝]+/, '').trim();
  }

  function parseText(raw) {
    const lines = raw.split(/\r?\n/);
    let current = null;
    let capPassage = false;
    questions = []; answerKey = {}; passageText = ''; passageTitle = '';
    let currentSection = '';

    for (const line of lines) {
      const c = sanitize(line);
      if (!c) continue;

      if (/Part \d+: Grammar/i.test(c))     { currentSection = 'Grammar'; continue; }
      if (/Part \d+: Vocabulary/i.test(c))   { currentSection = 'Vocabulary'; continue; }
      if (/Part \d+: Reading/i.test(c))      { currentSection = 'Reading'; continue; }

      if (/read the passage below and answer the questions/i.test(c)) {
        capPassage = true;
        continue;
      }

      if (capPassage && !/^(Part|Answer Key|Placement Test)/i.test(c) && !c.match(/^\d+\.\d+\./)) {
        // First passage line in ALL CAPS is treated as the passage title.
        if (!passageTitle && !passageText && c === c.toUpperCase() && /[A-Z]/.test(c)) {
          passageTitle = c;
        } else {
          passageText += (passageText ? ' ' : '') + c;
        }
        continue;
      }

      const qm = c.match(/^(\d+)\.\d+\.\s*(.+)$/);
      if (qm) {
        capPassage = false;
        current = { number: qm[1], prompt: qm[2], choices: [], section: currentSection };
        questions.push(current);
        continue;
      }

      const cm = c.match(/^([A-D])\)\s*(.+)$/i);
      if (cm && current) {
        current.choices.push({ key: cm[1].toUpperCase(), text: cm[2] });
        continue;
      }

      const am = c.match(/^(\d+)\.\s*([A-D])$/i);
      if (am) {
        answerKey[am[1]] = am[2].toUpperCase();
      }
    }
  }

  function renderIndicators() {
    const total    = Object.keys(answerKey).length;
    const answered = Object.values(answers).filter(Boolean).length;
    let html = '';
    for (let i = 1; i <= total; i++) {
      const cls = answers[i] ? 'q-ind done' : 'q-ind';
      html += `<span data-qjump="${i}" class="${cls}">${i}</span>`;
    }

    const el = document.getElementById('questionIndicators');
    if (el) el.innerHTML = html;

    const navEl = document.getElementById('qNavSticky');
    if (navEl) navEl.innerHTML = html;

    const prog = document.getElementById('progressInfo');
    if (prog) prog.textContent = `${answered} / ${total} answered`;

    const mobProg = document.getElementById('mobProgress');
    if (mobProg) mobProg.textContent = `${answered} / ${total}`;

    const qNavBottom = document.getElementById('qNavBottom');
    if (qNavBottom) qNavBottom.innerHTML = html;

    const bar = document.getElementById('progressBar');
    if (bar) bar.style.width = total > 0 ? `${Math.round((answered / total) * 100)}%` : '0%';

    // update content submit button text
    const submitContent = document.getElementById('submitContent');
    if (submitContent && !submitted) submitContent.textContent = `Submit Test (${answered}/${total})`;
  }

  function renderResultIndicators() {
    const total = Object.keys(answerKey).length;
    let html = '';
    for (let i = 1; i <= total; i++) {
      const isCorrect = answers[i] && answers[i] === answerKey[i];
      const isWrong   = answers[i] && answers[i] !== answerKey[i];
      const cls = isCorrect ? 'q-ind ok' : isWrong ? 'q-ind bad' : 'q-ind';
      html += `<span data-qjump="${i}" class="${cls}">${i}</span>`;
    }
    const el = document.getElementById('questionIndicators');
    if (el) el.innerHTML = html;
    const qNavBottom = document.getElementById('qNavBottom');
    if (qNavBottom) qNavBottom.innerHTML = html;
  }

  function scrollToQuestion(num) {
    const el = document.querySelector(`[data-qnum="${num}"]`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function scrollToNext(currentNum) {
    const nextNum = Number(currentNum) + 1;
    if (answers[nextNum]) return;
    const next = document.querySelector(`[data-qnum="${nextNum}"]`);
    if (next) setTimeout(() => next.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
  }

  function renderQuestions() {
    questionsEl.innerHTML = '';
    let lastSection = '';
    let passageInserted = false;

    // Wire up question indicator clicks (pre-existing sidebar div)
    const indEl = document.getElementById('questionIndicators');
    if (indEl && !indEl._bound) {
      indEl.addEventListener('click', (e) => {
        const sq = e.target.closest('[data-qjump]');
        if (!sq) return;
        scrollToQuestion(sq.dataset.qjump);
        // close mobile sidebar if open
        const sb = document.getElementById('sidebar');
        const ov = document.getElementById('sidebarOverlay');
        if (sb) sb.classList.remove('open');
        if (ov) ov.classList.remove('show');
      });
      indEl._bound = true;
    }

    // Sticky question nav bar in content area
    const contentEl = document.querySelector('.content');
    let navEl = document.getElementById('qNavSticky');
    if (contentEl && !navEl) {
      navEl = document.createElement('div');
      navEl.id = 'qNavSticky';
      navEl.className = 'q-nav-sticky';
      contentEl.insertBefore(navEl, contentEl.firstChild);
    }
    if (navEl && !navEl._bound) {
      navEl.addEventListener('click', (e) => {
        const sq = e.target.closest('[data-qjump]');
        if (!sq) return;
        scrollToQuestion(sq.dataset.qjump);
      });
      navEl._bound = true;
    }

    questions.forEach((q) => {
      if (q.section && q.section !== lastSection) {
        lastSection = q.section;
        const hdr = document.createElement('div');
        hdr.className = 'section-header';
        hdr.innerHTML = `<h3 class="section-title">${q.section}</h3>`;
        questionsEl.appendChild(hdr);

        if (q.section === 'Reading' && !passageInserted && passageText.trim()) {
          passageInserted = true;
          const pd = document.createElement('div');
          pd.id = 'passageBlock';
          const titleHtml = passageTitle ? `<h3 class="passage-title">${passageTitle}</h3>` : '';
          pd.innerHTML = `<p class="passage-label">Reading Passage</p>${titleHtml}<p class="passage-text">${passageText}</p>`;
          pd.style.cssText = 'background:var(--accent-soft);border:1px solid var(--accent-border);border-radius:10px;padding:18px 22px;margin-bottom:24px;';
          questionsEl.appendChild(pd);
        }
      }

      const art = document.createElement('article');
      art.className = 'question';
      art.dataset.qnum = q.number;
      art.innerHTML = `<p class="q-prompt"><span class="q-num">${q.number}.</span> ${q.prompt}</p><div class="choices"></div>`;
      const choicesDiv = art.querySelector('.choices');

      q.choices.forEach((ch) => {
        const lbl = document.createElement('label');
        lbl.className = 'choice';
        lbl.innerHTML = `<input type="radio" name="q${q.number}" value="${ch.key}"><span class="choice-key">${ch.key}</span><span class="choice-text">${ch.text}</span>`;
        const radio = lbl.querySelector('input');

        if (answers[q.number] === ch.key) {
          radio.checked = true;
          lbl.classList.add('selected');
        }

        radio.addEventListener('change', () => {
          // remove selected from siblings
          choicesDiv.querySelectorAll('.choice').forEach(c => c.classList.remove('selected'));
          lbl.classList.add('selected');

          answers = { ...answers, [q.number]: ch.key };
          persistDraft();
          updateSubmitButton();
          renderIndicators();
          scrollToNext(q.number);
        });

        choicesDiv.appendChild(lbl);
      });

      questionsEl.appendChild(art);
    });

    // Submit button at end of questions in content area
    if (!document.getElementById('submitContent')) {
      const submitWrap = document.createElement('div');
      submitWrap.className = 'submit-content-wrap';
      const submitContent = document.createElement('button');
      submitContent.id = 'submitContent';
      submitContent.className = 'btn-submit-content';
      submitContent.textContent = 'Submit Test (0/0)';
      submitContent.addEventListener('click', () => { if (!submitted) submitBtn.click(); });
      submitWrap.appendChild(submitContent);
      questionsEl.parentNode.insertBefore(submitWrap, questionsEl.nextSibling);
    }

    renderIndicators();
  }

  function persistDraft() {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
    localStorage.setItem(storageKey, JSON.stringify({
      ...stored,
      name: stored.name || fullNameInput.value || '',
      tests: { ...(stored.tests || {}), [levelKey]: { answers, level: levelKey } }
    }));
  }

  function showPassage() {
    if (passageEl) passageEl.style.display = 'none';
  }

  async function loadTest() {
    if (!textPath) return;
    try {
      const res = await fetch(textPath);
      parseText(await res.text());
      renderQuestions();
      showPassage();
      loaded = true;
      updateSubmitButton();
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Failed to load test.';
    }
  }

  function submitResults() {
    const correct = Object.entries(answerKey).filter(([num, ans]) => answers[num] === ans).length;
    const total   = Object.keys(answerKey).length;
    const pct     = Math.round((correct / total) * 100);
    localStorage.clear();
    renderResultIndicators();
    showResultScreen(correct, total, pct);
  }

  function showResultScreen(correct, total, pct) {
    const name = (fullNameInput.value || '').trim() || 'Anonymous';

    // Populate result screen fields
    const rsNum   = document.getElementById('rsNum');
    const rsTotal = document.getElementById('rsTotal');
    const rsPct   = document.getElementById('rsPct');
    const rsInfo  = document.getElementById('rsInfo');
    const rsGrid  = document.getElementById('rsGrid');

    if (rsNum)   rsNum.textContent   = correct;
    if (rsTotal) rsTotal.textContent = total;
    if (rsPct) {
      rsPct.textContent = pct + '%';
      rsPct.className   = 'rs-pct ' + (pct >= 70 ? 'good' : pct >= 50 ? 'ok' : 'poor');
    }
    if (rsInfo) rsInfo.textContent = `${name}  ·  ${levelLabel}`;

    // Recommended placement (which month the student should be in)
    const infoEl = document.getElementById('rsInfo');
    if (infoEl) {
      let placeEl = document.getElementById('rsPlacement');
      if (!placeEl) {
        placeEl = document.createElement('div');
        placeEl.id = 'rsPlacement';
        placeEl.className = 'rs-placement';
        infoEl.parentNode.insertBefore(placeEl, infoEl.nextSibling);
      }
      const pl = getPlacement(correct, total);
      placeEl.innerHTML =
        `<p class="rs-place-label">Recommended Placement</p>` +
        `<p class="rs-place-level">${pl.title}</p>`;
    }

    if (rsGrid) {
      let grid = '';
      for (let i = 1; i <= total; i++) {
        const isOk  = answers[i] && answers[i] === answerKey[i];
        const isBad = answers[i] && answers[i] !== answerKey[i];
        const cls = isOk ? 'q-ind ok' : isBad ? 'q-ind bad' : 'q-ind';
        grid += `<span class="${cls}">${i}</span>`;
      }
      rsGrid.innerHTML = grid;
    }

    // Switch views
    testArea.classList.add('hidden');
    const screen = document.getElementById('resultScreen');
    if (screen) {
      screen.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  passwordForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (passwordInput.value.trim() === PASSWORD) {
      passwordFeedback.classList.add('hidden');
      passwordForm.classList.add('hidden');
      nameForm.classList.remove('hidden');
      passwordInput.value = '';
    } else {
      passwordFeedback.classList.remove('hidden');
    }
  });

  nameForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = fullNameInput.value.trim();
    if (!name) return;
    const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
    localStorage.setItem(storageKey, JSON.stringify({
      ...stored, name,
      tests: { ...(stored.tests || {}), [levelKey]: { answers, level: levelKey } }
    }));
    shield.classList.add('hidden');
    testArea.classList.remove('hidden');
    if (statusEl) statusEl.textContent = name;
    if (!loaded) loadTest();
  });

  function updateSubmitButton() {
    if (!loaded || submitted) return;
    const total    = Object.keys(answerKey).length;
    const answered = Object.keys(answers).length;
    submitBtn.disabled = false;
    submitBtn.textContent = `Submit (${answered}/${total})`;
    const mob = document.getElementById('mobSubmit');
    if (mob) mob.disabled = false;
  }

  submitBtn.addEventListener('click', () => {
    if (!loaded || submitted) return;
    submitted = true;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Submitted';
    const mob = document.getElementById('mobSubmit');
    if (mob) { mob.disabled = true; mob.textContent = 'Submitted'; }
    submitResults();
  });

  // Mobile submit button proxy
  const mobSubmitBtn = document.getElementById('mobSubmit');
  if (mobSubmitBtn) {
    mobSubmitBtn.addEventListener('click', () => submitBtn.click());
  }

  if (existing.name) {
    shield.classList.add('hidden');
    testArea.classList.remove('hidden');
    if (statusEl) statusEl.textContent = existing.name;
    loadTest();
  }
})();
