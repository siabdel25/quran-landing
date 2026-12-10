# TODO

Issu de la revue de code du 10/12/2026 (commit `6b57a30`). Sauf mention contraire, tout est dans `assets/js/app.js`. Les numéros de ligne correspondent à ce commit.

## Priorité 1 — bugs visibles par le lecteur

- [ ] **Reprise de lecture animée** (l. 210). À l'ouverture, le livre feuillette de la page 1 jusqu'à la dernière page lue au lieu de l'ouvrir directement. `load()` fixe `store.page` et `store.ready` dans le même tick, et le watcher de `BookView` lance `start(t)` avec `cur = 0`. Corriger en positionnant `cur` sans animation au premier affichage.
- [ ] **Apostrophe typographique dans la recherche** (l. 58). `normChar` renvoie tel quel tout caractère ≥ U+0600, y compris `’` (U+2019), donc la conversion de la l. 64 ne s'exécute jamais. Sur iOS, « l’homme » ne trouve rien. Traiter la ponctuation avant le test de la plage arabe.
- [ ] **Animation de page bloquée** (l. 580). Deux pages tournées vite dans le même sens : le `.leaf` reste monté avec la même classe, l'animation CSS ne repart pas, et la page reste figée `FLIP_MS + 200` ms. Ajouter une `key` basée sur `flip.from`/`flip.to`.
- [ ] **Thème sombre figé** (l. 352). Le watcher des réglages enregistre `dark` dès la première visite, et le site cesse ensuite de suivre le thème du système. N'enregistrer `dark` qu'après un choix explicite de l'utilisateur.
- [ ] **Recherche mixte arabe / latin** (l. 738). Un seul caractère arabe bascule la recherche en arabe seul (« الله mercy » ne donne rien), et les résultats arabes affichent toujours le français, même si le lecteur a choisi l'anglais. Respecter `store.translation`.

## Priorité 2 — import des marque-pages

- [ ] **Doublons à l'import** (l. 327). Le test de doublon compare sourate + verset + page, alors qu'il n'y a qu'un marque-page par page. Dédoublonner sur `page` seule.
- [ ] **Marque-pages « Page 0 »** (l. 317). Une entrée importée sans `page` valide reçoit 0, qui ne correspond à aucune page : on ne peut ni la voir ni la retirer dans le livre. Rejeter ces entrées, ou calculer la page à partir de la sourate et du verset.

## Priorité 3 — performances

- [ ] **Surlignage inutile** (l. 742). `run()` surligne tous les résultats puis n'en garde que 60. « Allah » provoque un gel à chaque frappe. Filtrer d'abord, puis surligner seulement les 60 affichés.
- [ ] **Index de recherche lent au chargement** (l. 186). `buildSearchIndex` passe `normMap` sur 6 236 versets × 3 langues, caractère par caractère. Pour l'index, utiliser `text.normalize('NFD')` + une seule regex, et garder `normMap` pour le surlignage.

## Nettoyage

- [ ] **Code mort de l'ancienne version partielle** (l. 229, 235, 248, 257, 806, 838). `hasSurah`, l'étiquette « Lisible » de l'index et les toasts « introuvable » de `goToSurah` / `goToJuz` ne servent plus depuis que les 114 sourates sont paginées. Les supprimer (`.tag-readable` dans `landing.css` aussi).

## Hors revue

- [ ] Vérifier les licences des traductions (Hamidullah, Sahih International) avant toute diffusion publique (voir README).
