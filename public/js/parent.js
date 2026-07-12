let STATE = { children: [], books: [], challenges: [], rewards: [], rewardsCatalog: [] };

async function boot() {
  try {
    const me = await API.get('/api/auth/me');
    if (me.role !== 'parent') { window.location.href = '/login-parent.html'; return; }
    document.getElementById('familyNameLabel').textContent = me.family.name;
  } catch (e) { window.location.href = '/login-parent.html'; return; }

  document.querySelectorAll('.tab').forEach((tabEl) => {
    tabEl.addEventListener('click', () => switchTab(tabEl.dataset.tab));
  });

  await refreshAll();
  renderDashboard();
}

async function refreshAll() {
  [STATE.children, STATE.books, STATE.challenges, STATE.rewards, STATE.rewardsCatalog] = await Promise.all([
    API.get('/api/parent/children'),
    API.get('/api/parent/books'),
    API.get('/api/parent/challenges'),
    API.get('/api/parent/rewards'),
    API.get('/api/parent/rewards-catalog'),
  ]);
}

function switchTab(tab) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('.tab-panel').forEach((p) => (p.style.display = 'none'));
  document.getElementById('tab-' + tab).style.display = 'block';
  if (tab === 'dashboard') renderDashboard();
  if (tab === 'new-challenge') renderNewChallenge();
  if (tab === 'attempts') renderAttempts();
  if (tab === 'rewards') renderRewards();
  if (tab === 'children') renderChildren();
}

async function logout() {
  await API.post('/api/auth/logout');
  window.location.href = '/index.html';
}

// ---------------------------------------------------------------
// TABLEAU DE BORD
// ---------------------------------------------------------------
function renderDashboard() {
  const el = document.getElementById('tab-dashboard');
  if (STATE.children.length === 0) {
    el.innerHTML = `<div class="card center"><p>Vous n'avez pas encore ajouté d'enfant.</p>
      <button class="btn btn-primary" onclick="switchTab('children')">Ajouter un enfant</button></div>`;
    return;
  }
  if (STATE.challenges.length === 0) {
    el.innerHTML = `<div class="card center"><p>Aucun défi créé pour le moment.</p>
      <button class="btn btn-primary" onclick="switchTab('new-challenge')">Créer un défi de lecture</button></div>`;
    return;
  }
  el.innerHTML = `<div class="grid grid-2">${STATE.challenges.map(challengeCardHtml).join('')}</div>`;
}

function challengeCardHtml(c) {
  const progressPct = c.bestScore != null ? Math.round((c.bestScore / c.totalQuestions) * 100) : 0;
  return `
  <div class="card">
    <div class="flex-between mb-8">
      <strong>${c.child ? c.child.avatar + ' ' + c.child.name : '—'}</strong>
      <span class="pill ${statusPillClass(c.status)}">${statusLabel(c.status)}</span>
    </div>
    <div style="font-weight:700;font-size:1.05rem;">${c.book ? c.book.title : '—'}</div>
    <div class="muted" style="font-size:.85rem;margin-bottom:12px;">${c.book ? c.book.author : ''}</div>
    <div class="progress-track mb-8"><div class="progress-fill" style="width:${progressPct}%;"></div></div>
    <div class="flex-between muted" style="font-size:.82rem;">
      <span>Meilleur score : ${c.bestScore != null ? c.bestScore + '/' + c.totalQuestions : '—'} (seuil ${c.passThreshold}/${c.totalQuestions})</span>
      <span>${c.attemptsCount}/${c.maxAttempts} tentative(s)</span>
    </div>
    <div class="muted mt-8" style="font-size:.82rem;">Récompense : ${c.reward ? c.reward.title : '—'} · Échéance : ${c.deadline ? new Date(c.deadline).toLocaleDateString('fr-FR') : '—'}</div>
    <div class="grid" style="grid-template-columns:1fr 1fr;gap:8px;margin-top:16px;">
      <button class="btn btn-outline" style="padding:8px;font-size:.82rem;" onclick="switchTab('attempts'); setTimeout(()=>filterAttemptsByChallenge('${c.id}'),0)">Tentatives</button>
      <button class="btn btn-outline" style="padding:8px;font-size:.82rem;" onclick="openEditChallenge('${c.id}')">Modifier</button>
      <button class="btn btn-outline" style="padding:8px;font-size:.82rem;" onclick="resetChallengeAttempts('${c.id}')">Réinitialiser tentatives</button>
      ${c.status === 'archive'
        ? `<button class="btn btn-outline" style="padding:8px;font-size:.82rem;" onclick="reactivateChallenge('${c.id}')">Réactiver</button>`
        : `<button class="btn btn-outline" style="padding:8px;font-size:.82rem;" onclick="archiveChallenge('${c.id}')">Archiver</button>`}
      <button class="btn btn-outline" style="padding:8px;font-size:.82rem;color:var(--danger);border-color:#EBC9BE;" onclick="deleteChallenge('${c.id}')">Supprimer</button>
    </div>
  </div>`;
}

async function deleteChallenge(id) {
  if (!confirm("Supprimer définitivement ce défi ? Cette action est irréversible.")) return;
  try {
    await api(`/api/parent/challenges/${id}`, { method: 'DELETE' });
    await refreshAll();
    renderDashboard();
  } catch (e) {
    if (e.status === 409) {
      if (confirm(e.message + "\n\nVeux-tu l'archiver à la place ?")) {
        await API.post(`/api/parent/challenges/${id}/archive`);
        await refreshAll();
        renderDashboard();
      }
    } else {
      alert(e.message);
    }
  }
}

async function archiveChallenge(id) {
  if (!confirm("Archiver ce défi ? Il disparaîtra de l'espace de l'enfant (l'historique reste consultable).")) return;
  await API.post(`/api/parent/challenges/${id}/archive`);
  await refreshAll();
  renderDashboard();
}
async function reactivateChallenge(id) {
  await API.post(`/api/parent/challenges/${id}/reactivate`);
  await refreshAll();
  renderDashboard();
}
async function resetChallengeAttempts(id) {
  if (!confirm("Réinitialiser les tentatives de ce défi ? L'enfant pourra recommencer immédiatement, sans attendre le délai. L'historique existant reste consultable dans l'onglet Tentatives.")) return;
  await API.post(`/api/parent/challenges/${id}/reset-attempts`);
  await refreshAll();
  renderDashboard();
}

function openEditChallenge(id) {
  const c = STATE.challenges.find((x) => x.id === id);
  if (!c) return;
  const modal = document.getElementById('attemptDetailModal');
  modal.innerHTML = `
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:50;display:flex;justify-content:center;align-items:flex-start;padding:40px 16px;overflow:auto;" onclick="if(event.target===this) closeAttemptDetail()">
      <div style="background:var(--bg);border-radius:20px;max-width:480px;width:100%;padding:28px;">
        <div class="flex-between mb-16">
          <h3 style="margin:0;">Modifier le défi</h3>
          <button class="btn btn-outline" onclick="closeAttemptDetail()">Fermer</button>
        </div>
        <div id="editError"></div>
        <div class="grid grid-2">
          <div class="field"><label>Nombre de questions</label><input type="number" id="ecTotal" value="${c.totalQuestions}" min="10" max="40"></div>
          <div class="field"><label>Score minimum</label><input type="number" id="ecThreshold" value="${c.passThreshold}" min="1" max="40"></div>
        </div>
        <div class="grid grid-2">
          <div class="field"><label>Date limite</label><input type="date" id="ecDeadline" value="${c.deadline ? c.deadline.slice(0, 10) : ''}"></div>
          <div class="field"><label>Tentatives maximum</label><input type="number" id="ecMaxAttempts" value="${c.maxAttempts}" min="1" max="10"></div>
        </div>
        <div class="field"><label>Délai entre deux tentatives (heures)</label><input type="number" id="ecCooldown" value="${c.cooldownHours}" min="0" max="240"></div>

        <hr style="border:none;border-top:1px solid var(--border);margin:20px 0;">
        <h4 style="margin:0 0 12px;">Récompense</h4>

        <div class="field">
          <label>Titre de la récompense</label>
          <input type="text" id="ecRewardTitle" value="${c.reward ? c.reward.title.replace(/"/g, '&quot;') : ''}" placeholder="Ex : 20 €, sortie cinéma...">
        </div>
        <div class="field">
          <label>Conditions (affichées au parent uniquement)</label>
          <input type="text" id="ecRewardConditions" value="${c.reward ? (c.reward.conditions || '').replace(/"/g, '&quot;') : ''}" placeholder="Ex : débloqué si 16/20 atteint avant le...">
        </div>
        <div class="field">
          <label>Ou remplacer entièrement par une récompense du catalogue</label>
          <select id="ecRewardCatalog">
            <option value="">— Garder / modifier la récompense ci-dessus —</option>
            ${STATE.rewardsCatalog.map((r) => `<option value="${r.id}">${r.title}</option>`).join('')}
          </select>
        </div>

        <button class="btn btn-primary btn-block mt-16" onclick="saveEditChallenge('${c.id}')">Enregistrer</button>
      </div>
    </div>`;
}

async function saveEditChallenge(id) {
  const errBox = document.getElementById('editError');
  try {
    const c = STATE.challenges.find((x) => x.id === id);
    let rewardId = c.rewardId;

    const catalogChoice = document.getElementById('ecRewardCatalog').value;
    if (catalogChoice) {
      // Remplacement complet par une récompense du catalogue
      const catalogItem = STATE.rewardsCatalog.find((r) => r.id === catalogChoice);
      const created = await API.post('/api/parent/rewards', {
        catalogId: catalogItem.id,
        title: catalogItem.title,
        type: catalogItem.type,
        value: catalogItem.suggestedValue,
        imageUrl: catalogItem.imageUrl,
        conditions: c.reward ? c.reward.conditions : '',
      });
      rewardId = created.id;
    } else if (c.reward) {
      // Édition du titre/conditions de la récompense actuelle
      const newTitle = document.getElementById('ecRewardTitle').value.trim();
      const newConditions = document.getElementById('ecRewardConditions').value.trim();
      if (newTitle && (newTitle !== c.reward.title || newConditions !== (c.reward.conditions || ''))) {
        await api(`/api/parent/rewards/${c.reward.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: newTitle, conditions: newConditions }),
        });
      }
    } else {
      // Pas de récompense existante : on en crée une simple si un titre a été saisi
      const newTitle = document.getElementById('ecRewardTitle').value.trim();
      if (newTitle) {
        const created = await API.post('/api/parent/rewards', {
          title: newTitle,
          conditions: document.getElementById('ecRewardConditions').value.trim(),
        });
        rewardId = created.id;
      }
    }

    const payload = {
      totalQuestions: Number(document.getElementById('ecTotal').value),
      passThreshold: Number(document.getElementById('ecThreshold').value),
      deadline: document.getElementById('ecDeadline').value ? new Date(document.getElementById('ecDeadline').value).toISOString() : null,
      maxAttempts: Number(document.getElementById('ecMaxAttempts').value),
      cooldownHours: Number(document.getElementById('ecCooldown').value),
      rewardId,
    };
    await api(`/api/parent/challenges/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
    closeAttemptDetail();
    await refreshAll();
    renderDashboard();
  } catch (e) {
    errBox.innerHTML = `<div class="error-box">${e.message}</div>`;
  }
}

// ---------------------------------------------------------------
// NOUVEAU DÉFI
// ---------------------------------------------------------------
function renderNewChallenge() {
  const el = document.getElementById('tab-new-challenge');
  el.innerHTML = `
  <div class="card" style="max-width:560px;">
    <h3 style="margin-top:0;">Créer un nouveau défi de lecture</h3>
    <div id="ncError"></div>
    <div class="field"><label>Enfant</label>
      <select id="ncChild">${STATE.children.map((c) => `<option value="${c.id}">${c.avatar} ${c.name}</option>`).join('')}</select>
    </div>
    <div class="field"><label>Livre</label>
      <select id="ncBook">${STATE.books.map((b) => `<option value="${b.id}">${b.title} — ${b.author}</option>`).join('')}</select>
    </div>
    <div class="grid grid-2">
      <div class="field"><label>Nombre de questions</label><input type="number" id="ncTotal" value="20" min="10" max="40"></div>
      <div class="field"><label>Score minimum pour réussir</label><input type="number" id="ncThreshold" value="16" min="1" max="40"></div>
    </div>
    <div class="grid grid-2">
      <div class="field"><label>Date limite</label><input type="date" id="ncDeadline"></div>
      <div class="field"><label>Tentatives maximum</label><input type="number" id="ncMaxAttempts" value="3" min="1" max="10"></div>
    </div>
    <div class="field"><label>Délai entre deux tentatives (heures)</label><input type="number" id="ncCooldown" value="24" min="0" max="240"></div>
    <div class="field"><label>Récompense</label>
      <select id="ncReward" onchange="document.getElementById('ncCustomRewardBox').style.display = this.value === 'custom' ? 'block' : 'none';">
        <option value="">— Choisir dans le catalogue —</option>
        ${STATE.rewardsCatalog.map((r) => `<option value="${r.id}">${r.title}</option>`).join('')}
        <option value="custom">✏️ Récompense personnalisée…</option>
      </select>
    </div>
    <div id="ncCustomRewardBox" style="display:none;">
      <div class="field"><label>Titre de la récompense</label><input type="text" id="ncCustomTitle" placeholder="Ex : Sortie au parc d'attractions"></div>
      <div class="field"><label>Conditions (optionnel, visible parent uniquement)</label><input type="text" id="ncCustomConditions" placeholder="Ex : à programmer un week-end de ton choix"></div>
    </div>
    <button class="btn btn-primary btn-block" onclick="createChallenge()">Créer le défi</button>
  </div>`;
}

async function createChallenge() {
  const errBox = document.getElementById('ncError');
  errBox.innerHTML = '';
  try {
    const rewardChoice = document.getElementById('ncReward').value;
    let rewardId = null;
    if (rewardChoice === 'custom') {
      const title = document.getElementById('ncCustomTitle').value.trim();
      if (!title) { errBox.innerHTML = `<div class="error-box">Indique un titre pour la récompense personnalisée.</div>`; return; }
      const created = await API.post('/api/parent/rewards', {
        title,
        conditions: document.getElementById('ncCustomConditions').value.trim(),
      });
      rewardId = created.id;
    } else if (rewardChoice) {
      const catalogItem = STATE.rewardsCatalog.find((r) => r.id === rewardChoice);
      const bookTitle = STATE.books.find((b) => b.id === document.getElementById('ncBook').value)?.title;
      const created = await API.post('/api/parent/rewards', {
        catalogId: catalogItem.id,
        title: catalogItem.title,
        type: catalogItem.type,
        value: catalogItem.suggestedValue,
        imageUrl: catalogItem.imageUrl,
        conditions: `Débloqué si le seuil de réussite est atteint sur "${bookTitle}".`,
      });
      rewardId = created.id;
    }
    await API.post('/api/parent/challenges', {
      childId: document.getElementById('ncChild').value,
      bookId: document.getElementById('ncBook').value,
      totalQuestions: Number(document.getElementById('ncTotal').value),
      passThreshold: Number(document.getElementById('ncThreshold').value),
      deadline: document.getElementById('ncDeadline').value ? new Date(document.getElementById('ncDeadline').value).toISOString() : null,
      maxAttempts: Number(document.getElementById('ncMaxAttempts').value),
      cooldownHours: Number(document.getElementById('ncCooldown').value),
      rewardId,
    });
    await refreshAll();
    switchTab('dashboard');
  } catch (e) {
    errBox.innerHTML = `<div class="error-box">${e.message}</div>`;
  }
}

// ---------------------------------------------------------------
// TENTATIVES
// ---------------------------------------------------------------
let attemptsCache = [];
let currentAttemptFilter = null;

async function renderAttempts() {
  const el = document.getElementById('tab-attempts');
  el.innerHTML = `<div class="card"><p class="muted">Chargement…</p></div>`;
  attemptsCache = await API.get('/api/parent/attempts');
  paintAttempts();
}

function filterAttemptsByChallenge(challengeId) {
  currentAttemptFilter = challengeId;
  paintAttempts();
}

function paintAttempts() {
  const el = document.getElementById('tab-attempts');
  let list = attemptsCache;
  if (currentAttemptFilter) list = list.filter((a) => a.challengeId === currentAttemptFilter);

  if (list.length === 0) {
    el.innerHTML = `<div class="card center muted">Aucune tentative enregistrée pour le moment.</div>`;
    return;
  }

  const rows = list.map((a) => {
    const challenge = STATE.challenges.find((c) => c.id === a.challengeId);
    return `<tr>
      <td>${challenge && challenge.child ? challenge.child.avatar + ' ' + challenge.child.name : '—'}</td>
      <td>${challenge && challenge.book ? challenge.book.title : '—'}</td>
      <td>${fmtDate(a.startedAt)}</td>
      <td><span class="pill ${statusPillClass(a.status)}">${statusLabel(a.status)}</span></td>
      <td>${a.score != null ? a.score + '/' + a.totalQuestions : '—'}</td>
      <td>${a.correctCount} ✅ / ${a.incorrectCount} ❌ / ${a.unansweredCount} ⬜</td>
      <td><button class="btn btn-outline" style="padding:6px 14px;font-size:.82rem;" onclick="openAttemptDetail('${a.id}')">Détail</button></td>
    </tr>`;
  }).join('');

  el.innerHTML = `
    <div class="card">
      <div class="flex-between mb-16">
        <h3 style="margin:0;">Historique des tentatives</h3>
        ${currentAttemptFilter ? `<button class="btn btn-outline" style="padding:6px 14px;" onclick="filterAttemptsByChallenge(null)">Voir tout</button>` : ''}
      </div>
      <table>
        <thead><tr><th>Enfant</th><th>Livre</th><th>Date</th><th>Statut</th><th>Score</th><th>Détail</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

async function openAttemptDetail(attemptId) {
  const detail = await API.get(`/api/parent/attempts/${attemptId}`);
  const modal = document.getElementById('attemptDetailModal');
  const rows = detail.questions.map((q, idx) => {
    const answer = detail.answers[idx];
    const given = answer.choiceIndex != null ? q.choices[answer.choiceIndex] : '(non répondu)';
    const correct = q.choices[q.correctIndex];
    const ok = answer.correct === true;
    return `<div class="card mb-16" style="border-left:4px solid ${answer.correct == null ? '#ccc' : ok ? 'var(--success)' : 'var(--danger)'};">
      <div class="muted" style="font-size:.78rem;">${q.chapterZone} · ${q.type} · ${q.difficulty}</div>
      <div style="font-weight:600;margin:6px 0;">${idx + 1}. ${q.statement}</div>
      <div style="font-size:.9rem;">Réponse de l'enfant : <strong>${given}</strong> ${answer.correct == null ? '' : ok ? '✅' : '❌'}</div>
      ${!ok ? `<div style="font-size:.9rem;">Bonne réponse : <strong>${correct}</strong></div>` : ''}
      <div class="muted" style="font-size:.82rem;margin-top:6px;">${q.explanation}</div>
      ${answer.timeSpentSeconds ? `<div class="muted" style="font-size:.78rem;">Temps passé : ${answer.timeSpentSeconds}s</div>` : ''}
    </div>`;
  }).join('');

  modal.innerHTML = `
    <div style="position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:50;display:flex;justify-content:center;align-items:flex-start;padding:40px 16px;overflow:auto;" onclick="if(event.target===this) closeAttemptDetail()">
      <div style="background:var(--bg);border-radius:20px;max-width:720px;width:100%;padding:28px;">
        <div class="flex-between mb-16">
          <div>
            <h3 style="margin:0;">Détail de la tentative</h3>
            <div class="muted" style="font-size:.85rem;">${fmtDate(detail.startedAt)} — statut : ${statusLabel(detail.status)}${detail.score != null ? ` — score ${detail.score}/${detail.answers.length}` : ''}</div>
          </div>
          <button class="btn btn-outline" onclick="closeAttemptDetail()">Fermer</button>
        </div>
        ${rows}
      </div>
    </div>`;
}
function closeAttemptDetail() { document.getElementById('attemptDetailModal').innerHTML = ''; }

// ---------------------------------------------------------------
// RÉCOMPENSES
// ---------------------------------------------------------------
function renderRewards() {
  const el = document.getElementById('tab-rewards');
  if (STATE.rewards.length === 0) {
    el.innerHTML = `<div class="card center muted">Aucune récompense créée pour le moment. Elles sont créées lors de la création d'un défi.</div>`;
    return;
  }
  el.innerHTML = `<div class="grid grid-2">${STATE.rewards.map((r) => `
    <div class="reward-card">
      <div class="icon">🎁</div>
      <div style="flex:1;">
        <div style="font-weight:700;">${r.title}</div>
        <div class="muted" style="font-size:.82rem;">${r.conditions || ''}</div>
        <span class="pill ${r.status === 'debloquee' ? 'pill-reussi' : r.status === 'remise' ? 'pill-neutral' : 'pill-encours'}">${{
          prevue: 'Prévue', verrouillee: 'Verrouillée', debloquee: 'Débloquée', remise: 'Remise', annulee: 'Annulée', remplacee: 'Remplacée',
        }[r.status] || r.status}</span>
      </div>
      ${r.status === 'debloquee' ? `<button class="btn btn-primary" style="padding:8px 14px;font-size:.82rem;" onclick="markRewardDelivered('${r.id}')">Marquer comme remise</button>` : ''}
    </div>`).join('')}</div>`;
}
async function markRewardDelivered(id) {
  await API.post(`/api/parent/rewards/${id}/mark-delivered`);
  STATE.rewards = await API.get('/api/parent/rewards');
  renderRewards();
}

// ---------------------------------------------------------------
// ENFANTS
// ---------------------------------------------------------------
const AVATAR_CHOICES = ["⭐", "🦊", "🐱", "🐶", "🐼", "🦁", "🐨", "🐸", "🦄", "🐧", "🦋", "🐢", "🐰", "🦉", "🐬", "🌸", "🌈", "⚡", "🚀", "🎨"];

function renderChildren() {
  const el = document.getElementById('tab-children');
  el.innerHTML = `
    <div class="grid grid-2">
      ${STATE.children.map((c) => `<div class="card center"><div style="font-size:2rem;">${c.avatar}</div><strong>${c.name}</strong></div>`).join('')}
      <div class="card">
        <h4 style="margin-top:0;">Ajouter un enfant</h4>
        <div class="field"><label>Prénom</label><input id="newChildName" type="text"></div>
        <div class="field"><label>Âge</label><input id="newChildAge" type="number" min="6" max="17"></div>
        <div class="field">
          <label>Avatar</label>
          <input id="newChildAvatar" type="hidden" value="${AVATAR_CHOICES[0]}">
          <div id="avatarPicker" style="display:flex;flex-wrap:wrap;gap:8px;">
            ${AVATAR_CHOICES.map((a, i) => `
              <button type="button" class="avatar-choice" data-avatar="${a}" onclick="selectAvatar('${a}')"
                style="font-size:1.5rem;width:44px;height:44px;border-radius:12px;border:2px solid ${i === 0 ? 'var(--primary)' : 'var(--border)'};background:${i === 0 ? '#FFF6F0' : 'var(--card)'};cursor:pointer;">${a}</button>
            `).join('')}
          </div>
        </div>
        <button class="btn btn-primary btn-block mt-16" onclick="addChild()">Ajouter</button>
      </div>
    </div>`;
}

function selectAvatar(avatar) {
  document.getElementById('newChildAvatar').value = avatar;
  document.querySelectorAll('.avatar-choice').forEach((btn) => {
    const selected = btn.dataset.avatar === avatar;
    btn.style.borderColor = selected ? 'var(--primary)' : 'var(--border)';
    btn.style.background = selected ? '#FFF6F0' : 'var(--card)';
  });
}

async function addChild() {
  const name = document.getElementById('newChildName').value.trim();
  if (!name) return;
  await API.post('/api/parent/children', {
    name,
    age: Number(document.getElementById('newChildAge').value) || null,
    avatar: document.getElementById('newChildAvatar').value || '⭐',
  });
  STATE.children = await API.get('/api/parent/children');
  renderChildren();
}

boot();
