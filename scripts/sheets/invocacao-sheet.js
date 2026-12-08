import { podeEditarFicha } from "../helpers/permissoes.js";
import { obterChavesConvertidas, filtrarRegistrosLegados } from "../items/colecoes-legadas.js";
import { GRAUS_INVOCACAO, TIPOS_INVOCACAO } from "../constants/invocacoes.js";
import { calcularBasesInvocacao, calcularBonusPericiaInvocacao } from "../calculations/invocacoes.js";
import { ALCANCES } from "../items/item-config.js";
import { importarItemSoltoNoActor } from "../helpers/structured-item-drop.js";
import { registerInvocacaoListener } from "../listeners/invocacao-listener.js";

const ATRIBUTOS = {
  forca: "Força",
  destreza: "Destreza",
  constituicao: "Constituição",
  inteligencia: "Inteligência",
  sabedoria: "Sabedoria",
  presenca: "Presença"
};

const PERICIAS_INVOCACAO = [
  ["atletismo", "Atletismo", "forca"],
  ["acrobacia", "Acrobacia", "destreza"],
  ["furtividade", "Furtividade", "destreza"],
  ["prestidigitacao", "Prestidigitação", "destreza"],
  ["feiticaria", "Feitiçaria", "inteligencia"],
  ["historia", "História", "inteligencia"],
  ["investigacao", "Investigação", "inteligencia"],
  ["oficio1", "Ofício", "inteligencia", true],
  ["oficio2", "Ofício", "inteligencia", true],
  ["tecnologia", "Tecnologia", "inteligencia"],
  ["teologia", "Teologia", "inteligencia"],
  ["direcao", "Direção", "sabedoria"],
  ["intuicao", "Intuição", "sabedoria"],
  ["medicina", "Medicina", "sabedoria"],
  ["ocultismo", "Ocultismo", "sabedoria"],
  ["percepcao", "Percepção", "sabedoria"],
  ["sobrevivencia", "Sobrevivência", "sabedoria"],
  ["enganacao", "Enganação", "presenca"],
  ["intimidacao", "Intimidação", "presenca"],
  ["performance", "Performance", "presenca"],
  ["persuasao", "Persuasão", "presenca"]
];

export class JKInvocacaoSheet extends foundry.appv1.sheets.ActorSheet {
  async _onDropItem(event, data) {
    if (!podeEditarFicha(this)) return;
    const criado = await importarItemSoltoNoActor(this.actor, data);
    if (criado || !podeEditarFicha(this)) return criado;
    return super._onDropItem(event, data);
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["jiujitsu-kaisen", "sheet", "actor", "invocacao-sheet"],
      template: "systems/jiujitsu-kaisen/templates/invocacao-sheet.hbs",
      width: 860,
      height: 710,
      resizable: true,
      tabs: [
        {
          navSelector: ".jk-invocacao-tabs",
          contentSelector: ".jk-invocacao-sheet-body",
          initial: "principal"
        }
      ]
    });
  }

  getData() {
    const context = super.getData();
    context.system = this.actor.system;
    const montagem = context.system.montagem ?? {};
    const grauEscolhido = context.system.grau;
    const grau = Object.hasOwn(GRAUS_INVOCACAO, grauEscolhido) ? GRAUS_INVOCACAO[grauEscolhido] : null;
    context.referenciaGrau = grau;
    context.tiposInvocacao = TIPOS_INVOCACAO;
    context.basesInvocacao = calcularBasesInvocacao(context.system);
    context.custoInvocacao = grau ? Math.max(0, grau.custo + (Number(montagem.ajusteCustoPE) || 0)) : null;

    context.atributosInvocacao = Object.entries(this.actor.system.atributos ?? {}).map(([key, atributo]) => {
      const valor = Number(atributo?.valor ?? 10);

      return {
        key,
        nome: ATRIBUTOS[key] ?? key,
        valor,
        modificador: Math.floor((valor - 10) / 2)
      };
    });

    const configuracaoResistencias = [
      ["astucia", "Astúcia", "inteligencia", "INT"],
      ["fortitude", "Fortitude", "constituicao", "CON"],
      ["integridade", "Integridade", "constituicao", "CON"],
      ["reflexos", "Reflexos", "destreza", "DES"],
      ["vontade", "Vontade", "sabedoria", "SAB"]
    ];

    context.resistenciasInvocacao = configuracaoResistencias.map(([key, nome, atributoKey, atributoLabel]) => {
      const valorAtributo = Number(this.actor.system.atributos?.[atributoKey]?.valor ?? 10);
      const modificador = Math.floor((valorAtributo - 10) / 2);
      const outros = Number(this.actor.system.testesResistencia?.[key]?.outros ?? 0);

      return {
        key,
        nome,
        atributoKey,
        atributoLabel,
        modificador,
        outros,
        total: modificador + outros,
        podeTreinar: key !== "integridade"
      };
    });

    const periciasRaw = this.actor.system.pericias ?? {};
    const periciasLegadas = Array.isArray(periciasRaw);

    context.periciasInvocacao = PERICIAS_INVOCACAO.map(([key, nome, atributoPadrao, customizavel], index) => {
      const pericia = periciasLegadas
        ? (periciasRaw[index] ?? {})
        : (periciasRaw[key] ?? {});
      const atributoKey = String(pericia?.atributo || atributoPadrao);
      const valorAtributo = Number(this.actor.system.atributos?.[atributoKey]?.valor ?? 10);
      const modificador = Math.floor((valorAtributo - 10) / 2);
      const outros = Number(pericia?.outros ?? 0);

      return {
        key,
        dataPath: periciasLegadas ? String(index) : key,
        nome,
        atributo: atributoKey,
        outros,
        customizavel: Boolean(customizavel),
        customNome: String(pericia?.customNome ?? ""),
        treinada: Boolean(montagem.periciasTreinadas?.[key]),
        bonus: modificador + outros + calcularBonusPericiaInvocacao(montagem, montagem.periciasTreinadas?.[key])
      };
    }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    context.invocacaoAtaques = [...(this.actor.items ?? [])]
      .filter(item => item.type === "arma")
      .sort((a, b) => Number(a.sort ?? 0) - Number(b.sort ?? 0))
      .map(item => ({
        id: item.id,
        nome: item.name,
        dano: obterDanos(item),
        critico: obterCritico(item),
        alcance: ALCANCES.find(opcao => opcao.value === item.system?.arma?.alcance)?.label ?? item.system?.arma?.alcance ?? ""
      }));

    const acoes = Array.from(this.actor.items ?? [])
      .filter(item => item.type === "acao")
      .sort((a, b) => Number(a.sort ?? 0) - Number(b.sort ?? 0))
      .map(item => {
        const { categoria, tipo, execucao, custo, alcance } = item.system?.acao ?? {};
        return { id: item.id, nome: item.name, categoria, tipo, execucao, custo, alcance };
      });
    const ehCaracteristica = entrada => entrada.categoria === "caracteristica" || entrada.tipo === "caracteristica";
    context.caracteristicasInvocacao = acoes.filter(ehCaracteristica);
    const ativas = acoes.filter(entrada => !ehCaracteristica(entrada));
    context.gruposAcoesInvocacao = [
      { chave: "complexa", nome: "Ações complexas" },
      { chave: "simples", nome: "Ações simples" },
      { chave: "reacao", nome: "Reações" }
    ].map(grupo => ({
      ...grupo,
      entradas: ativas.filter(entrada => entrada.tipo === grupo.chave)
    })).filter(grupo => grupo.entradas.length);
    const outras = ativas.filter(entrada => !["complexa", "simples", "reacao"].includes(entrada.tipo));
    if (outras.length) context.gruposAcoesInvocacao.push({ nome: "Outras ações", entradas: outras });

    context.invocacaoHabilidadesItems = [...(this.actor.items ?? [])]
      .filter(item => item.type === "habilidade")
      .sort((a,b) => Number(a.sort ?? 0) - Number(b.sort ?? 0))
      .map(item => ({ id: item.id, nome: item.name, execucao: item.system?.habilidade?.execucao ?? "", descricao: item.system?.descricao ?? "" }));

    const chavesConvertidas = obterChavesConvertidas(this.actor.items);
    context.invocacaoHabilidades = normalizarColecao(filtrarRegistrosLegados(
      this.actor.system.habilidadesLista, "habilidadesLista", chavesConvertidas
    ))
      .sort((a, b) => Number(a.ordem ?? 0) - Number(b.ordem ?? 0));
    context.mostrarHabilidades = context.editable
      || context.invocacaoHabilidadesItems.length > 0 || context.invocacaoHabilidades.length > 0;

    context.invocacaoAcoesLegadas = prepararAcoesLegadas(filtrarRegistrosLegados(
      this.actor.system.acoesLista, "acoesLista", chavesConvertidas
    ));
    context.opcoesAtributosInvocacao = ATRIBUTOS;
    return context;
  }

  activateListeners(html) {
    super.activateListeners(html);
    registerInvocacaoListener(this, html);

    if (this._jkInvocacaoReturnTab) {
      this._tabs?.[0]?.activate?.(this._jkInvocacaoReturnTab);
      this._jkInvocacaoReturnTab = null;
    }
  }
}

function prepararAcoesLegadas(acoesLista) {
  return normalizarColecao(acoesLista).map((registro, indice) => {
    const { nome, tipo, execucao, descricao } = registro ?? {};
    return {
      nome: typeof nome === "string" && nome.trim() ? nome.trim() : `Registro ${indice + 1}`,
      tipo: typeof tipo === "string" ? tipo : "",
      execucao: typeof execucao === "string" ? execucao : "",
      descricao: typeof descricao === "string" ? descricao : "",
      dados: JSON.stringify(registro, null, 2)
    };
  });
}

function obterDanos(item) {
  const danos = item.system?.arma?.danos;
  if (danos && typeof danos === "object") {
    const formulas = Object.values(danos)
      .map(dano => String(dano?.formula ?? "").trim())
      .filter(Boolean);
    if (formulas.length) return formulas.join(" + ");
  }

  return String(item.system?.arma?.dano?.formula ?? "").trim() || "—";
}

function obterCritico(item) {
  const margem = Number(item.system?.arma?.critico?.margem ?? 20);
  const multiplicador = Number(item.system?.arma?.critico?.multiplicador ?? 2);
  return `${margem}/${multiplicador}x`;
}

function normalizarColecao(valor) {
  if (Array.isArray(valor)) return valor;
  if (valor && typeof valor === "object") return Object.values(valor);
  return [];
}


