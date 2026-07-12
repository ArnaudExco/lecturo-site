// Génère backend/data/db.json avec des données de démonstration :
// - 1 famille / 1 parent / 1 enfant
// - Le Petit Prince + banque de 100 questions
// - bibliothèque de récompenses
// - 1 défi actif déjà attribué à l'enfant de démo
const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { v4: uuidv4 } = require("uuid");
const { questions } = require("./data/questions_petit_prince.js");

const DB_PATH = path.join(__dirname, "data", "db.json");

const familyId = "fam-demo";
const parentEmail = "demo@lecturo.fr";
const parentPassword = "demo1234";
const familyPin = "1234";
const childId = "child-lea";
const bookId = "petit-prince";
const rewardCatalogWebtoon = "reward-cat-webtoon";
const rewardCatalog20e = "reward-cat-20e";
const rewardInstanceId = "reward-lea-petit-prince";
const challengeId = "challenge-lea-petit-prince";

const db = {
  meta: { version: 1, seededAt: new Date().toISOString() },

  families: [
    {
      id: familyId,
      name: "Famille Demo",
      parentEmail,
      // mot de passe de démo : demo1234
      passwordHash: bcrypt.hashSync(parentPassword, 10),
      pin: familyPin,
      createdAt: new Date().toISOString(),
    },
  ],

  children: [
    {
      id: childId,
      familyId,
      name: "Léa",
      age: 12,
      avatar: "🦊",
      createdAt: new Date().toISOString(),
    },
  ],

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

  // Banque de questions (voir data/questions_petit_prince.js pour l'édition)
  questions: questions,

  // Catalogue de récompenses "types", réutilisables par toutes les familles
  rewardsCatalog: [
    { id: rewardCatalogWebtoon, title: "1 mois d'abonnement Webtoon", type: "abonnement", suggestedValue: null, imageUrl: "/img/rewards/webtoon.svg" },
    { id: rewardCatalog20e, title: "20 €", type: "argent", suggestedValue: 20, imageUrl: "/img/rewards/argent.svg" },
    { id: "reward-cat-10e", title: "10 €", type: "argent", suggestedValue: 10, imageUrl: "/img/rewards/argent.svg" },
    { id: "reward-cat-livre", title: "Un livre au choix", type: "cadeau", suggestedValue: null, imageUrl: "/img/rewards/livre.svg" },
    { id: "reward-cat-cinema", title: "Une sortie cinéma", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/cinema.svg" },
    { id: "reward-cat-resto", title: "Un restaurant choisi par l'enfant", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/resto.svg" },
    { id: "reward-cat-sport", title: "Une activité sportive", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/sport.svg" },
    { id: "reward-cat-pyjama", title: "Une soirée pyjama", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/pyjama.svg" },
    { id: "reward-cat-ecran", title: "1 heure de temps d'écran supplémentaire", type: "temps_ecran", suggestedValue: 60, imageUrl: "/img/rewards/ecran.svg" },
    { id: "reward-cat-parent-enfant", title: "Une sortie parent-enfant", type: "sortie", suggestedValue: null, imageUrl: "/img/rewards/parent-enfant.svg" },
  ],

  // Récompenses concrètes créées par une famille pour un défi précis
  rewards: [
    {
      id: rewardInstanceId,
      familyId,
      catalogId: rewardCatalogWebtoon,
      title: "1 mois d'abonnement Webtoon",
      type: "abonnement",
      value: null,
      imageUrl: "/img/rewards/webtoon.svg",
      conditions: "Débloqué si Léa obtient au moins 16/20 au quiz sur Le Petit Prince avant la date limite.",
      status: "prevue", // prevue | verrouillee | debloquee | remise | annulee | remplacee
      createdAt: new Date().toISOString(),
    },
  ],

  challenges: [
    {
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
      status: "actif", // actif | reussi | echoue | expire | archive
      createdAt: new Date().toISOString(),
    },
  ],

  quiz_attempts: [],

  activity_logs: [],
};

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf-8");

console.log("Base de données de démo créée :", DB_PATH);
console.log("");
console.log("Identifiants de démonstration :");
console.log("  Parent  -> email:", parentEmail, " mot de passe:", parentPassword);
console.log("  Famille -> code PIN:", familyPin);
console.log("  Enfant  -> Léa (choisir son profil après le code PIN)");
