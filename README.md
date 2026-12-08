# Kakera.

Jeu de cartes à collectionner gratuit, dans le navigateur : ouvre des packs de personnages d'anime et de manga, complète tes albums par œuvre. Inspiré de Kyara et WikiMasters. Projet personnel de [Mathieu Contamin](https://vanitas-b-mc.github.io/).

**Jouer :** https://vanitas-b-mc.github.io/Kakera/

## Fonctionnement

- **Packs** (catalogue dans `js/core/catalog.js`), en trois onglets comme sur Kyara :
  - **Gratuits** : ouverts avec les packs gratuits de la réserve (un toutes les 10 minutes, jusqu'à 10), ou achetés 25 éclats. Mix (tout AniList), Shōnen, Isekai, Seinen, Shōjo, Sport, Mecha, Romance, Horreur, Magical girls, Waifus, Husbandos, et **Ecchi** / **Adulte**, qui n'apparaissent que si les paramètres de contenu les autorisent. Mêmes chances que le pack gratuit de Kyara ;
  - **Du jour** : un thème différent chaque jour, Épique ou mieux garantie, une fois par jour (1 pack gratuit), aux chances du pack du jour de Kyara ;
  - **Boutique** (éclats) : Hall of Fame (top 1 000, 120), Deep Cuts (rang 1 000+, sans Communes, 15), Mini-pack (3 cartes, 15), Coffret (20 cartes, Épique garantie, 85), Prestige (chances du Prestige de Kyara, 90).
  - Les packs à thème prennent leurs personnages dans les œuvres populaires du genre ou du tag AniList correspondant (une requête par ouverture). Si une rareté manque dans le thème, la carte descend d'un cran ; sa rareté affichée est toujours la vraie.
- **Garantie Mythique** : au plus tard au 130e pack sans Mythique, le pack en contient une (compteur « avant Mythique sûre » sur l'écran des packs).
- **Ouverture** façon Kyara : une carte à la fois sur une pile, compteur « 7/50 », barre de progression colorée par rareté, « Passer à la prochaine Épique ou + », « Tout révéler », puis récapitulatif. Clavier : Espace (ou Entrée, →) pour la suivante, Espace maintenu pour avancer vite, Échap pour le récapitulatif puis pour fermer. Plein écran et son disponibles.
- **Sons** synthétisés dans le navigateur (aucun fichier), selon la rareté ; bouton 🔊 dans l'en-tête pour les couper.
- **Raccourcis** sur l'écran des packs : Entrée ouvre un pack, Maj + Entrée ouvre ×10.
- **Tirage ×10** : 10 packs (50 cartes) d'un coup, en **une seule requête** AniList (coupée en deux automatiquement si AniList la trouve trop lourde).
- **Raretés** selon la popularité du personnage sur AniList (nombre de favoris), avec les mêmes taux par pack que Kyara :

  | Rareté | Personnages | Au moins une par pack |
  |---|---|---|
  | Mythique | top 100 des favoris | 0,33 % |
  | Légendaire | rangs 101 à 500 | 2 % |
  | Épique | rangs 501 à 5 000 | 17,6 % |
  | Rare | hors top 5 000, 25 favoris ou plus | 94,1 % |
  | Commune | tous les autres | 97,6 % |

  La chance par carte est déduite de la chance par pack : p = 1 − (1 − chance par pack)^(1/5). Tout se règle dans `js/core/config.js`.
- **Collection** (inspirée de Kyara) : cartes uniques, complétion du top 5 000 et doublons en haut ; recherche, pastilles de rareté (C, R, E, L, M), tri, bascule Cartes / Albums. En tri par numéro, les cartes manquantes du top 5 000 apparaissent en pointillés (#0001 = le personnage le plus aimé).
- **Fiche d'une carte manquante** (façon Kyara) : un clic sur une case en pointillés (#0042) ouvre sa fiche verrouillée : nom, numéro, silhouette, rareté, favoris, chance de l'obtenir dans chaque pack, et « Autres persos de [œuvre] » (ceux qu'on possède sont visibles, les autres restent « ??? »). La biographie se débloque en obtenant la carte.
- **Profil** (façon WikiMasters) : bannière choisie parmi les illustrations de ses albums, avatar choisi parmi ses cartes, pseudo, bio, titre selon la collection, statistiques et jusqu'à 4 vitrines. Chaque vitrine a sa disposition : Classique, Podium, Éventail, Vedette, Grille, Onze de départ, Ligne du temps, Chaîne de causalité, Cycle ou Pyramide. Tout reste dans le navigateur et suit la sauvegarde.
- **Une seule monnaie : les éclats ◆** (en haut à droite). On en gagne en vendant ou recyclant des cartes et dans l'Expédition ; on les dépense en packs. Le chiffre « cartes » à côté n'est qu'un compteur de collection.
- **Expédition** (mini-jeu, façon Kyara mais jouable comme un Pokémon) : une route de chapitres (One Piece, Naruto, Bleach…), 10 cases chacun, boss aux cases 5 et 10. On choisit jusqu'à 5 de ses cartes dans un budget de 20 points (Commune 1, Rare 3, Épique 5, Légendaire 8, Mythique 12), avec leurs stats (⚔ attaque, ♥ PV, type) affichées ; chaque case est un combat au tour par tour contre 3 ennemis ou un boss, en choisissant ses attaques (4 par personnage, avec PP) ou en changeant de personnage. 6 types avec forces et faiblesses (🔥 🌿 💧 ⚡ 🌑 ✨). Une victoire rapporte des éclats et de l'expérience (un niveau tous les 100 XP) ; 5 cases gagnées par jour, une défaite ne coûte rien. Raccourcis : touches 1 à 4 pour les attaques.
- **Vente et doubles** : chaque carte se vend contre des éclats (1 / 3 / 8 / 20 / 60 selon la rareté), et le bouton de recyclage transforme tous les doubles d'un coup.
- **Illustrations d'album** : dans un album, l'onglet « Illustrations » montre la couverture et la bannière de l'œuvre, puis celles de toutes ses œuvres liées sur AniList (versions alternatives, autres, personnages en commun, suites…), en une seule requête. Chaque illustration s'ouvre en grand et peut devenir l'image de l'album ; l'image de l'album s'agrandit aussi d'un clic. Les illustrations d'œuvres adultes passent par la modération.
- **Albums** : une ligne par œuvre avec sa progression et le détail par rareté, filtres Tous / À compléter / Complets. Les totaux sont lus par lots de 25 œuvres en une requête. Une œuvre adulte dont l'affiche n'est pas encore validée a une vignette générée (initiales et couleurs) à la place.
- **Fiches** : description AniList, avec spoilers floutés.
- **Paramètres** : masquer les spoilers (activé), masquer les œuvres ecchi (désactivé), filtre œuvres adultes (activé, dans les réglages avancés, avec confirmation 18 ans et plus).
- **Cartes +18** : un personnage est +18 dès qu'**une** de ses œuvres est classée adulte sur AniList. Tant que le filtre adulte est actif, il ne peut sortir d'aucun pack et ne peut pas être donné en debug (`blockedBySettings` dans `js/core/state.js`). Les cartes déjà possédées sont seulement masquées.
- **Images** : toujours entières. Seules les œuvres classées « adulte » sur AniList passent par la modération (`js/core/moderation.js`) :
  - [NSFWJS](https://github.com/infinitered/nsfwjs) (environ 6 Mo) n'est téléchargé que si une image adulte doit être analysée, donc jamais pour les joueurs qui gardent le filtre adulte ;
  - NSFWJS donne 5 scores par image (Drawing, Neutral, Hentai, Porn, Sexy). L'image (personnage ou affiche d'album) est floutée si Hentai ≥ 50 %, Porn ≥ 30 % ou Sexy ≥ 60 % (`MODERATION` dans `js/core/config.js`). Sur des dessins d'anime, Hentai monte souvent de 10 à 30 % même pour un simple visage, d'où ces seuils ;
  - les scores sont gardés dans la sauvegarde : changer les seuils ne relance aucune analyse. Le panneau de debug permet de les régler en direct et liste chaque analyse ;
  - si l'analyse est impossible, l'image reste floutée avec une mention ;
  - pour être analysée, l'image doit être lisible par le navigateur (CORS) : le jeu essaie d'abord directement sur AniList, puis via le proxy d'images public [wsrv.nl](https://wsrv.nl), qui ajoute cette autorisation ;
  - dans le panneau de debug, « Tester la modération » montre quelle étape fonctionne ou bloque (modèle, image, analyse) ;
  - le joueur peut flouter lui-même une image (« Masquer cette image » dans la fiche, « Masquer cette affiche » dans l'album) ;
  - `ADULT_COVERS.allow` / `block` dans `js/core/config.js` forcent l'affichage ou le masquage d'une affiche précise.

## Technique

HTML, CSS et JavaScript (modules ES) sans dépendance ni étape de build.

Le code sépare **le fond** (`js/core/` : données, règles, AniList, modération, sans aucun affichage) et **la forme** (`js/ui/` : tout ce qui touche à la page). Les deux communiquent par des événements (`change`, `busy`, `moderation`).

| Fichier | Rôle |
|---|---|
| `js/main.js` | Point d'entrée : relie le fond et la forme, navigation, minuteur |
| **`js/core/`** | **Le fond** |
| `config.js` | Nom du jeu, raretés et taux, réglages des packs, limite de requêtes |
| `state.js` | État de la partie, sauvegarde, collection, albums, événements |
| `store.js` | Lecture/écriture de la sauvegarde (validée au chargement), recharge des packs gratuits |
| `anilist.js` | Requêtes GraphQL vers AniList et limiteur de requêtes |
| `catalog.js` | Catalogue des packs : chances, garanties, thèmes, prix, pack du jour |
| `packs.js` | Tirage des packs (tout AniList, tranche du classement ou thème), garantie Mythique, paiement |
| `battle.js` | Moteur de combat de l'Expédition : stats, types, attaques, IA, tours |
| `expedition.js` | Expédition : chapitres, cases, ennemis, limite du jour, récompenses, expérience |
| `moderation.js` | Analyse NSFWJS des images d'œuvres adultes (chargée à la demande) |
| **`js/ui/`** | **La forme** |
| `dom.js` | Outils d'affichage : éléments, notifications, fenêtres |
| `cards.js` | Cartes et images (nettes, floutées ou en test) |
| `reveal.js` | Écran d'ouverture des packs (une carte à la fois, récapitulatif) |
| `sound.js` | Sons d'interface (Web Audio) et sourdine |
| `packs-view.js` | Écran « Choisis ton pack » : onglets, grille, panneau du pack sélectionné, raccourcis |
| `collection.js` | Collection : stats, filtres, cartes et cases manquantes, vente |
| `albums.js` | Albums (mode de la Collection) et vignettes |
| `details.js`, `settings.js` | Fiche d'un personnage, paramètres |
| `locked.js` | Fiche d'une carte non possédée (chances par pack, autres persos de l'œuvre) |
| `profile.js` | Profil : bannière, avatar, bio, statistiques, vitrines et leurs dispositions |
| `expedition.js` | Écran de l'Expédition (route, équipe) et écran de combat |
| `debug.js` | Panneau de debug (chargé seulement en local) |

Un pack ne coûte **qu'une requête**, faite d'alias GraphQL :

- chaque emplacement Épique à Mythique lit une page du classement (`Page(page, perPage: 5) { characters(sort: FAVOURITES_DESC) }`). L'API refuse d'aller au-delà des 5 000 premiers résultats, d'où cette limite ;
- les Rares et Communes viennent d'identifiants tirés au hasard sur **tout** le catalogue : parmi 200 par pack, on lit les plus mis en favoris (candidats Rares) ; une ou plusieurs autres listes au hasard donnent les candidats Communes ;
- plusieurs emplacements de la même rareté partagent une page de 50 (un ×10 reste une requête raisonnable) ;
- un alias lit le plus grand identifiant existant, pour couvrir aussi les nouveaux personnages ;
- une fois par jour, trois alias lisent les favoris du 100e, du 500e et du 5 000e personnage : ces seuils classent les personnages tirés au hasard ou donnés en debug.

**Limite de requêtes** : AniList autorise 90 requêtes par minute (30 quand le service est en mode dégradé). `js/core/anilist.js` s'en tient à 25 par minute, s'adapte à la limite annoncée par AniList et fait patienter automatiquement au besoin.

Les candidats en surplus permettent d'appliquer les filtres sans nouvelle requête.

On reste loin de la limite d'AniList (90 requêtes/min) et on ne stocke que les cartes du joueur, pas de copie de la base.

Pour renommer le jeu : changer `GAME.name` dans `js/core/config.js` (et le `<title>` de `index.html`). « Kakera » (欠片) veut dire « éclat, fragment » en japonais, comme la monnaie du jeu. Les sauvegardes de l'ancien nom (CancerB) sont reprises automatiquement.

## Tester en local

Lancer un petit serveur à la racine (par exemple `python -m http.server`), puis ouvrir http://localhost:8000.

Taper **debug** sur la page (hors d'un champ de texte) ouvre le panneau de debug, qui ne marche qu'en local :
- état du jeu (requêtes AniList utilisées, seuils, packs…) ;
- éclats, packs gratuits à remplir ou vider, pack disponible dans 10 s pour tester le minuteur ;
- ouvrir des packs gratuits (×1 ou ×10), de n'importe quelle rareté forcée, ou jusqu'à 100 packs sans animation (10 par requête) avec le nombre moyen de cartes de chaque rareté par pack ;
- donner n'importe quel personnage, trouvé par son nom ou par son ID AniList, avec la rareté de son choix ;
- simuler 100 000 packs pour vérifier les taux ;
- mode TEST des images : une étiquette sur chaque image d'œuvre adulte indique le résultat de la modération (validée, en cours, indisponible, refusée) ;
- « Tester la modération » : vérifie chaque étape (modèle, lecture de l'image, analyse) ;
- vider la collection, faire réanalyser les images, relire les seuils.

## Mise en ligne

1. Créer le dépôt `Kakera` sur GitHub et y mettre ces fichiers.
2. Settings → Pages → Deploy from a branch → `main` / racine.

## Crédits

Données et images via [AniList](https://anilist.co). Personnages © leurs auteurs et ayants droit. Projet de fan gratuit et non commercial, non affilié à AniList.
