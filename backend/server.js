const express = require("express");
require("express-async-errors");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const { readDb, mutate, DB_PATH } = require("./lib/db");
const { generateQuiz } = require("./lib/quizEngine");
const fs = require("fs");

// Auto-seed au premier démarrage (utile en déploiement : la base n'existe pas encore)
if (!fs.existsSync(DB_PATH)) {
  console.log("Aucune base trouvée, génération des données de démonstration...");
  require("./seed.js");
}

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(
  session({
    secret: "lecturo-mvp-dev-secret-change-in-production",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, maxAge: 1000 * 60 * 60 * 24 * 7 },
  })
);

// ------------------------------------------------------------------
// Middlewares d'authentification
// ------------------------------------------------------------------
function requireParent(req, res, next) {
  if (!req.session.familyId) return res.status(401).json({ error: "Non authentifié (parent)." });
  next();
}
function requireChild(req, res, next) {
  if (!req.session.familyId || !req.session.childId) {
    return res.status(401).json({ error: "Non authentifié (enfant)." });
  }
  next();
}

// ------------------------------------------------------------------
// AUTH
// ------------------------------------------------------------------

// Inscription d'un nouveau parent + création de la famille
app.post("/api/auth/register", async (req, res) => {
  const { familyName, email, password, pin } = req.body || {};
  if (!familyName || !email || !password || !pin) {
    return res.status(400).json({ error: "Champs requis : familyName, email, password, pin." });
  }
  const db = readDb();
  if (db.families.find((f) => f.parentEmail.toLowerCase() === email.toLowerCase())) {
    return res.status(409).json({ error: "Un compte existe déjà avec cet email." });
  }
  const passwordHash = bcrypt.hashSync(password, 10);
  const family = {
    id: "fam-" + uuidv4(),
    name: familyName,
    parentEmail: email,
    passwordHash,
    pin: String(pin),
    createdAt: new Date().toISOString(),
  };
  await mutate((data) => data.families.push(family));
  req.session.familyId = family.id;
  res.json({ id: family.id, name: family.name, parentEmail: family.parentEmail });
});

// Connexion parent
app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  const db = readDb();
  const family = db.families.find((f) => f.parentEmail.toLowerCase() === (email || "").toLowerCase());
  if (!family || !bcrypt.compareSync(password || "", family.passwordHash)) {
    return res.status(401).json({ error: "Identifiants invalides." });
  }
  req.session.familyId = family.id;
  res.json({ id: family.id, name: family.name, parentEmail: family.parentEmail });
});

// Étape 1 : vérifier le code PIN familial (écran de connexion enfant)
app.post("/api/auth/family-pin", (req, res) => {
  const { pin } = req.body || {};
  const db = readDb();
  const family = db.families.find((f) => f.pin === String(pin || ""));
  if (!family) return res.status(401).json({ error: "Code PIN invalide." });
  const children = db.children.filter((c) => c.familyId === family.id);
  res.json({
    familyId: family.id,
    familyName: family.name,
    children: children.map((c) => ({ id: c.id, name: c.name, avatar: c.avatar })),
  });
});

// Étape 2 : l'enfant choisit son profil
app.post("/api/auth/child-login", (req, res) => {
  const { familyId, childId } = req.body || {};
  const db = readDb();
  const child = db.children.find((c) => c.id === childId && c.familyId === familyId);
  if (!child) return res.status(404).json({ error: "Profil enfant introuvable." });
  req.session.familyId = familyId;
  req.session.childId = childId;
  res.json({ id: child.id, name: child.name, avatar: child.avatar });
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/auth/me", (req, res) => {
  const db = readDb();
  if (req.session.childId) {
    const child = db.children.find((c) => c.id === req.session.childId);
    return res.json({ role: "child", child });
  }
  if (req.session.familyId) {
    const family = db.families.find((f) => f.id === req.session.familyId);
    return res.json({ role: "parent", family: family && { id: family.id, name: family.name, parentEmail: family.parentEmail } });
  }
  res.json({ role: "guest" });
});

// ------------------------------------------------------------------
// ESPACE PARENT
// ------------------------------------------------------------------

app.get("/api/parent/children", requireParent, (req, res) => {
  const db = readDb();
  res.json(db.children.filter((c) => c.familyId === req.session.familyId));
});

app.post("/api/parent/children", requireParent, async (req, res) => {
  const { name, age, avatar } = req.body || {};
  if (!name) return res.status(400).json({ error: "Le prénom de l'enfant est requis." });
  const child = { id: "child-" + uuidv4(), familyId: req.session.familyId, name, age: age || null, avatar: avatar || "⭐", createdAt: new Date().toISOString() };
  await mutate((data) => data.children.push(child));
  res.json(child);
});

app.get("/api/parent/books", requireParent, (req, res) => {
  const db = readDb();
  res.json(db.books);
});

app.get("/api/parent/rewards-catalog", requireParent, (req, res) => {
  const db = readDb();
  res.json(db.rewardsCatalog);
});

app.get("/api/parent/rewards", requireParent, (req, res) => {
  const db = readDb();
  res.json(db.rewards.filter((r) => r.familyId === req.session.familyId));
});

app.post("/api/parent/rewards", requireParent, async (req, res) => {
  const { catalogId, title, type, value, imageUrl, conditions } = req.body || {};
  if (!title) return res.status(400).json({ error: "Le titre de la récompense est requis." });
  const reward = {
    id: "reward-" + uuidv4(),
    familyId: req.session.familyId,
    catalogId: catalogId || null,
    title,
    type: type || "cadeau",
    value: value ?? null,
    imageUrl: imageUrl || "/img/rewards/cadeau.svg",
    conditions: conditions || "",
    status: "prevue",
    createdAt: new Date().toISOString(),
  };
  await mutate((data) => data.rewards.push(reward));
  res.json(reward);
});

// Marquer une récompense comme "remise" (le parent confirme l'avoir donnée)
app.post("/api/parent/rewards/:id/mark-delivered", requireParent, async (req, res) => {
  const result = await mutate((data) => {
    const reward = data.rewards.find((r) => r.id === req.params.id && r.familyId === req.session.familyId);
    if (!reward) return null;
    reward.status = "remise";
    return reward;
  });
  if (!result) return res.status(404).json({ error: "Récompense introuvable." });
  res.json(result);
});

// Modifier une récompense existante (titre, type, valeur, conditions, image)
const EDITABLE_REWARD_FIELDS = ["title", "type", "value", "imageUrl", "conditions"];
app.patch("/api/parent/rewards/:id", requireParent, async (req, res) => {
  const result = await mutate((data) => {
    const reward = data.rewards.find((r) => r.id === req.params.id && r.familyId === req.session.familyId);
    if (!reward) return { error: 404 };
    for (const field of EDITABLE_REWARD_FIELDS) {
      if (req.body && Object.prototype.hasOwnProperty.call(req.body, field) && req.body[field] !== undefined) {
        reward[field] = req.body[field];
      }
    }
    return { reward };
  });
  if (result.error === 404) return res.status(404).json({ error: "Récompense introuvable." });
  res.json(result.reward);
});

// Créer un défi (challenge)
app.post("/api/parent/challenges", requireParent, async (req, res) => {
  const { childId, bookId, totalQuestions, passThreshold, deadline, maxAttempts, cooldownHours, rewardId } = req.body || {};
  const db = readDb();
  const child = db.children.find((c) => c.id === childId && c.familyId === req.session.familyId);
  const book = db.books.find((b) => b.id === bookId);
  if (!child) return res.status(400).json({ error: "Enfant invalide." });
  if (!book) return res.status(400).json({ error: "Livre invalide." });

  const challenge = {
    id: "challenge-" + uuidv4(),
    familyId: req.session.familyId,
    childId,
    bookId,
    totalQuestions: totalQuestions || book.defaultQuizSize || 20,
    passThreshold: passThreshold || book.defaultPassThreshold || 16,
    deadline: deadline || null,
    maxAttempts: maxAttempts || 3,
    cooldownHours: cooldownHours ?? 24,
    rewardId: rewardId || null,
    status: "actif",
    createdAt: new Date().toISOString(),
  };
  await mutate((data) => data.challenges.push(challenge));
  res.json(challenge);
});

app.get("/api/parent/challenges", requireParent, (req, res) => {
  const db = readDb();
  const challenges = db.challenges.filter((c) => c.familyId === req.session.familyId);
  const enriched = challenges.map((c) => enrichChallenge(db, c));
  res.json(enriched);
});

// Modifier un défi existant (seuls les champs fournis sont mis à jour).
// Ne permet pas de changer le nombre de questions déjà tirées d'une tentative en cours,
// seulement les paramètres du défi lui-même (seuil, échéance, tentatives, cooldown, récompense).
const EDITABLE_CHALLENGE_FIELDS = ["passThreshold", "deadline", "maxAttempts", "cooldownHours", "rewardId", "totalQuestions"];
app.patch("/api/parent/challenges/:id", requireParent, async (req, res) => {
  const result = await mutate((data) => {
    const challenge = data.challenges.find((c) => c.id === req.params.id && c.familyId === req.session.familyId);
    if (!challenge) return { error: 404 };
    for (const field of EDITABLE_CHALLENGE_FIELDS) {
      if (req.body && Object.prototype.hasOwnProperty.call(req.body, field) && req.body[field] !== undefined) {
        challenge[field] = req.body[field];
      }
    }
    return { challenge };
  });
  if (result.error === 404) return res.status(404).json({ error: "Défi introuvable." });
  res.json(result.challenge);
});

// Archiver un défi (il disparaît de l'espace enfant, l'historique des tentatives reste consultable)
app.post("/api/parent/challenges/:id/archive", requireParent, async (req, res) => {
  const result = await mutate((data) => {
    const challenge = data.challenges.find((c) => c.id === req.params.id && c.familyId === req.session.familyId);
    if (!challenge) return { error: 404 };
    challenge.status = "archive";
    return { challenge };
  });
  if (result.error === 404) return res.status(404).json({ error: "Défi introuvable." });
  res.json(result.challenge);
});

// Réactiver un défi archivé
app.post("/api/parent/challenges/:id/reactivate", requireParent, async (req, res) => {
  const result = await mutate((data) => {
    const challenge = data.challenges.find((c) => c.id === req.params.id && c.familyId === req.session.familyId);
    if (!challenge) return { error: 404 };
    challenge.status = "actif";
    return { challenge };
  });
  if (result.error === 404) return res.status(404).json({ error: "Défi introuvable." });
  res.json(result.challenge);
});

// Réinitialiser les tentatives d'un défi (utile en test, ou si le parent veut redonner une chance
// complète à l'enfant). Les anciennes tentatives restent archivées dans l'historique — on ne les
// supprime jamais — mais elles ne comptent plus dans le quota "maxAttempts" du défi.
app.post("/api/parent/challenges/:id/reset-attempts", requireParent, async (req, res) => {
  const result = await mutate((data) => {
    const challenge = data.challenges.find((c) => c.id === req.params.id && c.familyId === req.session.familyId);
    if (!challenge) return { error: 404 };
    challenge.resetAt = new Date().toISOString();
    if (challenge.status === "reussi" || challenge.status === "echoue") challenge.status = "actif";
    return { challenge };
  });
  if (result.error === 404) return res.status(404).json({ error: "Défi introuvable." });
  res.json(result.challenge);
});

// Supprimer définitivement un défi. Refusé s'il a déjà des tentatives enregistrées
// (on ne veut jamais perdre l'historique d'une tentative réelle) — dans ce cas,
// on suggère l'archivage à la place.
app.delete("/api/parent/challenges/:id", requireParent, async (req, res) => {
  const db = readDb();
  const challenge = db.challenges.find((c) => c.id === req.params.id && c.familyId === req.session.familyId);
  if (!challenge) return res.status(404).json({ error: "Défi introuvable." });
  const hasAttempts = db.quiz_attempts.some((a) => a.challengeId === challenge.id);
  if (hasAttempts) {
    return res.status(409).json({
      error: "Ce défi a déjà des tentatives enregistrées et ne peut pas être supprimé (pour ne jamais perdre l'historique). Utilise plutôt \"Archiver\".",
    });
  }
  await mutate((data) => {
    data.challenges = data.challenges.filter((c) => c.id !== req.params.id);
  });
  res.json({ ok: true });
});

function enrichChallenge(db, challenge) {
  const child = db.children.find((c) => c.id === challenge.childId);
  const book = db.books.find((b) => b.id === challenge.bookId);
  const reward = db.rewards.find((r) => r.id === challenge.rewardId);
  // Si le défi a été réinitialisé (resetAttempts), on ignore les tentatives antérieures
  // pour le calcul du quota / cooldown, tout en gardant l'historique visible en base.
  const attempts = db.quiz_attempts
    .filter((a) => a.challengeId === challenge.id)
    .filter((a) => !challenge.resetAt || new Date(a.startedAt) >= new Date(challenge.resetAt));
  const bestScore = attempts.reduce((max, a) => (a.score != null && a.score > max ? a.score : max), -1);
  const lastAttempt = attempts.slice().sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0] || null;
  return {
    ...challenge,
    child: child && { id: child.id, name: child.name, avatar: child.avatar },
    book,
    reward,
    attemptsCount: attempts.length,
    bestScore: bestScore >= 0 ? bestScore : null,
    lastAttempt,
  };
}

// Historique des tentatives (filtrable par enfant / défi)
app.get("/api/parent/attempts", requireParent, (req, res) => {
  const db = readDb();
  const { childId, challengeId } = req.query;
  const familyChallengeIds = new Set(db.challenges.filter((c) => c.familyId === req.session.familyId).map((c) => c.id));
  let attempts = db.quiz_attempts.filter((a) => familyChallengeIds.has(a.challengeId));
  if (childId) attempts = attempts.filter((a) => a.childId === childId);
  if (challengeId) attempts = attempts.filter((a) => a.challengeId === challengeId);
  attempts = attempts.slice().sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
  res.json(attempts.map((a) => summarizeAttempt(a)));
});

function summarizeAttempt(a) {
  const answered = a.answers.filter((x) => x.choiceIndex != null);
  const correct = a.answers.filter((x) => x.correct === true).length;
  const incorrect = answered.length - correct;
  const unanswered = a.answers.length - answered.length;
  return {
    id: a.id,
    challengeId: a.challengeId,
    childId: a.childId,
    startedAt: a.startedAt,
    lastActivityAt: a.lastActivityAt,
    finishedAt: a.finishedAt,
    status: a.status,
    score: a.score,
    passThreshold: a.passThreshold,
    passed: a.passed,
    totalQuestions: a.answers.length,
    correctCount: correct,
    incorrectCount: incorrect,
    unansweredCount: unanswered,
    durationSeconds: a.durationSeconds || null,
  };
}

// Détail complet d'une tentative (y compris non terminée)
app.get("/api/parent/attempts/:id", requireParent, (req, res) => {
  const db = readDb();
  const familyChallengeIds = new Set(db.challenges.filter((c) => c.familyId === req.session.familyId).map((c) => c.id));
  const attempt = db.quiz_attempts.find((a) => a.id === req.params.id && familyChallengeIds.has(a.challengeId));
  if (!attempt) return res.status(404).json({ error: "Tentative introuvable." });
  res.json(attempt); // vue parent = accès complet (questions, réponses, corrections, explications)
});

// ------------------------------------------------------------------
// ESPACE ENFANT
// ------------------------------------------------------------------

// Défi(s) courant(s) de l'enfant connecté
app.get("/api/child/challenges", requireChild, (req, res) => {
  const db = readDb();
  const challenges = db.challenges.filter((c) => c.childId === req.session.childId && c.status === "actif");
  res.json(
    challenges.map((c) => {
      const enriched = enrichChallenge(db, c);
      // L'enfant ne doit pas voir les réponses correctes ni la banque complète
      return {
        id: enriched.id,
        book: enriched.book,
        reward: enriched.reward && { title: enriched.reward.title, imageUrl: enriched.reward.imageUrl },
        totalQuestions: enriched.totalQuestions,
        passThreshold: enriched.passThreshold,
        deadline: enriched.deadline,
        maxAttempts: enriched.maxAttempts,
        cooldownHours: enriched.cooldownHours,
        attemptsCount: enriched.attemptsCount,
        bestScore: enriched.bestScore,
        status: enriched.status,
      };
    })
  );
});

app.get("/api/child/rewards", requireChild, (req, res) => {
  const db = readDb();
  const childChallenges = db.challenges.filter((c) => c.childId === req.session.childId);
  const rewardIds = new Set(childChallenges.map((c) => c.rewardId).filter(Boolean));
  const rewards = db.rewards.filter((r) => rewardIds.has(r.id) && (r.status === "debloquee" || r.status === "remise"));
  res.json(rewards);
});

// Démarrer une nouvelle tentative de quiz pour un défi
app.post("/api/child/challenges/:challengeId/start", requireChild, async (req, res) => {
  const db = readDb();
  const challenge = db.challenges.find((c) => c.id === req.params.challengeId && c.childId === req.session.childId);
  if (!challenge) return res.status(404).json({ error: "Défi introuvable." });
  if (challenge.status !== "actif") return res.status(400).json({ error: "Ce défi n'est plus actif." });

  const existingAttempts = db.quiz_attempts
    .filter((a) => a.challengeId === challenge.id)
    .filter((a) => !challenge.resetAt || new Date(a.startedAt) >= new Date(challenge.resetAt));
  if (existingAttempts.length >= challenge.maxAttempts) {
    return res.status(403).json({ error: "Nombre maximal de tentatives atteint pour ce défi." });
  }
  const lastAttempt = existingAttempts.slice().sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))[0];
  if (lastAttempt && challenge.cooldownHours) {
    const elapsedH = (Date.now() - new Date(lastAttempt.startedAt).getTime()) / 3600000;
    if (elapsedH < challenge.cooldownHours && ["termine", "reussi", "echoue"].includes(lastAttempt.status)) {
      const remaining = Math.ceil(challenge.cooldownHours - elapsedH);
      return res.status(403).json({ error: `Il faut encore attendre environ ${remaining}h avant une nouvelle tentative.` });
    }
  }
  // Reprise d'une tentative en cours si elle existe déjà
  const inProgress = existingAttempts.find((a) => ["en_cours", "interrompu"].includes(a.status));
  if (inProgress) {
    return res.json(toChildAttemptView(inProgress));
  }

  const previouslySeenIds = existingAttempts.flatMap((a) => a.answers.map((x) => x.questionId));
  const bank = db.questions.filter((q) => q.bookId === challenge.bookId);
  const quizQuestions = generateQuiz(bank, previouslySeenIds, challenge.totalQuestions);

  const attempt = {
    id: "attempt-" + uuidv4(),
    challengeId: challenge.id,
    childId: req.session.childId,
    bookId: challenge.bookId,
    startedAt: new Date().toISOString(),
    lastActivityAt: new Date().toISOString(),
    finishedAt: null,
    status: "en_cours",
    passThreshold: challenge.passThreshold,
    score: null,
    passed: null,
    durationSeconds: null,
    // Question posées, avec correction : reste strictement côté serveur (jamais renvoyé en une fois à l'enfant)
    questions: quizQuestions,
    answers: quizQuestions.map((q) => ({
      questionId: q.questionId,
      choiceIndex: null,
      correct: null,
      answeredAt: null,
      timeSpentSeconds: null,
    })),
    attemptNumber: existingAttempts.length + 1,
  };
  await mutate((data) => data.quiz_attempts.push(attempt));
  res.json(toChildAttemptView(attempt));
});

// Vue "enfant" d'une tentative : jamais la bonne réponse avant la fin
function toChildAttemptView(attempt) {
  return {
    id: attempt.id,
    status: attempt.status,
    totalQuestions: attempt.questions.length,
    passThreshold: attempt.passThreshold,
    attemptNumber: attempt.attemptNumber,
    startedAt: attempt.startedAt,
    questions: attempt.questions.map((q, idx) => ({
      index: idx,
      questionId: q.questionId,
      statement: q.statement,
      choices: q.choices,
      answered: attempt.answers[idx].choiceIndex != null,
      choiceIndex: attempt.answers[idx].choiceIndex,
    })),
  };
}

// Enregistrer une réponse (sauvegarde automatique à chaque question)
app.post("/api/child/attempts/:id/answer", requireChild, async (req, res) => {
  const { questionIndex, choiceIndex, timeSpentSeconds } = req.body || {};
  const result = await mutate((data) => {
    const attempt = data.quiz_attempts.find((a) => a.id === req.params.id && a.childId === req.session.childId);
    if (!attempt) return { error: 404 };
    if (!["en_cours", "interrompu"].includes(attempt.status)) return { error: 400 };
    const q = attempt.questions[questionIndex];
    if (!q) return { error: 400 };
    const isCorrect = choiceIndex === q.correctIndex;
    attempt.answers[questionIndex] = {
      questionId: q.questionId,
      choiceIndex,
      correct: isCorrect,
      answeredAt: new Date().toISOString(),
      timeSpentSeconds: timeSpentSeconds || null,
    };
    attempt.status = "en_cours";
    attempt.lastActivityAt = new Date().toISOString();
    return { ok: true };
  });
  if (result.error === 404) return res.status(404).json({ error: "Tentative introuvable." });
  if (result.error === 400) return res.status(400).json({ error: "Requête invalide." });
  res.json({ ok: true });
});

// Terminer la tentative -> calcule le score, débloque (ou non) la récompense
app.post("/api/child/attempts/:id/finish", requireChild, async (req, res) => {
  const result = await mutate((data) => {
    const attempt = data.quiz_attempts.find((a) => a.id === req.params.id && a.childId === req.session.childId);
    if (!attempt) return { error: 404 };
    const challenge = data.challenges.find((c) => c.id === attempt.challengeId);

    const score = attempt.answers.filter((a) => a.correct === true).length;
    const passed = score >= attempt.passThreshold;
    attempt.finishedAt = new Date().toISOString();
    attempt.status = passed ? "reussi" : "echoue";
    attempt.score = score;
    attempt.passed = passed;
    attempt.durationSeconds = Math.round((new Date(attempt.finishedAt) - new Date(attempt.startedAt)) / 1000);

    if (challenge) {
      if (passed) {
        challenge.status = "reussi";
        const reward = data.rewards.find((r) => r.id === challenge.rewardId);
        if (reward) reward.status = "debloquee";
      } else {
        const attemptsCount = data.quiz_attempts.filter((a) => a.challengeId === challenge.id).length;
        if (attemptsCount >= challenge.maxAttempts) {
          challenge.status = "echoue";
        }
      }
    }
    return { attempt, passed, score };
  });
  if (result.error === 404) return res.status(404).json({ error: "Tentative introuvable." });

  res.json({
    score: result.score,
    passThreshold: result.attempt.passThreshold,
    totalQuestions: result.attempt.answers.length,
    passed: result.passed,
  });
});

// Abandon explicite d'une tentative (l'enfant quitte avant la fin)
app.post("/api/child/attempts/:id/abandon", requireChild, async (req, res) => {
  await mutate((data) => {
    const attempt = data.quiz_attempts.find((a) => a.id === req.params.id && a.childId === req.session.childId);
    if (attempt && ["en_cours", "interrompu"].includes(attempt.status)) {
      attempt.status = "abandonne";
      attempt.finishedAt = new Date().toISOString();
    }
  });
  res.json({ ok: true });
});

// ------------------------------------------------------------------
// Nettoyage automatique : quiz "en_cours" inactifs depuis longtemps -> "interrompu"
// ------------------------------------------------------------------
async function sweepStaleAttempts() {
  const STALE_MS = 1000 * 60 * 60 * 6; // 6h d'inactivité
  await mutate((data) => {
    const now = Date.now();
    for (const a of data.quiz_attempts) {
      if (a.status === "en_cours" && now - new Date(a.lastActivityAt).getTime() > STALE_MS) {
        a.status = "interrompu";
      }
    }
  });
}
setInterval(sweepStaleAttempts, 1000 * 60 * 30);

// ------------------------------------------------------------------
// Fichiers statiques (frontend) + démarrage
// ------------------------------------------------------------------
app.use(express.static(path.join(__dirname, "..", "public")));

// Gestionnaire d'erreurs global : garantit qu'une erreur inattendue renvoie
// toujours une réponse propre (jamais une requête qui reste "en attente"
// côté navigateur, ce qui provoquait auparavant des faux "Erreur de sauvegarde").
app.use((err, req, res, next) => {
  console.error("Erreur serveur non gérée :", err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "Erreur serveur temporaire. Réessaie dans un instant." });
});

app.listen(PORT, () => {
  console.log(`Lecturo (site de validation de lecture) — API + frontend sur http://localhost:${PORT}`);
});
