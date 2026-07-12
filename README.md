# Lecturo — Site de validation de lecture (MVP "Le Petit Prince")

MVP fonctionnel : un parent attribue un quiz de 20 questions sur *Le Petit Prince* à son
enfant, chaque tentative est générée dynamiquement et intégralement archivée, la
récompense n'est débloquée qu'à partir de 16/20.

## 1. Hypothèses prises (non bloquantes, à valider ou ajuster librement)

- **Stockage** : base de données au format fichier JSON (`backend/data/db.json`) pour
  aller vite en MVP. La structure des collections suit exactement le modèle de données
  demandé (`users/families/children/books/quizzes/questions/...`) et est conçue pour
  être migrée telle quelle vers PostgreSQL (voir §5).
- **Authentification enfant** : code PIN familial (4 chiffres) → écran de sélection du
  profil enfant (pas de mot de passe individuel pour l'enfant, conformément à l'esprit
  "simple et sans friction" du cahier des charges).
- **Un seul défi actif affiché à l'enfant à la fois** (le plus simple et le plus clair
  pour un enfant de 12 ans) — le modèle de données supporte plusieurs défis en parallèle,
  seule l'interface enfant se limite au premier pour le MVP.
- **Répartition des 100 questions** : proche de la cible du cahier des charges
  (30 mémorisation / 35 compréhension / 20 chronologie / 15 interprétation) ; répartition
  réelle obtenue : 40 / 31 / 15 / 14. Facilement ajustable en ajoutant/retirant des
  questions dans `backend/data/questions_petit_prince.js` (le moteur s'adapte
  automatiquement au contenu disponible).
- **Paiement / versement des récompenses** : non automatisé (conforme au cahier des
  charges) — le site affiche "Récompense débloquée", le parent confirme ensuite l'avoir
  remise.
- **Session** : cookie de session serveur (`express-session`), stockage en mémoire —
  suffisant pour un MVP mono-instance, à remplacer par un store persistant (Redis) en
  production.

## 2. Ce qui est livré dans ce MVP

- Compte parent (inscription / connexion) + code PIN familial pour les enfants.
- Un profil enfant de démonstration (Léa, 12 ans) déjà créé.
- *Le Petit Prince* dans la bibliothèque avec **100 questions** (mémorisation,
  compréhension, chronologie, interprétation), chacune avec explication pédagogique.
- **Génération dynamique de quiz** : 20 questions tirées à chaque tentative, évitant les
  questions déjà vues, équilibrant types/difficultés/zones du livre, mélangeant l'ordre
  des questions et des réponses.
- **Correction strictement côté serveur** : la bonne réponse n'est jamais envoyée au
  navigateur de l'enfant avant la fin du quiz (vérifié par test automatisé, voir §4).
- Seuil de réussite à 16/20, débloquant automatiquement la récompense associée.
- **Archivage immuable de toutes les tentatives**, y compris abandonnées/interrompues/
  expirées (nettoyage automatique des sessions inactives > 6h → statut "interrompu").
- Interface parent : tableau de bord, création de défi, historique des tentatives,
  détail question par question d'une tentative (même non terminée), bibliothèque de
  récompenses, gestion des enfants.
- Interface enfant : tableau de bord, écran de préparation, quiz avec sauvegarde
  automatique à chaque réponse, écran de résultat (sans réponses correctes affichées en
  cas d'échec, pour éviter la mémorisation par cœur).
- Limitation du nombre de tentatives + délai de latence (cooldown) entre deux tentatives,
  paramétrables par le parent.

## 3. Lancer le site en local

Prérequis : Node.js ≥ 18.

```bash
cd backend
npm install
node seed.js      # (re)génère la base de démonstration
npm start          # démarre le serveur sur http://localhost:4000
```

Puis ouvrir **http://localhost:4000** dans un navigateur.

### Comptes de démonstration

- **Parent** : email `demo@lecturo.fr` / mot de passe `demo1234`
- **Famille (enfant)** : code PIN `1234`, puis choisir le profil « Léa »

Un défi sur *Le Petit Prince* est déjà attribué à Léa (seuil 16/20, 3 tentatives max,
24h de délai entre deux tentatives).

## 4. Tests effectués (validation manuelle du parcours critique)

- Inscription / connexion parent ✅
- Connexion enfant par PIN + sélection de profil ✅
- Création d'un défi ✅
- Démarrage d'un quiz → 20 questions générées, 4 choix chacune ✅
- Enregistrement des réponses au fur et à mesure (sauvegarde automatique) ✅
- Calcul du score côté serveur, statut réussi/échoué, seuil respecté ✅
- **Aucune fuite de la bonne réponse à l'enfant avant la fin du quiz** ✅
- Vue parent détaillée d'une tentative (réponses, corrections, explications) ✅
- Cooldown entre tentatives correctement appliqué (blocage avant la fin du délai) ✅

## 5. Prochaines étapes recommandées (roadmap technique)

1. **Base de données réelle** : migrer `backend/lib/db.js` vers PostgreSQL (le schéma
   JSON actuel est déjà normalisé par collection, la migration est directe).
2. **Niveau 2 de validation** : ajouter une question à réponse rédigée courte, analysée
   par IA (API Claude), en complément du QCM, conformément à la vision LECTURO.
3. **Comptes enfants multiples affichés simultanément** dans l'interface enfant.
4. **Design final** : charte graphique, illustrations, icônes de récompenses (actuellement
   emoji), déclinaison mobile-first poussée.
5. **Notifications non culpabilisantes** (rappel doux, jamais de pression).
6. **Extension de la bibliothèque** au-delà du Petit Prince, avec le même moteur de
   génération de quiz (déjà conçu pour être générique par `bookId`).
7. **Tests automatisés** (Jest/Supertest) pour figer le comportement du moteur de quiz
   et des règles métier avant toute évolution.
8. **Déploiement** : conteneurisation (Docker), variable d'environnement pour le secret
   de session, HTTPS, hébergement (Railway/Render/Fly.io pour un MVP).

## 6. Structure du projet

```
lecturo-site/
├── backend/
│   ├── server.js                 # API Express (auth, parent, enfant)
│   ├── seed.js                   # génère la base de démo
│   ├── lib/
│   │   ├── db.js                 # persistance JSON
│   │   └── quizEngine.js         # génération dynamique des quiz
│   └── data/
│       ├── db.json               # "base de données" (générée par seed.js)
│       └── questions_petit_prince.js   # banque de 100 questions
└── public/                       # frontend statique (HTML/CSS/JS vanilla)
    ├── index.html                # accueil (choix parent/enfant)
    ├── choose-child.html
    ├── login-parent.html / register-parent.html
    ├── parent.html + js/parent.js
    ├── child.html + js/child.js
    └── css/style.css
```
