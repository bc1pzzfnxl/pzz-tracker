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
pas un accent.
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

**Step** :
Une des trois questions du Benchmark - Strategy, Money, Results - affichée seule
dans sa carte. Le stepper dit où l'on est et permet d'y revenir sans condition ;
le résultat est la destination du parcours, pas un aperçu permanent des réglages.
_Éviter_ : tab, écran, wizard (c'est le parcours entier, pas l'étape).

**Profile Row** :
La ligne dépliable d'une stratégie façon database view : fermée, elle dit ce
qu'elle est (tag, règle, alpha, nombre de trades) ; dépliée, elle montre sa
courbe, comment elle trade et porte ses vrais réglages, plus `Choose`. Plusieurs
lignes peuvent être ouvertes à la fois ; déplier c'est inspecter, `Choose` c'est
décider.
_Éviter_ : strategy pill, flip tile, preset, card.

**Money mode** :
La seule question du modèle monétaire - Invest now, Invest weekly, Both. La
baseline en découle (`LUMP_SUM` pour un achat unique, `PURE_DCA` dès qu'il y a des
dépôts hebdomadaires), donc il n'y a plus de « DCA style » séparé.
_Éviter_ : lump sum toggle, contribution type.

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
(vsize par type de script, fee, net conservé, part du sweep). Répond à « est-ce le
moment de consolider ? », avec avertissements dust et propriété commune. Toujours
une simulation : rien n'est construit ni diffusé.
_Éviter_ : sweep (terme d'exchange), batching.

## Benchmark

**Sats Alpha** :
`(sats stratégie − sats baseline) / sats baseline × 100`. Le KPI primaire :
le market timing a-t-il accumulé plus de sats que le DCA imbécile ?
_Éviter_ : alpha tout court (préciser sats ou equity).

**Equity Alpha** :
La même comparaison sur la valeur fiat finale. Le timing peut gagner en
dollars (vendu avant une chute) tout en perdant en sats, et inversement.
_Éviter_ : ROI (qui ignore les injections périodiques).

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
