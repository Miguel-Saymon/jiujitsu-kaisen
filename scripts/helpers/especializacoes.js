import { ESPECIALIZACAO_CHAVES } from "../constants/especializacoes.js";
import { RECURSOS } from "../constants/recursos.js";
import { ATRIBUTOS } from "../constants/atributos.js";

export const ESPECIALIZACOES = {
  [ESPECIALIZACAO_CHAVES.LUTADOR]: {
    nome: "Lutador",
    pvInicial: 12,
    dadoPV: 10,
    pvFixoPorNivel: 6,
    recursoInicial: 4,
    recursoPorNivel: 4,
    atributosChave: [ATRIBUTOS.FORCA, ATRIBUTOS.DESTREZA],
    requisitosMulticlasse: [ATRIBUTOS.FORCA, ATRIBUTOS.DESTREZA],
    atributoRecurso: [],
    recurso: RECURSOS.PE
  },

  [ESPECIALIZACAO_CHAVES.ESPECIALISTA_COMBATE]: {
    nome: "Especialista em Combate",
    pvInicial: 12,
    dadoPV: 10,
    pvFixoPorNivel: 6,
    recursoInicial: 4,
    recursoPorNivel: 4,
    atributosChave: [ATRIBUTOS.FORCA, ATRIBUTOS.DESTREZA, ATRIBUTOS.SABEDORIA],
    requisitosMulticlasse: [ATRIBUTOS.FORCA, ATRIBUTOS.DESTREZA],
    atributoRecurso: [],
    recurso: RECURSOS.PE
  },

  [ESPECIALIZACAO_CHAVES.ESPECIALISTA_TECNICA]: {
    nome: "Especialista em Técnica",
    pvInicial: 10,
    dadoPV: 8,
    pvFixoPorNivel: 5,
    recursoInicial: 6,
    recursoPorNivel: 6,
    atributosChave: [ATRIBUTOS.INTELIGENCIA, ATRIBUTOS.SABEDORIA],
    requisitosMulticlasse: [ATRIBUTOS.INTELIGENCIA, ATRIBUTOS.SABEDORIA],
    atributoRecurso: [
      ATRIBUTOS.INTELIGENCIA,
      ATRIBUTOS.SABEDORIA
    ],
    recurso: RECURSOS.PE
  },

  [ESPECIALIZACAO_CHAVES.CONTROLADOR]: {
    nome: "Controlador",
    pvInicial: 10,
    dadoPV: 8,
    pvFixoPorNivel: 5,
    recursoInicial: 5,
    recursoPorNivel: 5,
    atributosChave: [ATRIBUTOS.PRESENCA, ATRIBUTOS.SABEDORIA],
    requisitosMulticlasse: [ATRIBUTOS.PRESENCA, ATRIBUTOS.SABEDORIA],
    atributoRecurso: [
      ATRIBUTOS.PRESENCA,
      ATRIBUTOS.SABEDORIA
    ],
    recurso: RECURSOS.PE
  },

  [ESPECIALIZACAO_CHAVES.SUPORTE]: {
    nome: "Suporte",
    pvInicial: 10,
    dadoPV: 8,
    pvFixoPorNivel: 5,
    recursoInicial: 5,
    recursoPorNivel: 5,
    atributosChave: [ATRIBUTOS.PRESENCA, ATRIBUTOS.SABEDORIA],
    requisitosMulticlasse: [ATRIBUTOS.PRESENCA, ATRIBUTOS.SABEDORIA],
    atributoRecurso: [
      ATRIBUTOS.PRESENCA,
      ATRIBUTOS.SABEDORIA
    ],
    recurso: RECURSOS.PE
  },

  [ESPECIALIZACAO_CHAVES.RESTRINGIDO]: {
    nome: "Restringido",
    pvInicial: 16,
    dadoPV: 12,
    pvFixoPorNivel: 7,
    recursoInicial: 4,
    recursoPorNivel: 4,
    atributosChave: [ATRIBUTOS.FORCA, ATRIBUTOS.DESTREZA, ATRIBUTOS.CONSTITUICAO, ATRIBUTOS.INTELIGENCIA, ATRIBUTOS.SABEDORIA, ATRIBUTOS.PRESENCA],
    requisitosMulticlasse: [],
    atributoRecurso: [],
    recurso: RECURSOS.ESTAMINA
  }
};

export function obterEspecializacao(chave) {
  return Object.hasOwn(ESPECIALIZACOES, chave) ? ESPECIALIZACOES[chave] : null;
}

export function obterOpcoesEspecializacao() {
  return Object.entries(ESPECIALIZACOES).reduce((opcoes, [chave, dados]) => {
    opcoes[chave] = dados.nome;
    return opcoes;
  }, {});
}

export function personagemEhRestringido(system) {
  const niveis = system.progressao?.niveis ?? [];

  return niveis.some((nivel) =>
  nivel.especializacao === ESPECIALIZACAO_CHAVES.RESTRINGIDO
  );
}

export function personagemTemProgressao(system) {
  const niveis = system.progressao?.niveis ?? [];

  return niveis.length > 0;
}

export function podeEscolherEspecializacao(system, especializacao) {
  const regra = obterEspecializacao(especializacao);
  if (!regra) return false;
  const niveis = system.progressao?.niveis ?? [];
  if (!niveis.length) return true;
  if (personagemEhRestringido(system)) return especializacao === ESPECIALIZACAO_CHAVES.RESTRINGIDO;
  if (especializacao === ESPECIALIZACAO_CHAVES.RESTRINGIDO) return false;
  if (niveis.some(nivel => nivel.especializacao === especializacao)) return true;

  // Livro, pp. 47, 49, 63, 78, 90 e 102.
  return regra.requisitosMulticlasse.some(chave => {
    const atributo = system.atributos?.[chave];
    return Number(atributo?.valorEfetivo ?? atributo?.valor) >= 16;
  });
}

export function obterOpcoesEspecializacaoValidas(system) {
  return Object.entries(ESPECIALIZACOES).reduce(
    (opcoes, [chave, dados]) => {
      if (podeEscolherEspecializacao(system, chave)) {
        opcoes[chave] = dados.nome;
      }

      return opcoes;
    },
    {}
  );
}
