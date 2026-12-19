<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Déploiement

Pour mettre en production, utilise **toujours** :

```bash
npm run deploy -- "décris le changement"
```

Ne déploie pas à la main (`git push` seul, `vercel deploy`, `curl` de vérification) : le script encadre les pièges connus de ce projet, et `curl` renvoie `HTTP 200` même quand un déploiement a échoué. Détails et dépannage : [DEPLOY.md](DEPLOY.md).

Serveur de dev local : `arete-dev`, port **3050**. Le dossier `ARETE-redesign-preview` est obsolète — ne pas s'en servir.

⚠️ **`npm run dev` parle à la base de PRODUCTION** : `.env.local` définit
`TURSO_DATABASE_URL`, donc tout ce qu'on fait en local (créer une séance, cocher
des séries, supprimer un mouvement) y est écrit pour de bon. Pour travailler sur
la base SQLite locale à la place :

```bash
npm run dev:local        # port 3051, base prisma/dev.db
npm run db:sync-local    # rejoue les migrations sur prisma/dev.db
```

# Migrations

`npm run deploy` ne joue **pas** les migrations : le schéma est appliqué à la
main sur Turso. Pour une migration écrite dans `prisma/migrations/<nom>/` :

```bash
node scripts/apply-migration.mjs <nom_du_dossier>
```

Le script exécute chaque instruction puis enregistre la migration dans
`_prisma_migrations`. Les instructions doivent être idempotentes
(`CREATE INDEX IF NOT EXISTS`, etc.) pour qu'un rejeu soit sans risque.

# Performance

Base Turso et fonctions Vercel sont **co-localisées en Irlande** (`eu-west-1` /
`dub1`, épinglé dans `vercel.json`). Un aller-retour base coûte quelques
millisecondes. **Ne pas déplacer l'un sans l'autre** : c'est leur écart
géographique qui rendait l'application lente (~260 ms par requête quand la base
était à Tokyo et le serveur à Washington).

Mesurer l'état courant à tout moment :

```bash
node scripts/perf/benchmark.mjs
```

Quelques réflexes qui comptent plus que le reste :

- Regrouper les requêtes indépendantes dans un même `Promise.all`. Les enchaîner
  multiplie la latence d'autant — c'était le défaut du tableau de bord.
- Ne pas relire à chaque requête des données quasi statiques (référentiels) :
  voir `lib/attributes-cache.ts`.
- **Ne jamais mettre `avatarUrl` dans une réponse de liste.** Les avatars sont
  stockés en base sous forme de data URI base64 (~50 Ko) : une liste de 22
  séances transportait 1 Mo de la même image répétée. Les listes renvoient
  `hasAvatar` (`lib/avatar-server.ts`) et le client charge l'image via
  `/api/users/[id]/avatar`, que le navigateur met en cache.
- Utiliser `WORKOUT_SELECT` (`lib/workout-select.ts`) pour toute liste de
  séances : `include: { movements: { include: { movement: true } } }` tire la
  description, l'image et la vidéo de chaque mouvement de chaque séance.
- **SQLite n'indexe pas les clés étrangères.** Toute nouvelle relation a besoin
  d'un `@@index` explicite, sinon chaque jointure — et chaque suppression en
  cascade — parcourt la table entière.
- Le référentiel est passé du serveur au client via `<AttributesSync initial>`
  (`app/(app)/layout.tsx`). L'appliquer seulement dans un effet provoquait une
  différence d'hydratation sur chaque page : React jetait tout le HTML serveur
  et re-rendait l'arbre côté client.

Historique et procédure de bascule : [MIGRATION-DB.md](MIGRATION-DB.md).

# Design

La charte **Titane** (`app/globals.css`, décembre 2026, surfaces reprises de
l'app RIDA) attribue un rôle à chaque teinte — et ce rôle prime sur le goût du
moment. Les noms de variables datent de l'ancienne palette Basalte et sont
gardés (ils sont lus dans des centaines de styles en ligne) : lis-les comme des
rôles, pas comme des teintes.

- **Orange** `#FF8A1F` (`--accent` / `--crimson`) : l'action, le maintenant.
  Démarrer, Nouveau, série suivante, onglet actif. Une seule action primaire par
  écran. Variante claire `--crimson-bright` (`#FFA858`) pour l'orange posé en
  TEXTE (libellés, eyebrows). **Le texte posé SUR l'orange est sombre** :
  `--on-accent` (`#2A1300`) — le blanc sur cet orange ne passe pas AA.
- **Blanc cassé** `#F4F4F5` (`--gold`) : la marque et la progression. Anneaux,
  séries, statistiques, durée estimée. Jamais un bouton d'action. Texte posé
  dessus : `--ink`.
- **Vert** `#5FD08A` (`--cypress-light` / `--green`) : l'accompli. Séance
  terminée, badge « Publié », séries validées. Texte posé dessus : `--ink`.
- Ambre `--orange` / `--dirty-*` : avertissements et modifications non
  enregistrées, distinct de l'orange d'action.

Surfaces (thème sombre, le défaut) : sol `--bg-canvas` `#1B1B1E` avec un grain
très léger (`--grain-desk`, première couche de fond, ne capte aucun clic) ;
barre latérale `#252528` ; **cartes** = `.card` / `.panel` / `.card-hero`,
dégradé `--card-surface` + grain `--grain-card` + ombre `--card-lift`
(`--card-lift-sm` pour les petites), **sans liseré** — elles se détachent par
le ton et l'ombre ; `--bg-card` (`#28282B`) est l'aplat des tuiles posées sur
le sol, des fenêtres et des pastilles ; `--bg-elevated` (`#19191B`) ce qui est
en CREUX dans une carte (champs, pistes) ; `--btn-2` / `--btn-2-hover` les
boutons secondaires ; `--border` `#3E3E42` les traits, `--track` les pistes.
Texte `#F4F4F5` / `#B9B9BE` / `#A6A6AC` — ne descends pas plus sombre que
`--text-dim`, il doit garder 4,5:1 sur le haut du dégradé de carte.
Rayons : contrôles 10px (`--r-sm`), cartes 16px (`--r-md`), pastilles 999px.
Polices : IBM Plex Sans (`--font-inter`, nom historique) pour le texte ; IBM
Plex Sans Condensed (`--font-display`) pour `h1`, `.r-h1`, `.display` et
`.r-stat-num` — les titres d'écran (`h1`, `.r-h1`) en CAPITALES.

Thème clair (`html[data-theme="light"]`) : gris neutres clairs, mêmes rôles ;
`--gold` devient quasi-noir, l'orange se dédouble (`#E86F00` en aplat,
`#B45309` en texte), `--ink` passe au clair. La barre latérale et la barre
d'onglets mobile restent sombres (classe `.surface-dark`, qui redéclare les
rôles en valeurs sombres — à utiliser pour toute surface toujours sombre, comme
le hero du tableau de bord).

Trois règles de mise en page qui reviennent :

- **Pas de mur de filtres.** Les pastilles de filtre sont repliées derrière
  `components/FilterPanel.tsx` ; seuls les filtres actifs restent visibles.
- **Une action primaire, le reste dans `components/OverflowMenu.tsx`.** Sept
  boutons de poids identique ne hiérarchisent rien et débordent sur 375 px.
- **Une liste doit se lire au coup d'œil.** Les cartouches de séance tirent une
  couverture de la vignette vidéo de leur premier mouvement (`withCover`,
  `lib/workout-select.ts`) plutôt que d'afficher toutes le même logo.

Tailles de police, rayons et espacements : utiliser les variables
(`--fs-*`, `--r-*`, `--sp-*`) et non des nombres. L'application en comptait plus
de 850 posés à la main, avec dix tailles pour quatre rôles réels.

## Le logotype

La marque s’écrit **ἀρετή** — classe `.brandmark`, jamais en dur. Trois
règles, dans cet ordre d’importance :

- **Bas de casse, toujours.** En capitales, ΑΡΕΤΗ est graphiquement
  identique à un « APETH » latin (le rhô est un P, l’êta un H) : le lecteur
  y voit une coquille, pas du grec. Seul le bas de casse se lit comme grec.
- **EB Garamond, sous-ensembles `greek` + `greek-ext` uniquement.** IBM Plex Sans
  et sa version condensée ne portent aucun glyphe grec ; sans cette police, le mot
  retombe sur une sérif système différente à chaque OS. L’esprit doux de ἀ
  (U+1F00) vit dans `greek-ext` : les deux sous-ensembles sont nécessaires,
  aucun autre ne l’est. Toute racine de rendu qui déclare son propre `<html>`
  — `app/(app)/workouts/[id]/print/layout.tsx` — doit redéclarer la police,
  sinon le PDF sort un carré vide à la place de l’alpha.
- **Le grec est le logotype, pas le vocabulaire.** Dans une phrase française
  (« un autre utilisateur ARETE »), dans un `alt`, dans le titre d’onglet et
  dans le manifeste PWA, on garde **ARETE** en latin : c’est ce que le système
  d’exploitation sait rendre et ce que l’utilisateur sait chercher.

## Le fil conducteur : la forge

ARETE se lit comme un atelier. Ce n’est pas une image plaquée : le tableau de
bord dit déjà « Forger », et la palette encode une thermodynamique — l’orange
la braise (ce qui est chaud, le maintenant), le blanc cassé le métal chauffé à
blanc (la marque, la progression), le vert la pièce trempée (l’accompli), le
titane l’enclume sur laquelle on travaille. La forge n’invente pas ces rôles : elle explique pourquoi
ils sont justes.

**La forge gouverne ce que l’application fait. Elle ne gouverne presque jamais ce
qu’elle appelle les choses.**

Légitime : la logique des températures, le rythme (la chauffe, la frappe, la
trempe, le repos sont des durées et des silences, pas des mots à afficher), la
trace (un mouvement travaillé cinquante fois ne se présente pas comme un
mouvement jamais essayé). Dans tous ces cas, personne ne dira jamais « tiens, une
forge » — et c’est le signe que ça marche.

Illégitime dès que l’utilisateur doit reconnaître la métaphore pour comprendre
l’interface. Pas de marteaux en icône, pas d’étincelles, pas de dégradé orange
décoratif, pas de « forger » employé comme verbe partout.

### Renommer : le test

Un mot nouveau se mérite quand il **dit quelque chose de plus** que l’ancien.
Jamais quand il recolore le même sens.

- « Bibliothèque » → « Syllabus » : retenu. Une bibliothèque est un stock passif,
  un syllabus un programme ordonné qu’on parcourt dans un but. Le mot neuf porte
  une information que l’ancien n’avait pas.
- « Mes séances » → « Mes ouvrages » : rejeté. Ne dit rien de plus, drape.
- « Terminer » → « Tremper » : rejeté. Transforme un bouton en devinette ;
  l’utilisateur doit traduire avant d’agir.

Second critère, pour trancher vite : distinguer **le mot qui nomme** du **mot qui
commente**. « Forger ta séance » tient debout, parce que forger est littéralement
ce qu’on fait — on lui donne sa forme. « Ton métal est chaud » en message d’état,
c’est l’application qui se regarde parler. Une application qui commente son
utilisateur vieillit en trois séances.
