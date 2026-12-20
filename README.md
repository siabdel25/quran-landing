# Quran Book — Landing page « Coran Numérique »

Landing page mono-page (one-page scroll) qui sert de vitrine et de démonstration d'un livre coranique numérique : flip 3D, recherche trilingue, index, favoris et marque-pages.

Stack : HTML5, Bootstrap 5, Vue.js 3 (CDN, Options API), JSON local. Aucun outil de build.

## Lancer

Les données sont chargées avec `fetch`, que les navigateurs bloquent sur `file://`. Servez le dossier :

```bash
cd quran-landing
python3 -m http.server 8000
# puis http://localhost:8000
```

Si vous ouvrez `index.html` directement, le livre affiche un message d'erreur qui rappelle cette commande, le reste de la page reste utilisable.

## Structure

```
quran-landing/
├── index.html              structure sémantique, 10 sections, point de montage Vue
├── assets/
│   ├── css/style.css       variables (palette, thèmes clair/sombre), base, accessibilité
│   ├── css/book-flip.css   livre, feuillet 3D, mini-livre du hero
│   ├── css/landing.css     navbar, sections, recherche, index, favoris, stats, footer
│   └── js/app.js           store, utilitaires, tous les composants Vue, racine
└── data/
    ├── quran.json          texte intégral : 114 sourates, 6236 versets (≈3,5 Mo)
    └── index.json          114 sourates, 30 juz, suggestions de recherche
```

Les composants Vue sont regroupés dans `app.js` (un fichier, plusieurs `app.component(...)`, script classique sans module ES).

## Sections

| Ancre | Contenu |
| --- | --- |
| `#hero` | Titre, deux CTA, mini-livre CSS 3D qui tourne une page toutes les 3 s, parallax léger |
| `#features` | 6 cartes (`row-cols-1 row-cols-md-2 row-cols-lg-3`) |
| `#book` | `BookView` : double page ≥ lg, page unique en dessous, flip 3D, boutons, clavier, swipe, taille du texte 18–36 px, traduction FR/EN/sans, étoile par verset, marque-page |
| `#search` | Recherche live, debounce 300 ms, `<mark>`, état vide. Chaque mot est cherché dans sa langue : arabe dans le texte arabe, latin dans le français ou l'anglais (« الله mercy » fonctionne). En arabe seul, la traduction affichée suit le réglage du livre |
| `#index` | Onglets Sourates (114, filtrables) et Juz (1–30) |
| `#favorites` | Compteurs, listes live, export / import JSON |
| `#stats` | Compteurs animés avec `requestAnimationFrame` |
| `#cta`, footer | Appel final, liens, mention Édition Hafs, année dynamique |

## Choix à connaître

- **Sens de lecture arabe.** Le livre a sa reliure à droite : la page suivante se trouve à gauche. Flèche `←` = page suivante, `→` = précédente. Sur mobile, balayer de gauche à droite avance. Le bouton « Précédent » est donc à droite.
- **Contenu.** 114 sourates, 6236 versets : arabe uthmani (Hafs), français (Hamidullah), anglais (Sahih International), récupérés depuis l'API alquran.cloud ; `juz` et `page` viennent de la même source. La basmala qui précède chaque sourate dans la source arabe est retirée du verset 1 (sauf Al-Fatiha, où elle est le verset 1).
- **Licences.** Vérifiez les conditions de réutilisation des traductions avant toute diffusion publique.
- **Ponctuation colorée.** Fin de verset en or, madda en rouge, signes de pause (`ۖ ۗ ۘ ۙ ۚ ۛ ۜ`) en bleu (≈ 4 400 occurrences dans le texte intégral).
- **Pagination.** Chaque sourate commence sur une nouvelle page ; la page est remplie selon la longueur du texte arabe et de la traduction FR.

## Persistance (`localStorage`)

| Clé | Contenu |
| --- | --- |
| `quran_favorites` | `[{ surahId, ayahId, page, timestamp }]` |
| `quran_bookmarks` | même structure, `page` = numéro de page du livre (à partir de 1), recalculé depuis le verset au chargement ; un seul marque-page par page |
| `quran_settings` | `{ fontSize, translation, dark? }` ; `dark` n'est présent qu'après un clic sur le bouton de thème, sinon le site suit le thème du système |
| `quran_last` | dernière page lue (reprise à l'ouverture) |

L'export produit `{ version, exportedAt, favorites, bookmarks }` ; l'import valide chaque entrée et fusionne sans doublon.

## Accessibilité

Lien d'évitement, focus visible, navigation clavier, `aria-label` sur les contrôles, annonces vocales (`aria-live`) pour les actions et le numéro de page, `prefers-reduced-motion` respecté (pas de flip, pas de parallax, compteurs immédiats). Or foncé `#7a5f16` pour le texte sur fond crème afin de tenir le contraste AA.

## Problèmes connus

Les bugs connus et les corrections prévues sont suivis dans [TODO.md](TODO.md).
