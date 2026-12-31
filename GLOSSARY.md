# pzz-tracker - Glossaire

Source de vérité unique pour le langage du domaine, utilisée par le spec, le code et l'UI.

## Wallet & tracking

**Source** :
Une chose suivie dans le tracker : une adresse Bitcoin ou une Extended PubKey.
_Éviter_ : wallet (réservé au portefeuille entier), item, entry.

**Descriptor** :
La chaîne brute identifiant une Source : une adresse (`1…`, `3…`, `bc1q…`, `bc1p…`),
une Extended PubKey (`xpub`, `ypub`, `zpub`) ou un **descriptor output single-sig**
(`wpkh(…)`, `sh(wpkh(…))`, `pkh(…)`, `tr(…)`, avec origine `[…]` et suffixe `/0/*`).
Ne contient jamais de clef privée. Le checksum `#…` est ignoré. Le multisig
(`wsh(sortedmulti(…))`) n'est pas supporté en v1.2.
_Éviter_ : key material, seed.

**Gap Scan** :
La passe bornée de découverte d'une Extended PubKey : dérivé des adresses, s'arrête
après N indices consécutifs inutilisés. Ne sonde que les Script Standards confirmés.
_Éviter_ : derivation loop, xpub sweep.

## Valeur

**Spot** :
Le prix courant d'un BTC en devise de référence, avec sa variation 24 h.
_Éviter_ : price check, ticker.

**Valuation** :
La valeur fiat d'un solde ou du portefeuille entier : sats × Spot.
_Éviter_ : dollar value.

**Allocation** :
La part d'une Source dans la Valuation totale du portefeuille.
_Éviter_ : répartition, composition.

**Cost Basis** :
Le prix fiat d'une quantité de sats au moment de l'achat. Deux sources, par ordre :
le montant « Invested » saisi par Source (dans la devise du moment, converti au
taux du jour), sinon une estimation au prix de première confirmation de chaque coin.
_Éviter_ : purchase price, average buy.

**Net Flow** :
La somme des sats entrants moins les sats sortants sur une fenêtre (365 jours),
cumulée jour par jour et valorisée au Spot courant. Répond à « est-ce que
j'accumule ? », pas à « combien valait-il à l'époque ? ».
_Éviter_ : cash flow (réservé aux flux fiat), balance change.

**Equity Curve** :
La courbe de valeur du tile PnL : pour chaque jour, les sats détenus ce jour-là
(sats d'aujourd'hui moins les flux nets postérieurs) × le close de ce jour. Une
vraie courbe d'avoir, pas les sats d'aujourd'hui revalorisés au passé.
_Éviter_ : value line (trop vague), re-priced holdings.

## Tile grid (UI)

**Tile** :
Une cellule du tile grid. Une Tile = un message, avec son graphe ou son chiffre-clé.
_Éviter_ : card, widget, module.

**Hero Tile** :
La Tile dominante : la Valuation totale du portefeuille. Passe visuellement avant tout.
_Éviter_ : main card.

**Plot** :
Le dessin d'une Tile : axes, courbes, barres, chandeliers, aire, tooltip,
animation. Dessiné par les primitives Bklit (`src/components/charts/`). Le Plot
ne connaît ni le titre ni le contrôle de plage : ce sont les éléments de la Tile
autour de lui.
_Éviter_ : chart (confond le dessin et la Tile qui le porte).

**Accent** :
Une des trois teintes qui portent du sens : bleu (marque, action, focus), vert
(positif, accumulation), ambre (données secondaires, PnL). Chacune fournit cinq
rôles - teinte de cellule, lavis, remplissage, texte, encre sur le remplissage -
que les composants lisent au lieu d'un nom de teinte. Le rouge est un statut,
pas un accent. Les quatre rampes sont vives (OKLCH) et partagées par tout
l'écran. Une action pleine utilise le bleu accent ; le vert reste un résultat.
_Éviter_ : brand color, primary (ambigu), highlight.

**Theme** :
Les deux tables de tokens sémantiques (clair et sombre) sous les mêmes noms :
surfaces, texte, bordures, icônes, palette. Une seule classe sur `<html>`, posée
avant le premier rendu, donc aucun composant ne connaît le thème courant - sauf
là où un littéral se cachait. Un `bg-white` en dur est un bug.
_Éviter_ : dark mode (c'est un thème parmi deux), skin, color scheme.

**Sweep** :
La bande de couleur WebGL qui traverse la page pendant que le thème bascule, la
nouvelle apparence étant révélée derrière elle. Deux palettes selon le sens : un
**coucher de soleil** (violet, rose, horizon) quand le sombre s'active, un
**lever de soleil** (rose, or) quand le clair revient. Le seul moment de l'app
qui en mérite un : la navigation et la bascule Wallet | Benchmark n'en ont pas.
Sous reduced-motion, le thème change instantanément et aucune bande n'est
dessinée.
_Éviter_ : page transition, wipe, reveal.

**Workbench** :
La page Benchmark en une colonne pleine largeur : le sélecteur de stratégies en
haut (quatre cartes), puis la section `Set up` (guide, money, paramètres), puis
`Curves & data` (Rule lab vivant, duel conservé et Results révélés par `Run the
backtest`).
Choisir une carte rouvre `Set up` et réinitialise les paramètres ; `Adjust the
money` remonte à `Set up` sans cacher les résultats ; `Start over` remet le
profil, l'argent et les résultats à zéro.
_Éviter_ : wizard, stepper, onglets, sidebar.

**Profile card** :
Une carte du sélecteur `Profiles` en haut du Workbench : tag, nom, méta (trades,
`Ends in cash`), pastille d'alpha signée avec son unité (`USD` ou `sats`) et
coche accent. La carte choisie prend la teinte accent `bg-accent-tint` qui glisse
entre les cartes (260 ms `--ease-out`, 2D quand la grille wrappe) ; ses paramètres
se règlent dans `Set up`, sous `Profile parameters`. Les autres profils restent à
leurs valeurs par défaut.
_Éviter_ : strategy pill, flip tile, preset, row.

**Profile parameters** :
Les vrais contrôles du profil choisi (sliders pour les nombres, segmented
controls pour les booléens et énumérations), rendus dans `Set up` en pleine
largeur (grille auto-fit). Les régler met à jour l'alpha de la carte et le
résultat immédiatement.
_Éviter_ : settings, tuning panel, draft.

**Info button** :
Le petit bouton ⓘ posé à côté du libellé de chaque contrôle modifiable (champs
Money et paramètres des quatre profils). Son infobulle vient de
`ParamSpec.hint` (ou de la copie Money) et explique le réglage en langage clair,
via `InfoTip` et le tooltip UI SDK. Elle s'ouvre au survol, au focus clavier, au
clic et au tap, se ferme par Échap ou appui extérieur, et entre avec un scale
0.97 + fondu de 125 ms depuis `var(--transform-origin)` ; le mouvement réduit
garde le fondu seul.
_Éviter_ : help bubble, hint icon, popover, tour.

**How this profile works** :
Le bloc de la section `Set up` qui décrit le comportement réel du profil choisi :
une phrase de règle (`StrategyProfile.rule`) puis trois phases Enter, Exit et
Cash avec les noms exacts des paramètres qu'elles utilisent. Il reste au-dessus
des contrôles pour être lu avant de régler quoi que ce soit. Les phases sont des
onglets (composant `Tabs` de `@ui-sdk/react`, voir
[[src/components/bench/StrategyGuide.tsx#StrategyGuide]]) : une seule est
ouverte à la fois, dans une carte blanche sous une barre segmentée dont la
pilule blanche (`TabsIndicator`) glisse entre les onglets en 200 ms `--ease-out`.
Le texte du panneau est borné à `max-w-prose` pour garder une mesure lisible ;
le profil change le remonte sur Enter.
_Éviter_ : strategy summary, card blurb, tooltip.

**Rule lab** :
Le graphe vivant de `Curves & data`, sous `Set up` : une voie prix (chandeliers +
points d'exécution réels) et une voie règle (MACD/signal/histogramme, zones RSI,
MAs, ratio 200W) avec seuils, signaux de croisement, signaux filtrés gris et
poignées de seuils. En `xl` les deux voies sont côte à côte, en dessous elles
s'empilent ; les contrôles vivent au-dessus dans `Set up`. Il annote exactement le
`BenchResult` du run courant (`buildCurveData`), garde les tokens du produit et
ne recalcule jamais les trades à sa façon.
_Éviter_ : indicator widget, chart panel, toy graph.

**Duel** :
La course des deux courbes de valeur en dollars en tête du bloc Results :
stratégie (accent) contre baseline (data), avec pastille de leader puis de
verdict, barre de tir à la corde, anneaux de croisement, points de trade et
lien `Replay`. Il reste à l'écran une fois posé et sert de héros aux résultats ;
les onglets `Curves & metrics` et `Parameter grid` se révèlent en dessous. Pas
de cartes KPI, de compteurs sats ni de curseur Timeline séparés.
_Éviter_ : race replay, duel hero cards, verdict panel.

**Trade point** :
Un point sur la courbe de la stratégie au jour de remplissage d'un trade : vert
(`--positive`) pour un achat, rouge (`--danger`) pour une vente. Son tooltip
affiche le tag, la quantité exacte achetée ou vendue en BTC et en sats, le prix
unitaire de remplissage, la valeur brute en USD, les frais et le net dépensé
(achat) ou reçu (vente) ; un jour sans exécution n'affiche pas de quantité.
Au-delà de 40 trades, le rayon diminue pour que les achats hebdomadaires ne
noient pas la courbe.
_Éviter_ : marker, badge, annotation, pin.

**Money plan** :
Un seul plan monétaire pour le benchmark : des apports hebdomadaires
(`Weekly buy`, `initialCapital = 0`) comparés à la baseline DCA investie le même
jour. Il n'y a plus de mode « Invest now », « Both », de champ « Start
capital » ni d'avertissement de plan bruité ; le moteur garde `initialCapital`
pour ses tests et configurations directes, mais le plan produit ne verse jamais
de somme initiale.
_Éviter_ : money mode, lump sum toggle, contribution type, DCA style.

**Skeleton** :
L'état de chargement mesuré d'un bloc de contenu : skullet rend un échantillon
invisible, mesure sa géométrie et dessine des barres à cette place ; les données
arrivées, le vrai contenu se révèle dans la même boîte. Un Skeleton par tuile ou
par panneau, libellé pour les lecteurs d'écran et `aria-hidden` pour les barres.
_Éviter_ : spinner, placeholder, texte « Loading… ».

**Sample** :
Le rendu d'un composant réel sur des données fixes (WalletSample, BenchSample,
TxSample) qui sert uniquement à mesurer un Skeleton. Un Sample ne fait aucun
appel réseau ; les graphes y marquent leur zone de tracé avec `skullet-block`.
_Éviter_ : mock, fixture, dummy data.

**Boot Skeleton** :
Le squelette HTML statique de `index.astro`, servi avant l'hydratation de l'îlot
`client:only` et retiré par AppShell dans un layout effect. Deux variantes
(grille vide / grille pleine) choisies avant paint par un script inline lisant
le vault ; en-tête, pied de page et géométrie de chaque tuile calés sur les
Skeleton mesurés, mêmes tokens, shimmer CSS seul, arrêté sous reduced-motion.
_Éviter_ : splash screen, initial loader, SSR shell.

**Chart Chrome** :
Tout ce qu'une Tile possède autour de son Plot : titre, chiffre-clé et sa variation
signée, contrôle de plage, légende, états vide et erreur. Le registre Bklit ne le
fournit pas - c'est ce qui distingue `charts/parts.tsx` de `components/charts/`.
_Éviter_ : chart UI, header.

**Tx Drawer** :
Le panneau modal ouvert par une ligne d'Activity ou de Coins : fee, sat/vB, taille
virtuelle, confirmations, inputs/outputs avec notre côté marqué, et lien vers
mempool.space. C'est ce qui rend chaque chiffre du tracker vérifiable on-chain.
_Éviter_ : tx modal, detail popup.

**Pinned Transaction** :
Une transaction du portefeuille marquée sur la tuile Bitcoin : un tick de 2 px
sous l'axe du temps, sur la bougie qui contient son horodatage. Quatre au plus,
les plus grosses de la période visible ; le montant est dans le tooltip. Un tick
est un repère, pas un journal.
_Éviter_ : marker, badge, annotation, event.

**Consolidation** :
Le coût estimé pour balayer tous les coins confirmés en N sorties, au taux choisi
(vsize par type de script, fee, net conservé, part du coût). Répond à « est-ce le
moment de consolider ? », avec avertissements dust et propriété commune. Toujours
une simulation : rien n'est construit ni diffusé.
_Éviter_ : sweep (terme d'exchange), batching.

## Benchmark

**Sats Alpha** :
`(sats stratégie − sats baseline) / sats baseline × 100`. Le KPI primaire :
le market timing a-t-il accumulé plus de sats que le DCA imbécile ? À l'écrit :
`Sats alpha` en libellé, `sats alpha` dans la prose.
_Éviter_ : alpha tout court (préciser sats ou equity), `Sats α`, `Eq α`.

**Equity Alpha** :
La même comparaison sur la valeur fiat finale. Le timing peut gagner en
dollars (vendu avant une chute) tout en perdant en sats, et inversement. À
l'écrit : `Equity alpha` en libellé, `equity alpha` dans la prose ; l'unité est
`dollars` en prose et `USD` en suffixe compact.
_Éviter_ : ROI (qui ignore les injections périodiques), `Equity α`, `Eq α`.

**Simulated Window** :
La fenêtre réellement simulée : de la fin du warmup des indicateurs à la
dernière bougie. Les deux portefeuilles y entrent au même indice avec le même
capital — sinon le DCA composerait pendant des centaines de jours pendant que
la stratégie attend ses indicateurs, et un warmup long ressemblerait à un
échec de la stratégie.
_Éviter_ : backtest period (confond la fenêtre de données et la fenêtre simulée).

**Zero Look-Ahead** :
Règle d'exécution du simulateur : un signal au close(i) n'est rempli qu'à
l'open(i+1), frais et slippage inclus. Le dernier signal est jeté, comme en live.
_Éviter_ : fill au close.

**Gap to DCA** :
L'écart en dollars entre la valeur finale de la stratégie et celle du baseline,
tracé jour par jour. Au-dessus de zéro, le timing a gagné de l'argent ; en
dessous, il en a perdu. C'est le même fait que l'Equity Alpha, en dollars au lieu
d'un pourcentage, ce qui rend lisible un écart de 3 % sur une courbe qui monte de
300 %.
_Éviter_ : spread, delta, écart (toujours en dollars, jamais en sats).

**Money Split** :
La valeur finale d'une stratégie décomposée en trois parts qui reconcilient au
cent : le capital versé, le résultat brut du marché, les frais. Le résultat du
marché est le résidu (valeur finale − versé + frais), donc une barre ne peut pas
contredire le total affiché ailleurs dans la page.
_Éviter_ : waterfall breakdown, P&L split.
