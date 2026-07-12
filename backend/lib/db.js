// Persistance PostgreSQL : toute la "base" est stockée comme un unique blob JSONB
// (une seule ligne). Ce choix garde 100% de la logique métier existante (readDb/mutate
// exposent la même API qu'auparavant), tout en donnant une vraie persistance durable —
// contrairement au fichier local, qui disparaissait à chaque redéploiement sur Render.
//
// Migration vers un vrai schéma relationnel (une table par collection) recommandée
// si le projet grandit au-delà d'une poignée de familles (voir README, section roadmap).
const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  console.error("ERREUR FATALE : la variable d'environnement DATABASE_URL n'est pas définie.");
  console.error("Voir README.md section 'Déploiement en production' pour la configuration.");
  process.exit(1);
}

// On retire sslmode de la chaîne de connexion pour éviter toute ambiguïté avec la
// config `ssl` explicite ci-dessous (source du warning de dépréciation vu sur Render).
function stripSslMode(connectionString) {
  try {
    const url = new URL(connectionString);
    url.searchParams.delete("sslmode");
    return url.toString();
  } catch (e) {
    return connectionString; // format inattendu : on laisse tel quel plutôt que de casser le démarrage
  }
}

const pool = new Pool({
  connectionString: stripSslMode(process.env.DATABASE_URL),
  ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false },
});

async function ensureTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_state (
      id INT PRIMARY KEY DEFAULT 1,
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      CONSTRAINT single_row CHECK (id = 1)
    );
  `);
}

async function readDb() {
  const { rows } = await pool.query("SELECT data FROM app_state WHERE id = 1");
  if (rows.length === 0) return null;
  return rows[0].data;
}

async function writeDb(data) {
  await pool.query(
    `INSERT INTO app_state (id, data, updated_at) VALUES (1, $1, now())
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [JSON.stringify(data)]
  );
}

// Écriture séquentielle : chaque appel s'exécute après le précédent, mais un échec
// ne bloque jamais les écritures suivantes (voir historique : c'était un bug corrigé
// dans la version fichier, on garde le même garde-fou ici).
let writeQueue = Promise.resolve();
function mutate(fn) {
  const result = writeQueue.then(async () => {
    const data = await readDb();
    const value = await fn(data);
    await writeDb(data);
    return value;
  });
  writeQueue = result.catch(() => {});
  return result;
}

module.exports = { readDb, writeDb, mutate, ensureTable, pool };
