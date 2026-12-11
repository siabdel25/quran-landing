# TODO

Issu de la revue de code du 10/12/2026 (commit `6b57a30`). Sauf mention contraire, tout est dans `assets/js/app.js`. Chaque tâche indique la fonction ou le bloc concerné ; les numéros de ligne (entre parenthèses) correspondent au commit `6b57a30` et se décaleront au fil des corrections.

## Priorité 1 — bugs visibles par le lecteur

- [x] **Reprise de lecture animée** — `load()` (l. 210) et watcher de `BookView`. À l'ouverture, le livre feuillette de la page 1 jusqu'à la dernière page lue au lieu de l'ouvrir directement. `load()` fixe `store.page` et `store.ready` dans le même tick, et le watcher de `BookView` lance `start(t)` avec `cur = 0`. Corriger en positionnant `cur` sans animation au premier affichage.
- [x] **Apostrophe typographique dans la recherche** — `normChar` (l. 58). `normChar` renvoie tel quel tout caractère ≥ U+0600, y compris `’` (U+2019), donc la conversion de l'apostrophe ne s'exécute jamais. Sur iOS, « l’homme » ne trouve rien. Traiter la ponctuation avant le test de la plage arabe.
- [x] **Animation de page bloquée** — `BookView`, élément `.leaf` du gabarit / `onPage()` (l. 580). Deux pages tournées vite dans le même sens : le `.leaf` reste monté avec la même classe, l'animation CSS ne repart pas, et la page reste figée `FLIP_MS + 200` ms. Ajouter une `key` basée sur `flip.from`/`flip.to`.
- [x] **Thème sombre figé** — `watchEffect` qui enregistre `SETTINGS_KEY` (l. 352). Il enregistre `dark` dès la première visite, et le site cesse ensuite de suivre le thème du système. N'enregistrer `dark` qu'après un choix explicite de l'utilisateur.
- [x] **Recherche mixte arabe / latin** — `run()` de la recherche, test `this.lang === 'ar'` (l. 738). Un seul caractère arabe bascule la recherche en arabe seul (« الله mercy » ne donne rien), et les résultats arabes affichent toujours le français, même si le lecteur a choisi l'anglais. Respecter `store.translation`.

## Priorité 2 — marque-pages (à traiter ensemble, dans cet ordre)

1. [ ] **Pages invalides** — `clean()` dans `importData` (l. 317) et `restore()` (l. 343).
   - À l'import, toute entrée sans `page` valide reçoit 0, et n'importe quel entier ≥ 0 est accepté (`{page: 99999}` passe). Ces pages ne correspondent à aucune page du livre : on ne peut ni voir ni retirer ces marque-pages dans le livre.
   - `restore()` ne vérifie pas du tout `page` pour les marque-pages relus depuis localStorage.
   - Accepter seulement `0 ≤ page < store.pages.length` (ou recalculer la page à partir de la sourate et du verset), aux deux endroits. Les marque-pages étant restaurés avant le chargement des données, la vérification de `restore()` doit attendre `load()`.
2. [ ] **Doublons à l'import** — test `store.bookmarks.some(...)` dans `importData` (l. 327). Le test compare sourate + verset + page, alors qu'il n'y a qu'un marque-page par page. Dédoublonner sur `page` seule, **après** la validation ci-dessus : sinon toutes les entrées invalides fusionnent en un seul « Page 0 », et une entrée invalide peut bloquer une entrée valide.

## Priorité 3 — performances

- [ ] **Surlignage inutile** — `run()` de la recherche (l. 742). `run()` surligne tous les résultats puis n'en garde que 60. « Allah » provoque un gel à chaque frappe. Filtrer d'abord, puis surligner seulement les 60 affichés.
- [ ] **Index de recherche lent au chargement** — `buildSearchIndex` (l. 186). Il passe `normalize` (donc `normChar`) sur 6 236 versets × 3 langues, caractère par caractère. Accélérer `normalize` lui-même (par exemple : remplacements par regex sur la chaîne entière, en reprenant **exactement** les règles de `normChar` : signes diacritiques arabes, variantes d'alif → ا, ى → ي, ة → ه, `’`/`‘` → `'`, `œ` → `oe`, accents latins, minuscules). L'index et la requête doivent passer par la même fonction, sinon des recherches comme « oeuvre », « l’homme » ou un mot arabe avec une autre forme d'alif ne trouvent plus rien. Garder `normMap` pour le surlignage et vérifier qu'il reste cohérent avec `normalize`.

## Nettoyage

- [ ] **Vestiges de l'ancienne version partielle** — `hasSurah`, `goToSurah`, `goToJuz` (l. 229, 248, 257) et `readable()` + badge « Lisible » de l'index (l. 806, 838).
  - Les toasts « introuvable » de `goToSurah` / `goToJuz` ne peuvent plus s'afficher depuis que les 114 sourates sont paginées : code mort, à supprimer.
  - `hasSurah` renvoie toujours vrai, donc le badge « Lisible » s'affiche **sur les 114 sourates** de l'index. Ce n'est pas du code mort : le retirer (avec `.tag-readable` dans `landing.css`) change visiblement l'interface. Décider d'abord si on le supprime.

## Hors revue

- [ ] Vérifier les licences des traductions (Hamidullah, Sahih International) avant toute diffusion publique (voir README).
