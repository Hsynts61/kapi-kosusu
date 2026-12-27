#!/usr/bin/env node
/**
 * Economy Balance Simulator (Faucet vs Sink) for Kapı Koşusu 3D
 * Verifies that coin rewards (faucet) and upgrade costs (sink) stay healthy
 * across levels 1..25 without runaway inflation or unwinnable soft-locks.
 */

function computeLevelReward(levelNumber, incomeMultiplier, won) {
  const lvl = Math.max(1, Math.floor(levelNumber));
  const base = won
    ? Math.round(60 + lvl * 28 + Math.pow(lvl, 1.42) * 11)
    : Math.round(20 + lvl * 9 + Math.pow(lvl, 1.2) * 3);
  return Math.max(15, Math.round(base * Math.max(1, incomeMultiplier)));
}

function getUpgradeCost(baseCost, growth, level) {
  return Math.round(baseCost * Math.pow(growth, Math.max(0, level - 1)));
}

let coins = 0;
let squadLvl = 1;
let incomeLvl = 1;
let powerLvl = 1;
let totalEarned = 0;
let totalSpent = 0;

console.log("=== Kapı Koşusu 3D — 25 Bölüm Ekonomi Simülasyonu ===");
console.log("Bölüm | Ödül | Harcanan | Kalan Altın | Yükseltmeler (O/G/A)");
console.log("------|------|----------|-------------|---------------------");

for (let level = 1; level <= 25; level++) {
  const incomeMult = 1 + (incomeLvl - 1) * 0.25;
  const reward = computeLevelReward(level, incomeMult, true);
  coins += reward;
  totalEarned += reward;

  let spentThisLevel = 0;
  // Player buys the cheapest available upgrade while affordable
  for (let attempts = 0; attempts < 3; attempts++) {
    const options = [
      { key: "squad", cost: getUpgradeCost(45, 1.48, squadLvl), lvl: squadLvl },
      { key: "income", cost: getUpgradeCost(60, 1.52, incomeLvl), lvl: incomeLvl },
      { key: "power", cost: getUpgradeCost(55, 1.5, powerLvl), lvl: powerLvl },
    ].sort((a, b) => a.cost - b.cost);

    const cheapest = options[0];
    if (coins >= cheapest.cost) {
      coins -= cheapest.cost;
      spentThisLevel += cheapest.cost;
      totalSpent += cheapest.cost;
      if (cheapest.key === "squad") squadLvl += 1;
      else if (cheapest.key === "income") incomeLvl += 1;
      else powerLvl += 1;
    } else {
      break;
    }
  }

  console.log(
    `${String(level).padStart(5)} | ${String(reward).padStart(4)} | ${String(spentThisLevel).padStart(8)} | ${String(coins).padStart(11)} | ${squadLvl}/${powerLvl}/${incomeLvl}`
  );
}

const sinkRatio = totalSpent / Math.max(1, totalEarned);
console.log("-----------------------------------------------------");
console.log(
  `Toplam Kazanılan: ${totalEarned} | Toplam Harcanan: ${totalSpent} | Sink Oranı: ${(sinkRatio * 100).toFixed(1)}%`
);

if (sinkRatio < 0.55 || sinkRatio > 0.99) {
  console.error(
    `EKONOMİ UYARISI: Sink oranı (${(sinkRatio * 100).toFixed(1)}%) hedef aralığın (%55-%99) dışında!`
  );
  process.exit(1);
}

console.log("EKONOMİ DOĞRULAMASI: BAŞARILI (Enflasyonsuz sağlıklı eğri).");
