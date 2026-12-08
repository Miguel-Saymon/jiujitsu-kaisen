import { GRAUS_INVOCACAO } from "../constants/invocacoes.js";
import { obterModificadorAtributo } from "../helpers/atributos.js";

function numeroPreenchido(valor) {
  if (valor == null || String(valor).trim() === "") return null;
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= 0 ? numero : null;
}

// Livro v2.5.2, pp. 261 e 365. As referências são aplicadas somente sob confirmação.
export function calcularBasesInvocacao(system) {
  const grau = Object.hasOwn(GRAUS_INVOCACAO, system.grau) ? GRAUS_INVOCACAO[system.grau] : null;
  const nivel = numeroPreenchido(system.montagem?.nivelUsuario);
  const bonus = numeroPreenchido(system.montagem?.bonusTreinamentoUsuario);
  const con = numeroPreenchido(system.atributos?.constituicao?.valor);
  if (!grau || nivel === null || nivel < 1 || con === null || bonus === null) return null;

  return {
    pv: grau.pvBase + Math.floor(con * grau.con) + Math.floor(nivel * grau.nivel),
    defesa: grau.defesa + obterModificadorAtributo(system, "destreza") + bonus
  };
}

// Livro v2.5.2, p. 262. Os ajustes de Ataques e Resistências permanecem a cargo da mesa.
export function calcularBonusPericiaInvocacao(montagem, treinada) {
  const nivel = numeroPreenchido(montagem?.nivelControlador);
  const bonus = numeroPreenchido(montagem?.bonusTreinamentoUsuario);
  if (nivel === null || bonus === null) return 0;
  return Math.floor(nivel / 2) + (treinada ? bonus : 0);
}
