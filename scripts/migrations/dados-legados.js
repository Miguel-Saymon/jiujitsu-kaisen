import { obterAjustesCadastro, aplicarAjustesCadastro } from "../items/normalizar-item.js";
import { obterChaveLegada, obterChavesConvertidas } from "../items/colecoes-legadas.js";

const CUSTOS_FEITICO = [0, 2, 5, 8, 12, 20];
const NUMERICO = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const TEXTO = v => typeof v === "string" ? v : "";

const LISTAS = {
  character: [
    ["tecnicas.aptidoesLista", "aptidao"],
    ["tecnicas.feiticosLista", "feitico"],
    ["combate.habilidades", "talento"]
  ],
  invocacao: [
    ["habilidadesLista", "outra"],
    ["acoesLista", "acao"]
  ]
};

function converterRegistro(dados, categoria) {
  const name = TEXTO(dados?.nome ?? dados?.name).trim();
  if (!name) return null;
  const system = { descricao: TEXTO(dados.descricao), fonte: TEXTO(dados.fonte) };

  if (categoria === "feitico") {
    const nivel = Number(dados.nivel);
    if (!Number.isInteger(nivel) || nivel < 0 || nivel > 5) return null;
    system.feitico = {
      nivel, custoPE: dados.custoPE == null || dados.custoPE === "" ? CUSTOS_FEITICO[nivel] : NUMERICO(dados.custoPE),
      ...Object.fromEntries(["tipo", "conjuracao", "alcance", "alvo", "area", "duracao", "teste", "resistencia", "dados", "bonusDano"]
        .map(campo => [campo, TEXTO(dados[campo])]))
    };
    return { name, type: "feitico", system };
  }
  if (categoria === "acao" && dados.tipo === "ataque") {
    const formula = TEXTO(dados.dano?.formula ?? dados.dano ?? dados.formula).trim();
    if (!/^\d*d\d+(?:\s*[+-]\s*\d+)?$/i.test(formula)) return null;
    system.arma = {
      ataque: { bonus: NUMERICO(dados.bonus), atributo: TEXTO(dados.atributo) },
      danos: { dano1: { formula, atributo: TEXTO(dados.dano?.atributo), tipo: TEXTO(dados.tipoDano) } }
    };
    return aplicarAjustesCadastro({ name, type: "arma", system });
  }
  if (categoria === "acao" && dados.tipo !== "habilidade") {
    const classe = dados.categoria ?? dados.tipo;
    if (!["acao", "simples", "complexa", "reacao", "caracteristica", "dote"].includes(classe)) return null;
    system.acao = Object.fromEntries(["execucao", "uso", "custo", "rodada", "alcance", "area", "alvo", "ataque", "dano", "tipoDano", "critico"]
      .map(campo => [campo, TEXTO(dados[campo])]));
    system.acao.categoria = ["caracteristica", "dote"].includes(classe) ? classe : "acao";
    if (classe !== "acao") system.acao.tipo = classe;
    return { name, type: "acao", system };
  }

  system.habilidade = {
    categoria: categoria === "acao" ? "outra" : categoria,
    nivel: NUMERICO(dados.nivel), atual: NUMERICO(dados.atual), max: NUMERICO(dados.max),
    custo: String(dados.custo ?? ""), tipo: TEXTO(dados.tipo), requisitos: TEXTO(dados.requisitos), execucao: TEXTO(dados.execucao)
  };
  return { name, type: "habilidade", system };
}

export function planejarDadosLegados(actor) {
  const pendentes = [];
  const criar = [];
  const chaves = obterChavesConvertidas(actor.items);
  for (const [path, categoria] of LISTAS[actor.type] ?? []) {
    const lista = path.split(".").reduce((valor, campo) => valor?.[campo], actor.system);
    for (const [chave, entrada] of Object.entries(lista ?? {})) {
      if (path === "combate.habilidades" && !/^habilidade\d+$/.test(chave)) continue;
      const id = obterChaveLegada(path, chave, entrada, Array.isArray(lista));
      if (chaves.has(id)) continue;
      const doc = id && converterRegistro(entrada, categoria);
      if (!doc) {
        pendentes.push({ path, nome: entrada?.nome ?? entrada?.name ?? chave });
        continue;
      }
      doc.flags = { "jiujitsu-kaisen": { chaveLegada: id } };
      criar.push(doc);
      chaves.add(id);
    }
  }
  const atualizar = Array.from(actor.items ?? [], item => ({ _id: item.id, ...obterAjustesCadastro(item) }))
    .filter(changes => Object.keys(changes).length > 1);
  return { criar, atualizar, pendentes };
}

export function planejarReparoTreinos(actor) {
  if (actor.type !== "character") return null;
  const niveis = actor.system.progressao?.niveis;
  const fonte = niveis?.find(entrada => Number(entrada.nivel) === 1);
  const registro = fonte?.treinosConcedidos;
  if (!Array.isArray(registro?.pericias) || registro.campoPericia) return null;

  const pericias = actor.system.pericias ?? {};
  const treinar = [...new Set(registro.pericias)].filter(chave => /^[a-z0-9]+$/i.test(chave)
    && Object.hasOwn(pericias, chave) && !pericias[chave]?.treinado);
  const update = Object.fromEntries(treinar.map(chave => [`system.pericias.${chave}.treinado`, true]));
  update["system.progressao.niveis"] = niveis.map(nivel => nivel === fonte ? {
    ...nivel,
    treinosConcedidos: { ...registro, pericias: treinar, campoPericia: "treinado" }
  } : nivel);
  return { update, treinar };
}

// Execute primeiro com dryRun: true. Faça backup antes de usar dryRun: false.
export async function migrarDadosLegados({ dryRun = true } = {}) {
  if (!game.user?.isGM) throw new Error("Somente o Mestre pode migrar os dados.");
  const documentos = new Map(Array.from(game.actors, actor => [actor.uuid, actor]));
  for (const cena of game.scenes ?? []) {
    for (const token of cena.tokens ?? []) {
      if (!token.actorLink && token.actor) documentos.set(token.actor.uuid, token.actor);
    }
  }
  const relatorio = [];
  for (const actor of documentos.values()) {
    const { criar, atualizar, pendentes } = planejarDadosLegados(actor);
    const reparar = planejarReparoTreinos(actor);
    if (!criar.length && !atualizar.length && !pendentes.length && !reparar) continue;
    if (!dryRun) {
      if (criar.length) await actor.createEmbeddedDocuments("Item", criar);
      if (atualizar.length) await actor.updateEmbeddedDocuments("Item", atualizar);
      if (reparar) await actor.update(reparar.update);
    }
    relatorio.push({ ator: actor.name, uuid: actor.uuid, criar: criar.length, atualizar: atualizar.length, periciasReparadas: reparar?.treinar ?? [], pendentes });
  }
  return { dryRun, relatorio };
}
