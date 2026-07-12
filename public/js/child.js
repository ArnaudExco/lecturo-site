let CHILD = null;
let currentAttempt = null; // vue "enfant" retournée par /start
let currentIndex = 0;
let questionStartTime = null;

async function boot() {
  try {
    const me = await API.get('/api/auth/me');
    if (me.role !== 'child') { window.location.href = '/index.html'; return; }
    CHILD = me.child;
    document.getElementById('childLabel').textContent = `${CHILD.avatar} ${CHILD.name}`;
  } catch (e) { window.location.href = '/index.html'; return; }
  await renderDashboard();
}

async function childLogout() {
  await API.post('/api/auth/logout');
  window.location.href = '/index.html';
}

async function renderDashboard() {
  const app = document.getElementById('app');
  app.innerHTML = `<p class="muted center">Chargement de ton défi…</p>`;
  const challenges = await API.get('/api/child/challenges');

  if (challenges.length === 0) {
    app.innerHTML = `<div class="card center">
      <div style="font-size:2.4rem;">📚</div>
      <p>Tu n'as pas encore de défi. Demande à un parent de t'en attribuer un !</p>
    </div>`;
    return;
  }

  const c = challenges[0]; // MVP : un défi actif à la fois
  const progressPct = c.bestScore != null ? Math.round((c.bestScore / c.totalQuestions) * 100) : 0;
  const deadlineStr = c.deadline ? new Date(c.deadline).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : null;

  app.innerHTML = `
    <div class="card center">
      <div style="font-size:3rem;">📖</div>
      <h2 style="margin:6px 0 0;">${c.book.title}</h2>
      <div class="muted mb-16">${c.book.author}</div>

      <div class="progress-track mb-8"><div class="progress-fill" style="width:${progressPct}%;"></div></div>
      <div class="muted" style="font-size:.85rem;margin-bottom:20px;">
        ${c.bestScore != null ? `Ton meilleur score : ${c.bestScore}/${c.totalQuestions}` : `Tu n'as pas encore commencé`}
        — objectif : ${c.passThreshold}/${c.totalQuestions}
      </div>

      <div class="reward-card mb-24" style="text-align:left;">
        <div class="icon">🎁</div>
        <div>
          <div style="font-weight:700;">${c.reward ? c.reward.title : 'Récompense à définir'}</div>
          <div class="muted" style="font-size:.8rem;">${deadlineStr ? `À gagner avant le ${deadlineStr}` : ''}</div>
        </div>
      </div>

      <button class="btn btn-primary btn-lg btn-block" id="startBtn">Commencer le quiz</button>
      <div class="muted mt-16" style="font-size:.8rem;">${c.attemptsCount}/${c.maxAttempts} tentative(s) utilisée(s)</div>
    </div>`;

  document.getElementById('startBtn').addEventListener('click', () => startQuiz(c));
}

async function startQuiz(challenge) {
  const app = document.getElementById('app');
  app.innerHTML = `<p class="muted center">Préparation de ton quiz…</p>`;
  try {
    currentAttempt = await API.post(`/api/child/challenges/${challenge.id}/start`);
  } catch (e) {
    app.innerHTML = `<div class="card"><div class="error-box">${e.message}</div>
      <button class="btn btn-outline btn-block" onclick="renderDashboard()">Retour</button></div>`;
    return;
  }
  currentIndex = currentAttempt.questions.findIndex((q) => !q.answered);
  if (currentIndex === -1) currentIndex = 0;
  renderPreQuiz(challenge);
}

function renderPreQuiz(challenge) {
  const app = document.getElementById('app');
  app.innerHTML = `
    <div class="card center">
      <div style="font-size:2.4rem;">🎯</div>
      <h2>C'est parti !</h2>
      <p>Tu vas répondre à <strong>${currentAttempt.totalQuestions} questions</strong> sur <strong>${challenge.book.title}</strong>.</p>
      <p>Pour réussir, tu dois obtenir au moins <strong>${currentAttempt.passThreshold} bonnes réponses sur ${currentAttempt.totalQuestions}</strong>.</p>
      <p class="muted" style="font-size:.9rem;">Lis attentivement chaque question. Tu ne pourras pas voir les bonnes réponses pendant le quiz — c'est normal, ça fait partie du jeu !</p>
      <button class="btn btn-primary btn-lg btn-block mt-16" onclick="renderQuizQuestion()">${currentAttempt.questions.some(q=>q.answered) ? 'Reprendre' : 'Commencer'}</button>
    </div>`;
}

function renderQuizQuestion() {
  const app = document.getElementById('app');
  const q = currentAttempt.questions[currentIndex];
  questionStartTime = Date.now();
  const pct = Math.round((currentIndex / currentAttempt.questions.length) * 100);

  app.innerHTML = `
    <div class="mb-16">
      <div class="flex-between muted mb-8" style="font-size:.82rem;">
        <span>Question ${currentIndex + 1} / ${currentAttempt.questions.length}</span>
        <span id="saveIndicator"></span>
      </div>
      <div class="progress-track"><div class="progress-fill" style="width:${pct}%;"></div></div>
    </div>
    <div class="card">
      <h3 style="margin-top:0;">${q.statement}</h3>
      <div id="choicesBox">
        ${q.choices.map((choice, i) => `
          <button class="quiz-choice ${q.choiceIndex === i ? 'selected' : ''}" data-idx="${i}" onclick="selectChoice(${i})">${choice}</button>
        `).join('')}
      </div>
      <div class="flex-between mt-24">
        <button class="btn btn-outline" ${currentIndex === 0 ? 'disabled' : ''} onclick="prevQuestion()">← Précédent</button>
        <button class="btn btn-primary" id="nextBtn" ${q.choiceIndex == null ? 'disabled' : ''} onclick="nextQuestion()">
          ${currentIndex === currentAttempt.questions.length - 1 ? 'Terminer le quiz' : 'Suivant →'}
        </button>
      </div>
    </div>`;
}

async function selectChoice(idx) {
  const q = currentAttempt.questions[currentIndex];
  q.choiceIndex = idx;
  document.querySelectorAll('.quiz-choice').forEach((btn, i) => btn.classList.toggle('selected', i === idx));
  document.getElementById('nextBtn').disabled = false;
  await saveAnswer(currentIndex, idx);
}

async function saveAnswer(questionIndex, choiceIndex, attempt = 1) {
  const indicator = document.getElementById('saveIndicator');
  if (indicator) indicator.textContent = 'Enregistrement…';
  const timeSpent = Math.round((Date.now() - questionStartTime) / 1000);
  try {
    await API.post(`/api/child/attempts/${currentAttempt.id}/answer`, {
      questionIndex, choiceIndex, timeSpentSeconds: timeSpent,
    });
    if (indicator) indicator.textContent = '✓ Enregistré';
  } catch (e) {
    if (attempt < 3) {
      // Nouvelle tentative automatique (réseau instable / serveur qui se réveille)
      await new Promise((r) => setTimeout(r, 1000));
      return saveAnswer(questionIndex, choiceIndex, attempt + 1);
    }
    if (indicator) indicator.textContent = "⚠ Non sauvegardé, réessaie";
  }
}

function prevQuestion() {
  if (currentIndex > 0) { currentIndex--; renderQuizQuestion(); }
}

async function nextQuestion() {
  if (currentIndex < currentAttempt.questions.length - 1) {
    currentIndex++;
    renderQuizQuestion();
  } else {
    await finishQuiz();
  }
}

async function finishQuiz() {
  const app = document.getElementById('app');
  app.innerHTML = `<p class="muted center">Correction en cours…</p>`;
  const result = await API.post(`/api/child/attempts/${currentAttempt.id}/finish`);
  renderResult(result);
}

function renderResult(result) {
  const app = document.getElementById('app');
  if (result.passed) {
    app.innerHTML = `
      <div class="card center">
        <div style="font-size:3.4rem;">🎉</div>
        <h2>Bravo !</h2>
        <p>Tu as obtenu <strong>${result.score}/${result.totalQuestions}</strong> bonnes réponses.</p>
        <div class="success-box">Défi réussi — ta récompense est débloquée !</div>
        <button class="btn btn-primary btn-block mt-16" onclick="renderDashboard()">Retour à mon tableau de bord</button>
      </div>`;
  } else {
    app.innerHTML = `
      <div class="card center">
        <div style="font-size:3.4rem;">💪</div>
        <h2>Presque !</h2>
        <p>Tu as obtenu <strong>${result.score}/${result.totalQuestions}</strong> bonnes réponses (il en fallait ${currentAttempt.passThreshold}).</p>
        <p class="muted" style="font-size:.9rem;">Relis bien certains passages du livre, tu vas y arriver la prochaine fois !</p>
        <button class="btn btn-primary btn-block mt-16" onclick="renderDashboard()">Retour à mon tableau de bord</button>
      </div>`;
  }
}

boot();
