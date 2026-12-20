# TODO

Issu de la revue de code du 10/12/2026 (commit `6b57a30`). Sauf mention contraire, tout est dans `assets/js/app.js`. Chaque tâche indique la fonction ou le bloc concerné ; les numéros de ligne (entre parenthèses) correspondent au commit `fd32d93` et se décaleront au fil des corrections.

## Priorité 1 — bugs visibles par le lecteur

Corrigés dans `fd32d93`. La recherche a été vérifiée sur `data/quran.json` (« l’homme » : 78 versets, « الله mercy » : 46). **Reste à vérifier dans un navigateur** : reprise de lecture, feuillet, thème.

- [x] **Reprise de lecture animée** — `BookView`. Le livre feuilletait de la page 1 jusqu'à la dernière page lue. Le premier affichage passe maintenant par `showDirect()`, sans animation.
- [x] **Apostrophe typographique dans la recherche** — `normChar`. « l’homme » ne trouvait rien. `’`/`‘` sont convertis avant le test arabe, et ce test est limité aux blocs arabes (au lieu de tout caractère ≥ U+0600).
- [x] **Animation de page bloquée** — `BookView`, `.leaf`. Deux pages tournées vite dans le même sens figeaient la page. Le feuillet a maintenant une `key` unique (compteur `flipSeq`), qui relance l'animation CSS.
- [x] **Thème sombre figé** — `watchEffect` de `SETTINGS_KEY`. `dark` n'est enregistré qu'après un clic sur le bouton de thème (`store.darkChosen`) ; avant, le site suit le thème du système, même s'il change pendant la visite.
- [x] **Recherche mixte arabe / latin** — `run()` de `search-bar`. Chaque terme est cherché dans sa langue (arabe dans le texte arabe, latin dans FR ou EN). Une recherche en arabe seul affiche la traduction choisie par le lecteur (aucune si « Sans »).

## Priorité 2 — marque-pages

Corrigés par `normalizeBookmarks()`, appelée à la fin de `load()` et après un import. Vérifié dans Chrome sur `data/quran.json` (localStorage : 6 entrées → 3 ; import de 6 entrées → 1 ajoutée).

- [x] **Pages invalides** — `page` n'est plus lue depuis l'entrée : elle est recalculée à partir de la sourate et du verset (pagination déterministe), donc toujours `1 ≤ page ≤ store.pages.length` et cohérente avec le panneau, qui ouvre le verset. Les entrées dont le verset n'existe pas sont retirées. Les marque-pages relus depuis localStorage passent par la même fonction une fois les données chargées.
- [x] **Doublons à l'import** — dédoublonnage sur `page` seule, après le recalcul. L'entrée déjà présente est gardée plutôt que l'entrée importée.
- Limite connue : un import fait **avant** la fin du chargement des données ajoute les entrées brutes. `load()` les nettoie ensuite, mais le nombre affiché dans le toast peut être trop élevé.

## Priorité 3 — performances

Vérifié sur `data/quran.json` : `normalize` et `highlight` donnent un résultat identique, octet pour octet, à l'ancienne version sur les 18 708 textes (6 236 versets × 3 langues). Dans Chrome, les comptes de la recherche n'ont pas changé (« l’homme » : 78, « الله mercy » : 46) et la console ne montre aucune erreur.

- [x] **Surlignage inutile** — `run()` de `search-bar`. La fonction filtre et compte d'abord sur l'index normalisé, puis surligne seulement les 60 résultats affichés (pour « Allah » : 60 versets surlignés au lieu de 2 077). Le message d'état affiche maintenant le vrai total (« 2077 résultats (60 premiers affichés) ») au lieu de « 60 résultats ».
- [x] **Index de recherche lent au chargement** — `normalize` / `normMap`. Le résultat de `normChar` est mémorisé par code de caractère (`normCache`, `normCode`). Construction de l'index : environ 300 ms → environ 80 ms sous Node. Je n'ai pas retenu la piste regex sur la chaîne entière : `String.prototype.normalize('NFD')` appliqué à toute la chaîne décompose aussi certaines lettres arabes (`ۀ`, `ۂ`, `ۓ`) et ne se comporte pas comme le traitement caractère par caractère. La mémorisation garde exactement les règles de `normChar`, donc l'index, la requête et `normMap` restent cohérents.

## Nettoyage

- [ ] **Vestiges de l'ancienne version partielle** — `hasSurah`, `goToSurah`, `goToJuz` (l. 230, 246, 256) et `readable()` + badge « Lisible » de l'index (l. 834, 866).
  - Les toasts « introuvable » de `goToSurah` / `goToJuz` ne peuvent plus s'afficher depuis que les 114 sourates sont paginées : code mort, à supprimer.
  - `hasSurah` renvoie toujours vrai, donc le badge « Lisible » s'affiche **sur les 114 sourates** de l'index. Ce n'est pas du code mort : le retirer (avec `.tag-readable` dans `landing.css`) change visiblement l'interface. Décider d'abord si on le supprime.

## Hors revue

- [ ] Vérifier les licences des traductions (Hamidullah, Sahih International) avant toute diffusion publique (voir README).
