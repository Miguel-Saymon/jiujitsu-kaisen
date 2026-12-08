export function getNumericBonus(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

export function formatBonus(value) {
  const number = getNumericBonus(value);
  return number >= 0 ? `+${number}` : `${number}`;
}

export function buildD20Formula(bonus = 0) {
  const numericBonus = getNumericBonus(bonus);

  if (numericBonus === 0) {
    return "1d20";
  }

  return `1d20 ${formatBonus(numericBonus)}`;
}

export function getNaturalD20Result(roll) {
  const d20 = roll?.dice?.find(die => die.faces === 20);
  if (!d20) return null;

  const activeResults = d20.results?.filter(result => result.active !== false) ?? [];

  return activeResults.reduce((highest, result) => {
    const value = Number(result.result);
    if (!Number.isFinite(value)) return highest;
    return highest === null ? value : Math.max(highest, value);
  }, null);
}
