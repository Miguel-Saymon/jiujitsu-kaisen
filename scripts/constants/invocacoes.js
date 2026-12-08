// Feiticeiros & Maldições v2.5.2, pp. 260–263.
export const GRAUS_INVOCACAO = {
  4: { custo: 2, pontos: 10, maxAtributo: 16, pvBase: 10, con: 0.5, nivel: 1, pv: "10 + metade da CON + nível do usuário", defesa: 10, pericias: 1, acoes: 2 },
  3: { custo: 4, pontos: 15, maxAtributo: 20, pvBase: 25, con: 0.5, nivel: 1, pv: "25 + metade da CON + nível do usuário", defesa: 12, pericias: 1, acoes: 2 },
  2: { custo: 6, pontos: 20, maxAtributo: 24, pvBase: 40, con: 1, nivel: 1, pv: "40 + CON + nível do usuário", defesa: 16, pericias: 2, acoes: 3 },
  1: { custo: 8, pontos: 30, maxAtributo: 26, pvBase: 60, con: 1, nivel: 1.5, pv: "60 + CON + 1,5 × nível do usuário", defesa: 20, pericias: 2, acoes: 3 },
  especial: { custo: 12, pontos: 40, maxAtributo: 30, pvBase: 80, con: 1, nivel: 2, pv: "80 + CON + 2 × nível do usuário", defesa: 24, pericias: 3, acoes: 4 }
};

export const TIPOS_INVOCACAO = {
  shikigami: "Shikigami",
  corpoAmaldicoado: "Corpo Amaldiçoado",
  maldicaoDomada: "Maldição Domada"
};
