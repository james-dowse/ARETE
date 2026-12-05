# Plan de chantiers — issu de l'audit du 5 décembre 2026

Ce document est écrit pour être exécuté **lot par lot, par un modèle moins
capable que celui qui l'a rédigé**. Il dit donc quoi faire, dans quels fichiers,
quels pièges éviter et comment prouver que c'est fini. Ne pas improviser hors de
ce cadre : en cas de doute, s'arrêter et demander à l'utilisateur.

Lire `AGENTS.md` en entier avant de commencer. Ce plan ne le remplace pas.

---

## 0. Règles valables pour tous les lots

### Un lot = une session = un déploiement
Ne jamais enchaîner deux lots dans le même déploiement. Si un lot est trop gros,
le couper en deux déploiements, jamais l'inverse.

### Avant de toucher au code
```bash
git fetch origin
```
```bash
git status --short
```
Si la branche locale est en retard sur `origin/main`, faire
`git merge --ff-only origin/main` **avant** toute modification. D'autres sessions
poussent sur `main` ; travailler sur un dépôt périmé a déjà coûté une fusion à
sept conflits.

### Vérifier avant de déployer — les trois commandes, dans cet ordre
```bash
node --stack-size=8000 node_modules/typescript/lib/tsc.js --noEmit; echo "TYPES: $?"
```
```bash
npx vitest run; echo "TESTS: $?"
```
```bash
npm run deploy -- "message sans accents ni apostrophes"
```
- `npx tsc` **déborde la pile** sur ce schéma Prisma : toujours la forme longue.
- **Ne jamais mettre `| tail` derrière une commande dont on lit le code de
  sortie** : on lirait celui de `tail`. Rediriger vers un fichier, puis
  `echo $?`, puis lire le fichier.
- Le déploiement passe **uniquement** par `npm run deploy`. Jamais de
  `git push` seul, jamais de `vercel deploy`.
- Le script committe **tout** l'arbre de travail : ne rien modifier pendant
  qu'il tourne, et ne laisser aucun fichier de brouillon dans le dépôt (les
  scripts jetables vont dans `.claude/tmp/`, qui est ignoré par git).

### Tester en local, jamais en production
```bash
npm run dev:local
```
Port 3051, base `prisma/dev.db`. **`npm run dev` parle à la base de production :
ne jamais l'utiliser.** Pour rafraîchir la base locale depuis la production
(lecture seule côté production) :
```bash
npm run db:from-prod
```
Arrêter le serveur local avant, il verrouille le fichier. Après une migration
nouvelle : `npm run db:sync-local`.

### Migrations
Elles sont jouées **automatiquement au build de production**
(`scripts/migrate-on-build.mjs`). Écrire le fichier dans
`prisma/migrations/<AAAAMMJJHHMMSS>_<nom>/migration.sql`, mettre à jour
`prisma/schema.prisma`, et c'est tout. Ne pas lancer `apply-migration.mjs`.
Ne jamais écrire en base de production par un script.

### Pièges de ce dépôt, tous déjà rencontrés
1. **Fins de ligne mêlées** (CRLF et LF selon les fichiers). Un remplacement
   multi-lignes par script doit détecter la fin de ligne du fichier. L'outil
   d'édition s'en charge seul : le préférer.
2. **Un composant défini dans le corps d'un autre composant** est recréé à
   chaque rendu : React démonte son sous-arbre. Fatal pour une cible de
   glisser-déposer ou un champ de saisie. Écrire une fonction de rendu
   (`const zone = (pos) => <div…/>`), pas un composant.
3. **`??` avale `null`.** `movementBlock[id] ?? orig.blockId` fait retomber un
   détachement explicite (`null`) sur l'ancienne valeur. Tester avec `in`.
4. **Le serveur de dev sert parfois une erreur de compilation périmée**
   (compilée pendant une édition). Si `tsc` est propre et que la page plante,
   redémarrer le serveur avant de chercher un bug.
5. **Le texte affiché en capitales par CSS** (`text-transform: uppercase`) sort
   en capitales de `innerText`. Un test qui cherche « Dropset » ne trouvera pas
   « DROPSET ».
6. **Le glisser-déposer HTML5 ne marche pas au doigt.** Toute action de glisser
   doit avoir un équivalent cliquable (flèches).
7. **Toute liste de champs écrite à la main oublie le champ suivant.** Après
   avoir ajouté une colonne, chercher tous les endroits qui énumèrent ses
   voisines : `grep -rn "superset" app lib` donne la liste pour un bloc.

### Charte (résumé de `AGENTS.md`)
- **Terracotta** (`--accent`, `--crimson`) : l'action. Une seule action primaire
  par écran.
- **Or** (`--gold`) : la marque et la progression. Jamais un bouton, jamais une
  étiquette de structure.
- **Mousse** (`--green`) : l'accompli.
- Tailles, rayons, espacements : les variables `--fs-*`, `--r-*`, `--sp-*`.
  Ne pas ajouter de nouveaux nombres en dur.
- Vérifier chaque écran touché en **thème sombre et clair**, et en **375 px**.

### Compte rendu de fin de lot
Court : ce qui a changé pour l'utilisateur, ce qui a été vérifié et comment, ce
qui ne l'a pas été. Donner le commit. Ne pas annoncer « vérifié » ce qui n'a été
que raisonné.

---

## Ordre recommandé

| Lot | Chantier | Taille | Dépend de |
|---|---|---|---|
| A | Onglet « Plus » sur mobile | petit | — |
| B | Fiche de séance compacte sur mobile | petit | — |
| C | Progression des charges | moyen | — |
| D | Syllabus allégé | petit | — |
| E | Liste allégée, éditeur à la demande | moyen | — |
| F | Tests de la sauvegarde et du moteur | moyen | à faire avant tout nouveau travail sur l'éditeur |
| G | Séances de la semaine hors ligne | moyen | — |
| H | Tailles et couleurs en variables | long, par étapes | — |

A, B, C d'abord. F avant de retoucher l'éditeur ou l'écran de séance.

---

## Lot A — Onglet « Plus » sur mobile

**Constat.** Sous 768 px la barre latérale est masquée
(`.app-sidebar-desktop { display: none }` dans `app/globals.css`) et
`components/MobileTabBar.tsx` n'a que cinq entrées. Progression, Notifications,
la recherche globale et l'Admin ne sont atteignables depuis aucun lien sur
téléphone.

**À faire.**
1. Dans `components/MobileTabBar.tsx`, remplacer l'onglet « Syllabus » par un
   onglet **« Plus »** (icône `Menu` ou `MoreHorizontal` de lucide-react).
   Garder **cinq** entrées : le commentaire du fichier explique pourquoi.
2. « Plus » ouvre un panneau qui monte du bas (feuille), pas une nouvelle page.
   Il liste, dans cet ordre : Syllabus, Progression, Ressources, Mon profil,
   puis — seulement si l'utilisateur est admin — Mouvements, Utilisateurs,
   Contenus, Programmes.
3. Savoir si l'utilisateur est admin : `components/Sidebar.tsx` le sait déjà
   (il lit `/api/me`). Reprendre exactement la même source ; ne pas créer une
   seconde règle.
4. L'onglet « Plus » est marqué actif quand la page courante est l'une de
   celles du panneau.
5. Fermeture : appui sur le fond, touche Échap, et à chaque navigation.

**Hors périmètre.** Notifications et recherche globale sur mobile : ce sont des
composants de la barre latérale, plus délicats à extraire. Les noter comme
restant à faire dans le compte rendu, ne pas les bricoler.

**Pièges.** Le panneau doit passer au-dessus de la barre (`z-index` supérieur à
60) et respecter `env(safe-area-inset-bottom)`. Cibles tactiles d'au moins 44 px.

**Fini quand.** En 375 px, depuis le tableau de bord, on atteint Progression en
deux appuis ; un compte non admin ne voit aucune entrée d'administration ; les
deux thèmes sont lisibles.

**Message de déploiement.** `Mobile : onglet Plus donnant acces a Progression, Ressources, Profil et Admin`

---

## Lot B — Fiche de séance compacte sur mobile

**Constat.** Sur 375 px, le premier bloc de « Batman Day » commence à 1 111 px,
soit 1,4 écran. Avant lui : boutons d'action, rangée de versions, trois tuiles,
neuf pastilles de type, image de couverture, description.

**À faire**, dans `app/(app)/workouts/[id]/WorkoutDetailClient.tsx`, **mode
lecture uniquement** (ne pas toucher au mode édition) :
1. Mesurer d'abord. Dans la console du navigateur, en 375 px :
   position du premier élément dont le texte est `BLOC 1`. Noter la valeur.
2. Sous 768 px : les trois tuiles (mouvements, types, durée) deviennent **une
   seule ligne de texte** sous le titre, du type « 27 mouvements · 8 types ·
   ~1h10 ».
3. Sous 768 px : les pastilles de type sont **repliées** derrière un bouton
   « 8 types » qui les déplie. Reprendre le principe de
   `components/FilterPanel.tsx`.
4. Sous 768 px : l'image de couverture et la description passent **après** la
   liste des blocs, ou la description est tronquée à deux lignes avec « lire la
   suite ». Choisir l'un des deux, le dire dans le compte rendu.
5. Ne rien changer au-dessus de 768 px.

**Pièges.** Les styles sont en ligne : il n'y a pas de media query possible dans
un `style={{}}`. Utiliser une classe CSS dans `app/globals.css` (il en existe
déjà, par exemple `.mobile-tab-bar`) ou le hook de largeur déjà présent dans le
projet s'il y en a un (chercher `matchMedia`). Ne pas lire `window.innerWidth`
pendant le rendu : différence d'hydratation.

**Fini quand.** Le premier bloc commence à moins de 700 px en 375 × 812 ; la
version bureau est inchangée (comparer une capture avant/après) ; « Démarrer »
reste le seul bouton terracotta.

**Message.** `Fiche de seance : en-tete compact sur mobile, le premier bloc dans le premier ecran`

---

## Lot C — Progression des charges

**Constat.** Chaque séance terminée écrit des lignes `SessionSet` (mouvement,
numéro de série, répétitions, charge). `app/(app)/progression/page.tsx` ne lit
aucune de ces lignes : la page ne compte que des séances.

**Données disponibles.** `SessionSet` : `sessionId`, `movementId` (sans clé
étrangère, c'est voulu), `setNumber`, `reps`, `weight`, `completed`.
`WorkoutSession` : `userId`, `doneAt`. La route
`app/api/workouts/[id]/last-performance/route.ts` montre déjà comment lire ces
lignes pour un utilisateur : s'en inspirer.

**À faire.**
1. Nouvelle section « Charges » dans la page Progression (composant serveur,
   comme le reste de la page).
2. Une requête : les `SessionSet` de l'utilisateur, charge non nulle, jointes à
   leur session pour la date. **Limiter** (`take`) et **sélectionner** les seuls
   champs utiles. La lancer dans le même `Promise.all` que les requêtes
   existantes de la page — voir la section Performance d'`AGENTS.md`.
3. Par mouvement : la meilleure charge de chaque séance, dans le temps.
   Afficher les mouvements ayant **au moins trois séances chargées**, triés par
   nombre de séances décroissant, dix au plus.
4. Pour chacun : nom, record (charge max et sa date), dernière charge, et une
   petite courbe. Faire la courbe en SVG à la main (`<polyline>`), **sans
   ajouter de bibliothèque de graphiques**.
5. Si aucun mouvement n'atteint trois séances chargées : une phrase qui le dit
   (« Renseigne tes charges pendant trois séances pour voir ta progression »),
   pas une section vide.

**Pièges.**
- Les noms de mouvements ne sont pas dans `SessionSet` : une seconde requête
  `movement.findMany({ where: { id: { in: [...] } } })`, pas une requête par
  mouvement.
- Les mouvements au poids du corps ont `weight = null` : ils sont exclus de
  cette section, c'est normal. Ne pas inventer de charge.
- Dans un bloc enchaîné, plusieurs lignes d'une même séance portent le même
  mouvement : prendre le **maximum** de la séance, pas la somme.
- L'or est la couleur de la progression : la courbe et le record peuvent être
  en `--gold`. C'est l'usage prévu par la charte.

**Fini quand.** Avec la base locale rafraîchie depuis la production, la section
affiche des mouvements réels dont le record correspond au maximum trouvé en base
par une requête de contrôle écrite à part ; la page reste rapide (pas de requête
dans une boucle).

**Message.** `Progression : charges par mouvement, record et courbe`

---

## Lot D — Syllabus allégé

**Constat.** `app/(app)/library/page.tsx` rend les 376 mouvements d'un coup :
6 283 nœuds, 287 images, 31 752 px de haut. Les groupes sont déjà repliables
(`collapsedGroups`) et les vignettes ont déjà `loading="lazy"`.

**À faire.**
1. Sans recherche ni filtre actif : les groupes sont **repliés par défaut**,
   sauf le premier. Un groupe replié ne rend aucune ligne (c'est déjà le cas du
   rendu conditionnel : vérifier).
2. Dès qu'une recherche ou un filtre est actif : tous les groupes qui ont des
   résultats sont dépliés.
3. « Tout déplier » reste disponible.
4. Dans tout le dépôt, ajouter `loading="lazy" decoding="async"` aux `<img>` qui
   ne l'ont pas (10 sur 20), **sauf** les images visibles dès l'ouverture d'une
   page (couverture en tête de fiche, avatar de l'en-tête).

**Fini quand.** À l'ouverture du Syllabus, moins de 1 500 nœuds
(`document.querySelectorAll('*').length`) ; la recherche « pullup » montre tous
les résultats sans avoir à déplier quoi que ce soit.

**Message.** `Syllabus : groupes replies par defaut, images differees`

---

## Lot E — Liste allégée, éditeur à la demande

Deux parties indépendantes. **Deux déploiements.**

### E1 — La liste « Mes séances »
**Constat.** `/api/workouts?filter=mine` renvoie 115 Ko pour 31 séances : tous
les mouvements de chaque séance, pour l'aperçu des cartes.

**À faire.** Regarder ce que `app/(app)/workouts/WorkoutsTabs.tsx` lit
réellement dans `movements` pour une carte (noms affichés, vignette de
couverture, durée estimée, difficulté). Réduire `WORKOUT_SELECT`
(`lib/workout-select.ts`) à ces seuls champs. **Ne pas** limiter le nombre de
mouvements renvoyés si la durée estimée ou la difficulté en dépendent : elles
deviendraient fausses.

**Piège.** `WORKOUT_SELECT` sert à plusieurs routes et pages. Chercher tous ses
usages (`grep -rn WORKOUT_SELECT app lib`) et vérifier chacun. Un champ retiré
à tort ne provoque aucune erreur : juste un affichage vide.

**Fini quand.** La réponse pèse sensiblement moins (noter avant/après) et les
cartes, la durée et la difficulté affichées sont identiques à avant sur cinq
séances comparées une à une.

### E2 — L'éditeur chargé à la demande
**Constat.** Aucun `next/dynamic` dans le projet. Ouvrir une séance en lecture
charge aussi `RichEditor`, `LibraryPicker`, `CutModal`, `CombineModal`,
`MovementModal`.

**À faire.** Lire d'abord le guide dans `node_modules/next/dist/docs/` sur le
chargement différé (cette version de Next a des changements cassants, voir
`AGENTS.md`). Passer en import dynamique les composants qui ne s'affichent que
sur action : `CutModal`, `CombineModal`, `LibraryPicker`, `RichEditor`.

**Piège.** `RichEditor` est rendu dans `parts.tsx` (en-tête de bloc en édition).
Un import dynamique affiche un vide pendant le chargement : prévoir un
remplaçant de même hauteur, sinon la page saute.

**Fini quand.** Chaque fenêtre s'ouvre toujours ; le mode édition fonctionne ;
aucune erreur en console.

**Messages.** `Liste des seances : reponse allegee` puis
`Fiche de seance : editeur et fenetres charges a la demande`

---

## Lot F — Tests de la sauvegarde et du moteur

**Constat.** Quatre fichiers de test, tous dans `lib/`. Rien ne couvre la
sauvegarde de l'éditeur, où les rangs des mouvements se sont corrompus
(doublons, blocs entrelacés). Trois fichiers dépassent 1 600 lignes.

**Principe.** Ne pas « refactorer » ces fichiers. **Extraire des fonctions
pures**, une à la fois, sans changer le comportement, et les tester. Modèle à
suivre : `lib/session-steps.ts` et son test, extraits de l'écran de séance.

**À faire, dans cet ordre, un déploiement par extraction.**
1. `lib/workout-order.ts` : le calcul des rangs finaux fait dans `handleSave`
   de `WorkoutDetailClient.tsx` (chercher `rangsFinaux`). Entrée : blocs
   ordonnés, mouvements par bloc. Sortie : rang par identifiant. Tests : aucun
   doublon ; les mouvements d'un bloc sont contigus ; les hors-bloc en dernier ;
   un bloc vide ne décale rien.
2. Même fichier : la règle de section d'un bloc déplacé (chercher
   `sectionCible` dans `deplacerBloc`). Tests : entrée dans une section, sortie
   vers le haut, bloc reposé à sa place (rien ne change).
3. `lib/session-undo.ts` : le calcul de `handleUndo` pour un bloc enchaîné dans
   `active/page.tsx` (chercher `entame`). Tests : tour entamé, tour tout juste
   bouclé, bloc fini.

**Pièges.** Ces fonctions lisent aujourd'hui l'état React par fermeture. La
version extraite reçoit tout en paramètres. Vérifier à l'écran après chaque
extraction : une extraction qui change le comportement est un bug, pas un
progrès.

**Fini quand.** Les nouveaux tests passent, le total de tests augmente, et le
parcours manuel (ajouter un mouvement, le glisser, sauvegarder, vérifier
l'ordre en base locale) donne le même résultat qu'avant.

**Message.** `Tests : calcul des rangs extrait et couvert` (adapter à chaque
extraction)

---

## Lot G — Séances de la semaine hors ligne

**Constat.** `public/sw.js` ne met en cache d'avance que `/generator` et
`/offline`. Une séance jamais ouverte n'est pas disponible sans réseau.

**À faire.**
1. Lire `public/sw.js` en entier : les stratégies y sont commentées, les
   respecter.
2. Quand l'application est ouverte avec du réseau, précharger les séances du
   planning de la semaine en cours : pour chacune, la page de séance active et
   `/api/workouts/<id>`. Le faire depuis le client (un `fetch` suffit : le
   service worker met déjà ces réponses en cache au passage), pas en
   élargissant la liste `SHELL`.
3. Le déclencher une fois par ouverture, après le chargement, sans bloquer
   l'affichage.
4. **Incrémenter le nom du cache** (`arete-v3` → `arete-v4`) si la stratégie du
   service worker change. Le commentaire en tête de fichier explique pourquoi.

**Pièges.** Ne pas précharger toute la bibliothèque. Ne pas précharger sur une
connexion économe (`navigator.connection?.saveData`). Tester le hors-ligne dans
les outils du navigateur, onglet Réseau, mode « Hors connexion » — pas en
coupant le serveur local.

**Fini quand.** Séance planifiée aujourd'hui, jamais ouverte : application
chargée avec réseau, puis réseau coupé, la séance se lance et se déroule.

**Message.** `Hors ligne : les seances de la semaine sont prechargees`

---

## Lot H — Tailles et couleurs en variables

**Constat.** 768 tailles de police et 318 couleurs écrites en dur dans les
`.tsx`, alors qu'`AGENTS.md` demande les variables.

**Principe.** Ce lot est long et sans gain visible : le faire **un fichier à la
fois**, un déploiement par fichier, en commençant par les plus consultés
(`dashboard/page.tsx`, puis `WorkoutsTabs.tsx`). Ne jamais lancer un
remplacement global par script sur tout le dépôt.

**À faire, par fichier.**
1. Lister les tailles : `grep -noE "fontSize: [0-9]+" <fichier>`.
2. Lire dans `app/globals.css` les variables `--fs-*` et leur rôle. Remplacer
   chaque nombre par la variable dont **le rôle** correspond, pas seulement la
   valeur la plus proche.
3. Une taille sans variable correspondante reste en dur, et est notée dans le
   compte rendu. Ne pas créer de variable sans l'accord de l'utilisateur.
4. Capture avant/après en 375 px et en bureau, dans les deux thèmes.

**Fini quand.** L'écran est visuellement identique à avant, à un pixel près sur
les tailles arrondies, et le nombre de tailles en dur du fichier a baissé.

**Message.** `Charte : tailles en variables sur <nom de l ecran>`

---

## Ce que ce plan ne couvre pas

- Notifications et recherche globale sur mobile (voir lot A).
- Charges prescrites dans un dropset (80 → 60 → 45 kg) : l'écran de séance n'a
  aucune surface pour les saisir pendant une descente. Chantier à part, à
  concevoir avec l'utilisateur.
- Le nettoyage global des rangs de mouvements en production : inutile depuis
  que la sauvegarde écrit les rangs explicitement et que l'écran de séance trie
  par bloc. Ne pas le faire sans demande explicite.
