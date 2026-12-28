/* Tous les seuils de Fougue, au même endroit. Ce sont des hypothèses de départ, NON VALIDÉES : rien ne prouve qu'elles gagnent.
 * Poids, score d'entrée, stop et stop suiveur viennent du brief du propriétaire. Le reste a été choisi avant de regarder le moindre gain. */
(function (root) {
'use strict';
const MIN = 60e3, HOUR = 60 * MIN;
root.FOUGUE = {
  capital: 1000, stake: 20, positions: 5,             // argent fictif, en $
  dayLoss: 0.10, freeze: 0.50,                        // pause jusqu'au lendemain ; gel complet de la poche
  entry: 65,                                          // score minimal pour acheter, sur 100
  weights: {inflow: 25, newWallets: 20, whales: 20, liquidity: 20, dev: 15},
  stop: 0.25, trailFrom: 0.30, trailGap: 0.20,        // stop à -25 % ; à partir de +30 %, il suit 20 % sous le plus haut
  weak: 30, weakFor: 5 * MIN, drain: 0.5,             // vente sur signal : score sous 30 pendant 5 minutes, ou caisse à moitié vidée
  fee: 0.0125, slip: 0.01, gas: 0.15, latency: 2000,  // à chaque achat ou vente : frais de la plateforme au plus haut, glissement, réseau en $, 2 s de délai
  observe: 3 * MIN, again: 6 * HOUR, maxAge: 48 * HOUR,
  tooOld: {gecko: 3 * MIN, rug: 20 * MIN},            // au-delà, un chiffre ne compte plus : pas de score, pas d'achat
  // Chaque signal va de 0 à 1 entre ces deux bornes.
  scales: {
    flow1: [0, 0.015], flow5: [0, 0.05], speedUp: [-0.003, 0.008],  // argent net entré en 1 et 5 min, en part de la caisse ; accélération
    buyers: [10, 400], buyersOnly: [0.2, 0.7],        // portefeuilles qui n'ont fait qu'acheter en 5 min : leur nombre, et leur part
    top10: [5, 30], top10Rise: [0, 4],                // % détenu par les 10 premiers porteurs, et sa hausse depuis le début du suivi
    churnLow: [0.15, 0.6], churnHigh: [3, 30], depth: [20000, 250000],  // échanges d'une heure / caisse : ni mort, ni emballé ; taille de la caisse en $
    devShare: [1, 8],                                 // % détenu par le créateur
  },
  safety: {locked: 50, top10: 35, sellers: 10, pool: 20000, linked: 10},  // les six filtres : un seul échec bloque l'achat
};
if (typeof module !== 'undefined') module.exports = root.FOUGUE;
})(typeof window !== 'undefined' ? window : globalThis);
