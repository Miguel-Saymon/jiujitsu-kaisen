// Livro v2.5.2, pp. 18, 45–47, 173 e 199.
export const ATRIBUTOS_FIXOS = [15, 14, 13, 12, 10, 8];
export const CUSTOS_ATRIBUTOS = { 8: -2, 9: -1, 10: 0, 11: 2, 12: 3, 13: 4, 14: 5, 15: 7 };

export function validarDistribuicao(metodo, valores, rolados = []) {
  if (valores.length !== 6 || valores.some(valor => !Number.isInteger(valor))) {
    return "Preencha os seis atributos com números inteiros.";
  }
  const iguais = (a, b) => [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();
  if (metodo === "fixos") return iguais(valores, ATRIBUTOS_FIXOS) ? "" : "Distribua os valores 15, 14, 13, 12, 10 e 8, uma vez cada.";
  if (metodo === "rolagem") {
    return iguais(valores, rolados) ? "" : "Role os seis valores e distribua cada resultado uma vez.";
  }
  if (metodo === "pontos") {
    if (valores.some(valor => !Object.hasOwn(CUSTOS_ATRIBUTOS, valor))) return "A compra por pontos permite valores entre 8 e 15.";
    return valores.reduce((soma, valor) => soma + CUSTOS_ATRIBUTOS[valor], 0) <= 17 ? "" : "A distribuição ultrapassa os 17 pontos disponíveis.";
  }
  return "Escolha um método de criação.";
}

export function obterMarcosProgressao(nivel, { restringido = false, especializacao = "", nivelEspecializacao = 0 } = {}) {
  if (!Number.isInteger(nivel) || nivel < 1) return [];
  if (nivel > 20) return ["Progressão acima do nível 20 · benefícios definidos pela mesa."];
  const marcos = nivel === 1
    ? ["Escolher especialização, treinamentos e habilidades-base (pp. 44–45).", "Conferir bônus de origem e equipamentos iniciais (pp. 22–24)."]
    : ["Escolher uma habilidade de especialização ou um talento (p. 46)."];
  if (nivel > 1 && nivelEspecializacao === 1) {
    marcos.push("Nova especialização · registrar suas habilidades-base (p. 47).");
  }
  if (!restringido && nivel > 1) marcos.push("Escolher uma aptidão amaldiçoada (p. 46).");
  if (nivel % 4 === 0) marcos.push("Distribuir 2 pontos de atributos (p. 46).");
  if ([5, 9, 13, 17].includes(nivel)) marcos.push("Bônus de treinamento aumenta em 1 (p. 46).");
  if (nivel === 10) marcos.push("Escolher uma perícia para a maestria (p. 46).");
  if (!restringido && nivel % 2 === 0) {
    marcos.push(nivel % 10 === 0 ? "Distribuir 2 aumentos em níveis de aptidão (p. 173)." : "Distribuir 1 aumento em nível de aptidão (p. 173).");
  }
  if (!restringido) {
    if (nivel === 1) marcos.push("Com técnica: registrar 2 feitiços iniciais, antes dos benefícios de origem (p. 199).");
    else if (nivel % 2 === 0) marcos.push(nivel % 10 === 0
      ? "Com técnica: escolher 2 feitiços, considerando o acesso por nível (p. 199)."
      : "Com técnica: escolher 1 feitiço, considerando o acesso por nível (p. 199).");
    else if (especializacao === "especialistaTecnica") marcos.push("Conjuração Aprimorada · conferir o feitiço do nível (p. 79).");
  } else if (nivel % 4 === 0) marcos.push("Escolher uma Dádiva do Céu (p. 114).");
  return marcos;
}
