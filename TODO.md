# TODO

Issu de la revue de code du 10/12/2026 (commit `6b57a30`). Sauf mention contraire, tout est dans `assets/js/app.js`. Chaque tâche indique la fonction ou le bloc concerné ; les numéros de ligne (entre parenthèses) correspondent au commit `fd32d93` et se décaleront au fil des corrections.

## Priorité 1 — bugs visibles par le lecteur

Corrigés dans `fd32d93`. La recherche a été vérifiée sur `data/quran.json` (« l’homme » : 78 versets, « الله mercy » : 46). **Reste à vérifier dans un navigateur** : reprise de lecture, feuillet, thème.

- [x] **Reprise de lecture animée** — `BookView`. Le livre feuilletait de la page 1 jusqu'à la dernière page lue. Le premier affichage passe maintenant par `showDirect()`, sans animation.
- [x] **Apostrophe typographique dans la recherche** — `normChar`. « l’homme » ne trouvait rien. `’`/`‘` sont convertis avant le test arabe, et ce test est limité aux blocs arabes (au lieu de tout caractère ≥ U+0600).
- [x] **Animation de page bloquée** — `BookView`, `.leaf`. Deux pages tournées vite dans le même sens figeaient la page. Le feuillet a maintenant une `key` unique (compteur `flipSeq`), qui relance l'animation CSS.
- [x] **Thème sombre figé** — `watchEffect` de `SETTINGS_KEY`. `dark` n'est enregistré qu'après un clic sur le bouton de thème (`store.darkChosen`) ; avant, le site suit le thème du système, même s'il change pendant la visite.
- [x] **Recherche mixte arabe / latin** — `run()` de `search-bar`. Chaque terme est cherché dans sa langue (arabe dans le texte arabe, latin dans FR ou EN). Une recherche en arabe seul affiche la traduction choisie par le lecteur (aucune si « Sans »).

## Priorité 2 — marque-pages (à traiter ensemble, dans cet ordre)

1. [ ] **Pages invalides** — `clean()` dans `importData` (l. 313) et `restore()` (l. 343).
   - À l'import, toute entrée sans `page` valide reçoit 0, et n'importe quel entier ≥ 0 est accepté (`{page: 99999}` passe). Ces pages ne correspondent à aucune page du livre : on ne peut ni voir ni retirer ces marque-pages dans le livre.
   - `restore()` ne vérifie pas du tout `page` pour les marque-pages relus depuis localStorage.
   - Le `page` stocké commence à 1 (`toggleBookmark` enregistre `pageIdx + 1`). Accepter seulement `1 ≤ page ≤ store.pages.length` (ou recalculer la page à partir de la sourate et du verset), aux deux endroits. Les marque-pages étant restaurés avant le chargement des données, la vérification de `restore()` doit attendre `load()`.
2. [ ] **Doublons à l'import** — test `store.bookmarks.some(...)` dans `importData` (l. 328). Le test compare sourate + verset + page, alors qu'il n'y a qu'un marque-page par page. Dédoublonner sur `page` seule, **après** la validation ci-dessus : sinon toutes les entrées invalides fusionnent en un seul « Page 0 », et une entrée invalide peut bloquer une entrée valide.

## Priorité 3 — performances

- [ ] **Surlignage inutile** — `run()` de `search-bar` (l. 768–782). `run()` surligne tous les résultats puis n'en garde que 60. « Allah » provoque un gel à chaque frappe. Filtrer d'abord, puis surligner seulement les 60 affichés.
- [ ] **Index de recherche lent au chargement** — `buildSearchIndex` (l. 180). Il passe `normalize` (donc `normChar`) sur 6 236 versets × 3 langues, caractère par caractère. Accélérer `normalize` lui-même (par exemple : remplacements par regex sur la chaîne entière, en reprenant **exactement** les règles de `normChar` : signes diacritiques arabes, variantes d'alif → ا, ى → ي, ة → ه, `’`/`‘` → `'`, `œ` → `oe`, accents latins, minuscules). L'index et la requête doivent passer par la même fonction, sinon des recherches comme « oeuvre », « l’homme » ou un mot arabe avec une autre forme d'alif ne trouvent plus rien. Garder `normMap` pour le surlignage et vérifier qu'il reste cohérent avec `normalize`.

## Nettoyage

- [ ] **Vestiges de l'ancienne version partielle** — `hasSurah`, `goToSurah`, `goToJuz` (l. 230, 246, 256) et `readable()` + badge « Lisible » de l'index (l. 834, 866).
  - Les toasts « introuvable » de `goToSurah` / `goToJuz` ne peuvent plus s'afficher depuis que les 114 sourates sont paginées : code mort, à supprimer.
  - `hasSurah` renvoie toujours vrai, donc le badge « Lisible » s'affiche **sur les 114 sourates** de l'index. Ce n'est pas du code mort : le retirer (avec `.tag-readable` dans `landing.css`) change visiblement l'interface. Décider d'abord si on le supprime.

## Hors revue

- [ ] Vérifier les licences des traductions (Hamidullah, Sahih International) avant toute diffusion publique (voir README).
