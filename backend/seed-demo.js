// À usage LOCAL UNIQUEMENT (jamais en production : identifiants publics).
// Ajoute un compte parent + enfant de démonstration à la base déjà initialisée.
//
// Usage : node seed-demo.js  (après avoir démarré le serveur au moins une fois,
// ou après avoir lancé `node -e "require('./seed').seedContentIfEmpty()"`)
const { seedDemoFamily } = require("./seed");

seedDemoFamily()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Erreur lors de la création du compte de démo :", err);
    process.exit(1);
  });
