// Ce module gère deux choses distinctes :
//
// 1. seedContentIfEmpty() — le contenu de référence (livres, banque de questions,
//    catalogue de récompenses). Toujours exécuté au démarrage si la base est vide.
//    Ne contient AUCUNE donnée personnelle : sûr à exécuter en production.
//
// 2. seedDemoFamily() — un compte parent + enfant de démonstration avec mot de passe
//    et code PIN connus publiquement. Utile en local pour tester rapidement, mais ne
//    doit JAMAIS être exécuté en production (identifiants publics = faille de sécurité).
//    Se lance uniquement via `node seed-demo.js`, jamais au démarrage du serveur.
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { questions } = require("./data/questions_petit_prince.js");
const { readDb, writeDb } = require("./lib/db");

const bookId = "petit-prince";

function buildContent() {
  return {
    meta: { version: 1, seededAt: new Date().toISOString() },
    families: [],
    children: [],
    books: [
      {
        id: bookId,
        title: "Le Petit Prince",
        author: "Antoine de Saint-Exupéry",
        coverUrl: "/img/covers/petit-prince.svg",
        ageRange: "9-13 ans",
        estimatedReadingTimeDays: 10,
        defaultQuizSize: 20,
        defaultPassThreshold: 16,
      },
    ],
    questions,
    rewardsCatalog: [
      { id: "reward-cat-webtoon", title: "1 mois d'abonnement Webtoon", type: "abonnement", suggestedValue: null, imageUrl: "/img/rewards/webtoon.svg" },
      { id: "reward-cat-20e", title: "20 €", type: "argent", suggestedValue: 20, imageUrl: "/img/rewards/argent.svg" },
      { id: "reward-cat-10e", title: "10 €", type: "argent", suggestedValue: 10, imageUrl: "/img/rewards/argent.svg" },
      { id: "reward-cat-livre", title: "Un livre au choix", type: "cadeau", suggestedValue: null, imageUrl: "/img/rewards/livre.svg" },
      { id: "reward-cat-cinema", title: "Une sortie cinéma", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/cinema.svg" },
      { id: "reward-cat-resto", title: "Un restaurant choisi par l'enfant", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/resto.svg" },
      { id: "reward-cat-sport", title: "Une activité sportive", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/sport.svg" },
      { id: "reward-cat-pyjama", title: "Une soirée pyjama", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/pyjama.svg" },
      { id: "reward-cat-ecran", title: "1 heure de temps d'écran supplémentaire", type: "temps_ecran", suggestedValue: 60, imageUrl: "/img/rewards/ecran.svg" },
      { id: "reward-cat-parent-enfant", title: "Une sortie parent-enfant", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/parent-enfant.svg" },
    ],
    rewards: [],
    challenges: [],
    quiz_attempts: [],
    activity_logs: [],
  };
}

async function seedContentIfEmpty() {
  const existing = await readDb();
  if (existing) {
    console.log("Base existante détectée, pas de ré-initialisation.");
    return;
  }
  console.log("Base vide : création du contenu de référence (livres, questions, catalogue)...");
  await writeDb(buildContent());
  console.log("Contenu de référence prêt.");
}

async function seedDemoFamily() {
  const data = (await readDb()) || buildContent();

  const familyId = "fam-demo";
  const parentEmail = "demo@lecturo.fr";
  const parentPassword = "demo1234";
  const familyPin = "1234";
  const childId = "child-lea";
  const rewardInstanceId = "reward-lea-petit-prince";
  const challengeId = "challenge-lea-petit-prince";

  data.families = data.families.filter((f) => f.id !== familyId);
  data.families.push({
    id: familyId,
    name: "Famille Demo",
    parentEmail,
    passwordHash: bcrypt.hashSync(parentPassword, 10),
    pin: familyPin,
    createdAt: new Date().toISOString(),
  });

  data.children = data.children.filter((c) => c.id !== childId);
  data.children.push({ id: childId, familyId, name: "Léa", age: 12, avatar: "🦊", createdAt: new Date().toISOString() });

  data.rewards = data.rewards.filter((r) => r.id !== rewardInstanceId);
  data.rewards.push({
    id: rewardInstanceId,
    familyId,
    catalogId: "reward-cat-webtoon",
    title: "1 mois d'abonnement Webtoon",
    type: "abonnement",
    value: null,
    imageUrl: "/img/rewards/webtoon.svg",
    conditions: "Débloqué si Léa obtient au moins 16/20 au quiz sur Le Petit Prince avant la date limite.",
    status: "prevue",
    createdAt: new Date().toISOString(),
  });

  data.challenges = data.challenges.filter((c) => c.id !== challengeId);
  data.challenges.push({
    id: challengeId,
    familyId,
    childId,
    bookId,
    totalQuestions: 20,
    passThreshold: 16,
    deadline: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
    maxAttempts: 3,
    cooldownHours: 24,
    rewardId: rewardInstanceId,
    status: "actif",
    createdAt: new Date().toISOString(),
  });

  await writeDb(data);
  console.log("Compte de démonstration créé/mis à jour :");
  console.log("  Parent  -> email:", parentEmail, " mot de passe:", parentPassword);
  console.log("  Famille -> code PIN:", familyPin);
  console.log("  Enfant  -> Léa");
}

module.exports = { seedContentIfEmpty, seedDemoFamily, buildContent };
