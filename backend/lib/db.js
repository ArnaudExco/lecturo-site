// Persistance simple par fichier JSON (suffisant pour le MVP).
// Migration facile vers PostgreSQL/MongoDB plus tard (voir README).
const fs = require("fs");
const path = require("path");

const DB_PATH = path.join(__dirname, "..", "data", "db.json");

function readDb() {
  const raw = fs.readFileSync(DB_PATH, "utf-8");
  return JSON.parse(raw);
}

function writeDb(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), "utf-8");
}

// Écriture séquentielle simple (suffisant pour un MVP mono-instance).
let writeQueue = Promise.resolve();
function mutate(fn) {
  // Chaque appel s'exécute après le précédent, MAIS un échec ne doit jamais
  // bloquer les écritures suivantes : sans ce garde-fou, une seule erreur
  // (même mineure) cassait silencieusement toutes les sauvegardes futures
  // pour le reste de la vie du process.
  const result = writeQueue.then(() => {
    const data = readDb();
    const value = fn(data);
    writeDb(data);
    return value;
  });
  writeQueue = result.catch(() => {}); // la file continue même si CET appel a échoué
  return result; // l'appelant voit bien l'échec réel de SON appel
}


module.exports = { readDb, writeDb, mutate, DB_PATH };
