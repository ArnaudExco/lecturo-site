# Lecturo — Site de validation de lecture (Le Petit Prince)

Site fonctionnel : un parent attribue un quiz de 20 questions sur *Le Petit Prince* à son
enfant, chaque tentative est générée dynamiquement et intégralement archivée, la
récompense n'est débloquée qu'à partir de 16/20.

**Architecture production** : PostgreSQL persistant (Neon, gratuit et permanent) +
authentification par cookie JWT signé (survit aux redémarrages serveur — important sur
un hébergement gratuit qui redémarre après chaque période d'inactivité).

## 1. Déploiement en production (Render + Neon, gratuit)

### Étape 1 — Créer la base de données (Neon)

1. Va sur https://neon.tech et crée un compte gratuit
2. Crée un nouveau projet (ex: "lecturo")
3. Dans le dashboard du projet, copie la **chaîne de connexion** (Connection string),
   qui ressemble à :
   `postgres://user:password@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`

### Étape 2 — Générer une clé secrète

En local ou dans n'importe quel terminal :
```bash
openssl rand -hex 32
```
Copie le résultat (une longue chaîne de caractères), tu en auras besoin à l'étape suivante.

### Étape 3 — Configurer les variables d'environnement sur Render

Dans le dashboard Render → ton service → onglet **Environment** :

| Clé | Valeur |
|---|---|
| `DATABASE_URL` | la chaîne de connexion copiée depuis Neon |
| `JWT_SECRET` | la clé générée à l'étape 2 |
| `NODE_ENV` | `production` |

### Étape 4 — Déployer

```bash
git add -A
git commit -m "Migration production : PostgreSQL + authentification JWT"
git push
```

Render redéploie automatiquement. Au premier démarrage, le serveur crée tout seul les
tables nécessaires et initialise le contenu de référence (livres, banque de 100
questions, catalogue de récompenses) — **sans aucun compte de démonstration**.

### Étape 5 — Créer le vrai compte parent

Va sur ton site en ligne → **Créer un compte famille** → crée ton propre compte avec ton
email, ton mot de passe, et un code PIN familial de ton choix. C'est ce compte (et lui
seul) qui donnera accès à l'espace parent.

## 2. Développement local

Prérequis : Node.js ≥ 18, une base PostgreSQL accessible (Neon fonctionne aussi très bien
en local — pas besoin d'installer Postgres sur ta machine).

```bash
cd backend
npm install
cp ../.env.example .env   # puis remplis DATABASE_URL et JWT_SECRET dans .env
npm run dev
```

Puis ouvrir **http://localhost:4000**.

### Compte de démonstration (local uniquement, jamais en production)

```bash
npm run seed-demo
```
Crée un compte parent `demo@lecturo.fr` / `demo1234`, code PIN `1234`, avec un enfant
"Léa" et un défi déjà attribué sur *Le Petit Prince*. Pratique pour tester rapidement,
mais ce script ne doit **jamais** être lancé en production (identifiants publics connus).

## 3. Ce qui a changé par rapport à la version MVP initiale

- **Stockage** : migration du fichier JSON local vers PostgreSQL (persistance réelle,
  gratuite et permanente via Neon — contrairement à la base Postgres gratuite de Render,
  qui expire après 30 jours).
- **Authentification** : remplacement des sessions en mémoire (`express-session`) par des
  cookies JWT signés, stateless. Conséquence directe : les redémarrages du serveur
  (fréquents sur le plan gratuit Render, qui se met en veille après 15 min d'inactivité)
  ne déconnectent plus personne.
- **Sécurité** : suppression du compte de démonstration public de la base de production ;
  secrets (`JWT_SECRET`, `DATABASE_URL`) désormais en variables d'environnement, jamais
  dans le code.
- Toute la logique métier (génération des quiz, correction côté serveur, archivage
  immuable des tentatives, gestion des défis/récompenses) est inchangée et a été
  re-testée intégralement après la migration, y compris un test de redémarrage brutal du
  serveur pour valider la persistance réelle des données.

## 4. Limites connues du plan gratuit Render

- Le service se met en veille après ~15 min d'inactivité ; la première visite après une
  pause prend 30-60 secondes à charger (le temps que le serveur redémarre). Les données
  et les connexions restent intactes grâce à la migration Postgres/JWT — seul le temps de
  chargement est affecté.
- Si ce délai devient gênant à l'usage, il suffit de passer le service Render en plan
  payant (~7$/mois) pour l'éliminer complètement — aucun changement de code nécessaire.

## 5. Prochaines étapes recommandées

1. **Niveau 2 de validation** (réponse rédigée analysée par IA), prévu dans la vision
   initiale mais pas encore implémenté.
2. **Sauvegardes** : Neon conserve un historique court, mais un export périodique de la
   base (`pg_dump`) est recommandé une fois le site utilisé en continu.
3. **Domaine personnalisé** si besoin plus tard (actuellement sur `*.onrender.com`).
4. **Tests automatisés** pour figer le comportement du moteur de quiz avant toute
   évolution future.
5. Étendre la bibliothèque au-delà du Petit Prince (le moteur est déjà générique par
   `bookId`).

## 6. Structure du projet

```
lecturo-site/
├── backend/
│   ├── server.js                 # API Express (auth JWT, parent, enfant)
│   ├── seed.js                   # contenu de référence (prod) + démo (dev)
│   ├── seed-demo.js              # lance le compte de démo (LOCAL UNIQUEMENT)
│   ├── lib/
│   │   ├── db.js                 # persistance PostgreSQL
│   │   └── quizEngine.js         # génération dynamique des quiz
│   └── data/
│       └── questions_petit_prince.js   # banque de 100 questions
├── .env.example                  # variables d'environnement requises
└── public/                       # frontend statique (HTML/CSS/JS vanilla)
    ├── index.html / choose-child.html
    ├── login-parent.html / register-parent.html
    ├── parent.html + js/parent.js
    ├── child.html + js/child.js
    └── css/style.css
```
