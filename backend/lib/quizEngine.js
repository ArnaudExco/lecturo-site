// Moteur de génération dynamique de quiz.
// Objectifs (cf. cahier des charges §8-9) :
//  - tirer N questions dans la banque (par défaut 20)
//  - éviter autant que possible les questions déjà vues par l'enfant sur ce livre
//  - équilibrer les types (mémorisation / compréhension / chronologie / interprétation)
//  - équilibrer les difficultés et les zones du livre (éviter les doublons de "détail")
//  - mélanger l'ordre des questions ET l'ordre des choix de réponse
//  - ne jamais renvoyer la correction au client avant la fin (fait dans server.js)

function shuffle(array) {
  const a = array.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Répartition cible par défaut pour un quiz de 20 questions
// (cf. cahier des charges : 6 mémorisation / 7 compréhension / 4 chronologie / 3 interprétation)
const DEFAULT_TARGET_MIX = {
  memorisation: 6,
  comprehension: 7,
  chronologie: 4,
  interpretation: 3,
};

function scaleMix(targetMix, totalQuestions) {
  const totalDefault = Object.values(targetMix).reduce((a, b) => a + b, 0);
  const ratio = totalQuestions / totalDefault;
  const scaled = {};
  let allocated = 0;
  const keys = Object.keys(targetMix);
  keys.forEach((k, idx) => {
    if (idx === keys.length - 1) {
      scaled[k] = totalQuestions - allocated; // le dernier absorbe l'arrondi
    } else {
      const v = Math.round(targetMix[k] * ratio);
      scaled[k] = v;
      allocated += v;
    }
  });
  return scaled;
}

/**
 * Génère la liste des questions (objets complets, encore côté serveur) pour une nouvelle tentative.
 * @param {Array} allQuestions - banque complète (actives uniquement) pour le livre concerné
 * @param {Array<string>} previouslySeenIds - IDs déjà posés à cet enfant sur ce livre (toutes tentatives confondues)
 * @param {number} totalQuestions - nombre de questions à tirer (défaut 20)
 */
function generateQuiz(allQuestions, previouslySeenIds = [], totalQuestions = 20) {
  const active = allQuestions.filter((q) => q.active !== false);
  const seenSet = new Set(previouslySeenIds);

  const mix = scaleMix(DEFAULT_TARGET_MIX, totalQuestions);

  const byType = {};
  for (const q of active) {
    byType[q.type] = byType[q.type] || [];
    byType[q.type].push(q);
  }

  const selected = [];
  const usedZones = new Map(); // zone -> count, pour éviter de sur-représenter une même zone

  function pickFromPool(pool, count) {
    // Priorité 1 : questions jamais vues. Priorité 2 (si banque insuffisante) : questions déjà vues.
    const unseen = shuffle(pool.filter((q) => !seenSet.has(q.id)));
    const seen = shuffle(pool.filter((q) => seenSet.has(q.id)));
    const candidates = [...unseen, ...seen];

    // Essaie d'équilibrer les zones du livre pour ne pas concentrer les questions
    // sur un seul chapitre.
    candidates.sort((a, b) => (usedZones.get(a.chapterZone) || 0) - (usedZones.get(b.chapterZone) || 0));

    const picked = [];
    for (const q of candidates) {
      if (picked.length >= count) break;
      if (selected.find((s) => s.id === q.id)) continue;
      picked.push(q);
      usedZones.set(q.chapterZone, (usedZones.get(q.chapterZone) || 0) + 1);
    }
    return picked;
  }

  for (const type of Object.keys(mix)) {
    const pool = byType[type] || [];
    const picked = pickFromPool(pool, mix[type]);
    selected.push(...picked);
  }

  // Si un type n'a pas assez de questions disponibles, on complète avec le reste de la banque
  if (selected.length < totalQuestions) {
    const remainingPool = active.filter((q) => !selected.find((s) => s.id === q.id));
    const missing = totalQuestions - selected.length;
    selected.push(...pickFromPool(remainingPool, missing));
  }

  const finalSet = shuffle(selected).slice(0, totalQuestions);

  // Mélange l'ordre des propositions de réponse pour chaque question,
  // en conservant la correspondance avec le bon index.
  return finalSet.map((q) => {
    const order = shuffle(q.choices.map((_, idx) => idx));
    const shuffledChoices = order.map((idx) => q.choices[idx]);
    const newCorrectIndex = order.indexOf(q.correctIndex);
    return {
      questionId: q.id,
      chapterZone: q.chapterZone,
      difficulty: q.difficulty,
      type: q.type,
      statement: q.statement,
      choices: shuffledChoices,
      correctIndex: newCorrectIndex, // reste côté serveur uniquement, jamais envoyé tel quel à l'enfant avant la fin
      explanation: q.explanation,
    };
  });
}

module.exports = { generateQuiz, shuffle };
