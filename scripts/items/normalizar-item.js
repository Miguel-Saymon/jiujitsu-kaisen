import { PROFICIENCIAS_ARMA, PROPOSITOS_ARMA, TIPOS_CONSUMIVEL, TIPOS_EQUIPAMENTO, TIPOS_DANO } from "./item-config.js";

function chave(valor) {
  return String(valor ?? "").trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function opcaoCanonica(valor, opcoes, apelidos = {}) {
  const key = chave(valor);
  return Object.hasOwn(apelidos, key) ? apelidos[key] :
    opcoes.find(opcao => chave(opcao.value) === key || chave(opcao.label) === key)?.value ?? valor;
}

const PROPOSITO = { "de arremesso": "arremesso" };
const DANO = { cortante: "corte", ct: "corte", perfurante: "perfuracao", pf: "perfuracao", im: "impacto" };

export function normalizarTipoEquipamento(tipo) {
  return opcaoCanonica(tipo, TIPOS_EQUIPAMENTO);
}

export function obterAjustesCadastro(item) {
  const system = item.system ?? {};
  const tipo = item.type === "item" ? system.categoria : item.type;
  const updates = {};
  const ajustar = (path, atual, novo) => {
    if (atual != null && atual !== novo) updates[`system.${path}`] = novo;
  };

  if (tipo === "equipamento" && system.equipamento) {
    const tipoAnterior = system.equipamento.tipo;
    ajustar("equipamento.tipo", tipoAnterior, normalizarTipoEquipamento(tipoAnterior));
  }
  if (tipo === "consumivel" && system.consumivel) {
    const anterior = system.consumivel.tipo;
    ajustar("consumivel.tipo", anterior, opcaoCanonica(anterior, TIPOS_CONSUMIVEL));
  }
  if (tipo !== "arma" || !system.arma) return updates;

  const { proficiencia, proposito, grupo, danos, dano } = system.arma;
  const propositoLegado = opcaoCanonica(proficiencia, PROPOSITOS_ARMA, PROPOSITO);
  if (propositoLegado && PROPOSITOS_ARMA.some(opcao => opcao.value === propositoLegado)) {
    const proficienciaLegada = opcaoCanonica(proposito, PROFICIENCIAS_ARMA);
    updates["system.arma.proposito"] = propositoLegado;
    if (proficienciaLegada && PROFICIENCIAS_ARMA.some(opcao => opcao.value === proficienciaLegada)) {
      updates["system.arma.proficiencia"] = proficienciaLegada;
    } else {
      updates["system.arma.proficiencia"] = "";
      if (!grupo && proposito) updates["system.arma.grupo"] = proposito;
    }
  } else {
    ajustar("arma.proficiencia", proficiencia, opcaoCanonica(proficiencia, PROFICIENCIAS_ARMA));
    ajustar("arma.proposito", proposito, opcaoCanonica(proposito, PROPOSITOS_ARMA, PROPOSITO));
  }

  if (dano) ajustar("arma.dano.tipo", dano.tipo, opcaoCanonica(dano.tipo, TIPOS_DANO, DANO));
  for (const [id, entrada] of Object.entries(danos ?? {})) {
    if (!/^[A-Za-z0-9_-]+$/.test(id) || ["__proto__", "constructor", "prototype"].includes(id) || !entrada) continue;
    ajustar(`arma.danos.${id}.tipo`, entrada.tipo, opcaoCanonica(entrada.tipo, TIPOS_DANO, DANO));
  }
  return updates;
}

export function aplicarAjustesCadastro(source, updates = obterAjustesCadastro(source)) {
  for (const [path, valor] of Object.entries(updates)) {
    const partes = path.split(".");
    const ultimo = partes.pop();
    let destino = source;
    for (const parte of partes) destino = destino[parte] ??= {};
    destino[ultimo] = valor;
  }
  return source;
}

export function opcoesComValorAtual(opcoes, valor) {
  if (!valor || opcoes.some(opcao => opcao.value === valor)) return opcoes;
  return [...opcoes, { value: valor, label: valor }];
}
