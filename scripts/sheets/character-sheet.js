import { podeEditarFicha, registrarEdicao } from "../helpers/permissoes.js";
import { obterChavesConvertidas, filtrarRegistrosLegados } from "../items/colecoes-legadas.js";
import { registrarGanhosIniciais } from "../listeners/ganhos-iniciais-listener.js";
import { registrarCriacaoPersonagem } from "../listeners/criacao-listener.js";
import { obterMarcosProgressao } from "../calculations/criacao.js";
import { importarItemSoltoNoActor } from "../helpers/structured-item-drop.js";
import { obterEspecializacao, obterOpcoesEspecializacao, personagemEhRestringido } from "../helpers/especializacoes.js";
import { registerLevelListener } from "../listeners/level-listener.js";
import { ATRIBUTOS_LABELS } from "../constants/atributos.js";
import { calcularEstadoIntegridade } from "../calculations/integridade.js";
import { registerAttributeListener } from "../listeners/attribute-listener.js";
import { registerSkillRolls } from "../rolls/skill-rolls.js";
import { registerResistanceRolls } from "../rolls/resistance-rolls.js";
import { registerInitiativeRolls } from "../rolls/initiative-rolls.js";
import { registerDeathSaveRolls } from "../rolls/death-save-rolls.js";
import { registerDeathSaveListener } from "../listeners/death-save-listener.js";
import { registerCombatListener } from "../listeners/combate-listener.js";
import { obterBonusTreino } from "../helpers/proficiencia.js";
import { prepararTreinamentos } from "../trainings/training-config.js";
import { registerTrainingListener } from "../trainings/training-listener.js";
import { registerTecnicasListener } from "../listeners/tecnicas-listener.js";

let temaFichaSessao;

function chaveTemaFicha() {
  return `jiujitsu-kaisen.tema-ficha.${game.world.id}.${game.user.id}`;
}

function lerTemaFicha() {
  if (temaFichaSessao) return temaFichaSessao;
  try {
    const salvo = localStorage.getItem(chaveTemaFicha());
    if (salvo === "dark" || salvo === "light") return salvo;
  } catch {
    // O seletor também funciona quando o navegador bloqueia o armazenamento.
  }
  return "light";
}

function alternarTemaFicha(event) {
  const ficha = event.currentTarget.closest(".jk-character-form");
  const escuro = ficha.dataset.jkTheme !== "dark";
  temaFichaSessao = escuro ? "dark" : "light";
  try {
    localStorage.setItem(chaveTemaFicha(), temaFichaSessao);
  } catch {
    // A preferência ainda fica disponível até recarregar a página.
  }

  for (const aberta of document.querySelectorAll(".jiujitsu-kaisen.sheet.actor .jk-character-form")) {
    aberta.dataset.jkTheme = temaFichaSessao;
    const botao = aberta.querySelector("[data-jk-theme-toggle]");
    botao?.setAttribute("aria-pressed", String(escuro));
    botao?.setAttribute("title", escuro ? "Ativar modo claro" : "Ativar modo escuro");
  }
}

export class JKCharacterSheet extends foundry.appv1.sheets.ActorSheet {
  async _onDropItem(event, data) {
    if (!podeEditarFicha(this)) return;
    const criado = await importarItemSoltoNoActor(this.actor, data);
    if (criado || !podeEditarFicha(this)) return criado;
    return super._onDropItem(event, data);
  }

  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["jiujitsu-kaisen", "sheet", "actor"],
      template: "systems/jiujitsu-kaisen/templates/character-sheet.hbs",
      width: 1000,
      height: 650,
tabs: [
  {
    navSelector: ".sheet-tabs",
    contentSelector: ".sheet-body",
    initial: "principal"
  }
]
    });
  }

atualizarDeslocamentoNaFicha(html) {
  const base = html.find('[name="system.combate.deslocamento"]').val();
  const outros = html.find('[name="system.combate.deslocamentoOutros"]').val();
  html.find(".jk-deslocamento-total").text(this.actor.calcularDeslocamento(base, outros));
}

getData() {
  const context = super.getData();

  context.system = this.actor.system;
  context.temaFichaEscuro = lerTemaFicha() === "dark";

  const { carga, perfilTecnicas, bonusTreinamentos, aptidoesEfetivas, recursosEfetivos } = this.actor.dadosDerivados;

  const periciasOrdenadas = Object.entries(context.system.pericias ?? {})
  .map(([key, pericia]) => ({
    key,
    ...pericia,
    nomeExibido: pericia.nome
  }))
  .sort((a, b) =>
    a.nomeExibido.localeCompare(b.nomeExibido, "pt-BR")
  );

  const grupos = { am: [], nz: [] };
  for (const pericia of periciasOrdenadas) {
    const nome = pericia.nomeExibido.trim().normalize("NFD");
    const faixa = /^[N-Z]/i.test(nome) ? "nz" : "am";
    grupos[faixa].push(pericia);
  }

  const faixaAtiva = this._jkFaixaPericias ?? "am";
  context.faixasPericias = [
    { chave: "am", rotulo: "A–M", ativa: faixaAtiva === "am", pericias: grupos.am },
    { chave: "nz", rotulo: "N–Z", ativa: faixaAtiva === "nz", pericias: grupos.nz }
  ];

  context.atributosPericia = ATRIBUTOS_LABELS;

  context.especializacoes = obterOpcoesEspecializacao();

  context.resumoEspecializacoes = gerarResumoEspecializacoes(
    context.system,
    context.especializacoes
  );

context.isRestringido = personagemEhRestringido(
  context.system
);
const niveis = context.system.progressao?.niveis ?? [];
const porEspecializacao = new Map();
context.historicoProgressao = niveis.map(entrada => {
  const especializacao = entrada.especializacao;
  const nivelEspecializacao = (porEspecializacao.get(especializacao) ?? 0) + 1;
  porEspecializacao.set(especializacao, nivelEspecializacao);
  return {
    ...entrada,
    nomeEspecializacao: obterEspecializacao(especializacao)?.nome ?? especializacao,
    primeiraDaEspecializacao: nivelEspecializacao === 1,
    podeDefinirTreinos: Number(entrada.nivel) === 1 && !entrada.treinosIniciaisDefinidos,
    nomeAtributoChave: ATRIBUTOS_LABELS[entrada.atributoChave ?? entrada.atributoInicial],
    marcos: obterMarcosProgressao(Number(entrada.nivel), {
      restringido: context.isRestringido, especializacao, nivelEspecializacao
    })
  };
}).reverse();
context.podeMontarAtributos = !niveis.length && !(Number(context.system.info?.nivel) > 0);


context.nomeRecursoEnergia = context.isRestringido
  ? "Pontos de Estamina"
  : "Pontos de Energia";

context.estadoIntegridade = calcularEstadoIntegridade(
  context.system
);

context.bonusTreino = obterBonusTreino(context.system);

context.treinamentos = prepararTreinamentos(context.system, bonusTreinamentos, aptidoesEfetivas);
context.bonusTreinamentos = bonusTreinamentos;
context.aptidoesEfetivas = aptidoesEfetivas;
context.recursosEfetivos = {
  pvMax: recursosEfetivos.pv.total,
  peMax: recursosEfetivos.pe.total,
  estaminaMax: recursosEfetivos.estamina.total
};

const chavesConvertidas = obterChavesConvertidas(this.actor.items);
context.combateHabilidades = prepararListaCombate(
  filtrarRegistrosLegados(context.system.combate?.habilidades, "combate.habilidades", chavesConvertidas),
  "habilidade"
);

const itensCombate = prepararItensCombate(this.actor.items);

context.combateAtaques = itensCombate.ataques;
context.combateEquipamentos = itensCombate.equipamentos;
context.combateConsumiveis = itensCombate.consumiveis;
context.combateTesouros = itensCombate.tesouros;

const itensEstruturados = prepararItensEstruturados(this.actor.items);
context.combateHabilidadesItems = itensEstruturados.habilidadesCombate;
context.tecnicasAptidoesItems = itensEstruturados.aptidoes;
context.tecnicasFeiticosItems = itensEstruturados.feiticos;

const aptidoesLista = Object.values(filtrarRegistrosLegados(
  context.system.tecnicas?.aptidoesLista, "tecnicas.aptidoesLista", chavesConvertidas
));
context.tecnicasAptidoes = aptidoesLista;
context.tecnicasTemAptidoes = aptidoesLista.length > 0 || itensEstruturados.aptidoes.length > 0;

const feiticosLista = Object.values(filtrarRegistrosLegados(
  context.system.tecnicas?.feiticosLista, "tecnicas.feiticosLista", chavesConvertidas
));

const custoPePorNivelFeitico = {
  0: 0,
  1: 2,
  2: 5,
  3: 8,
  4: 12,
  5: 20
};

context.tecnicasFeiticosGrupos = [0, 1, 2, 3, 4, 5]
  .map(nivel => ({
    nivel,
    custoPe: custoPePorNivelFeitico[nivel] ?? 0,
    feiticos: feiticosLista.filter(feitico => Number(feitico.nivel) === nivel)
  }))
  .filter(grupo => grupo.feiticos.length > 0);

context.tecnicasFeiticosItemsGrupos = [0, 1, 2, 3, 4, 5]
  .map(nivel => ({
    nivel,
    custoPe: custoPePorNivelFeitico[nivel] ?? 0,
    feiticos: itensEstruturados.feiticos.filter(feitico => Number(feitico.nivel) === nivel)
  }))
  .filter(grupo => grupo.feiticos.length > 0);

context.tecnicasTemFeiticos = context.tecnicasFeiticosGrupos.length > 0 || context.tecnicasFeiticosItemsGrupos.length > 0;

const atributoPadraoTecnicas = perfilTecnicas?.atributoPadrao ?? "presenca";
const atributoOverrideTecnicas = perfilTecnicas?.atributoOverride ?? "";
const atributoEfetivoTecnicas = perfilTecnicas?.atributoEfetivo ?? atributoPadraoTecnicas;

const atributosNomesCompletos = {
  forca: "Força",
  destreza: "Destreza",
  constituicao: "Constituição",
  inteligencia: "Inteligência",
  sabedoria: "Sabedoria",
  presenca: "Presença"
};

context.tecnicasAtributoPadrao = atributoPadraoTecnicas;
context.tecnicasAtributoPadraoLabel = atributosNomesCompletos[atributoPadraoTecnicas] ?? "Presença";
context.tecnicasAtributoOverride = atributoOverrideTecnicas;
context.tecnicasAtributoEfetivo = atributoEfetivoTecnicas;
context.tecnicasCdTecnica = perfilTecnicas?.cdTecnica ?? 10;
context.tecnicasCdAmaldicoada = perfilTecnicas?.cdAmaldicoada ?? 10;
context.tecnicasCdTecnicaOutros = perfilTecnicas?.outrosCdTecnica ?? 0;
context.tecnicasCdAmaldicoadaOutros = perfilTecnicas?.outrosCdAmaldicoada ?? 0;
context.tecnicasFeiticosConhecidos = feiticosLista.length + itensEstruturados.feiticos.length;

context.cargaAtiva = carga.ativa;
context.cargaAtual = carga.atual;
context.cargaLimite = carga.limite;
context.cargaMaxima = carga.maxima;
context.cargaPercentual = carga.percentual;
context.cargaSobrecarregado = carga.sobrecarregado;
context.cargaImpossivel = carga.impossivel;

context.deslocamentoTotal = this.actor.dadosDerivados.deslocamentoTotal;

  return context;
}

activateListeners(html) {
  super.activateListeners(html);
  html.find("[data-jk-theme-toggle]").on("click", alternarTemaFicha);

  const abasPericias = html.find("[data-jk-skill-range]");
  const paineisPericias = html.find("[data-jk-skill-panel]");
  abasPericias.on("click", event => {
    this._jkFaixaPericias = event.currentTarget.dataset.jkSkillRange;
    abasPericias.each((_, aba) => {
      aba.setAttribute("aria-pressed", String(aba.dataset.jkSkillRange === this._jkFaixaPericias));
    });
    paineisPericias.each((_, painel) => {
      painel.hidden = painel.dataset.jkSkillPanel !== this._jkFaixaPericias;
    });
  });

  const detalhesPersonagem = html.find(".jk-character-details");
  if (this._jkDetalhesPersonagemAbertos) {
    detalhesPersonagem.prop("open", true);
  }
  detalhesPersonagem.on("toggle", event => {
    this._jkDetalhesPersonagemAbertos = event.currentTarget.open;
  });

    registrarEdicao(this, html, ".jk-reset-profile-img", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    await this.actor.update({
      img: "icons/svg/mystery-man.svg"
    });
  });

    registrarEdicao(this, html, ".jk-profile-img", "click", async event => {
    event.preventDefault();

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";

    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;

      const maxSizeMB = 2;
      const maxSizeBytes = maxSizeMB * 1024 * 1024;

      if (file.size > maxSizeBytes) {
        ui.notifications.warn(`A imagem precisa ter no máximo ${maxSizeMB}MB.`);
        return;
      }

      if (!file.type.startsWith("image/")) {
        ui.notifications.warn("Selecione apenas arquivos de imagem.");
        return;
      }

      const reader = new FileReader();

      reader.onload = async readerEvent => {
        if (!podeEditarFicha(this)) return;
        const base64 = readerEvent.target.result;

        await this.actor.update({
          img: base64
        });
      };

      reader.readAsDataURL(file);
    };

    input.click();
  });

  const deathDrawer = html.find(".jk-death-drawer");

  if (this._jkDeathDrawerOpen) {
    deathDrawer.prop("open", true);
  }

  deathDrawer.on("toggle", event => {
    this._jkDeathDrawerOpen = event.currentTarget.open;
  });

  registerSkillRolls(this, html);
  registerResistanceRolls(this, html);
  registerInitiativeRolls(this, html);
  registerDeathSaveRolls(this, html);
  registerLevelListener(this, html);
  registrarCriacaoPersonagem(this, html);
  registrarGanhosIniciais(this, html);
  registerAttributeListener(this, html);
  registerDeathSaveListener(this, html);
  registerCombatListener(this, html);
  registerTrainingListener(this, html);
  registerTecnicasListener(this, html);

  html.find('[name="system.combate.deslocamento"], [name="system.combate.deslocamentoOutros"]')
    .on("input", () => this.atualizarDeslocamentoNaFicha(html));

  const returnTab = this._jkTrainingReturnTab ?? this._jkTecnicasReturnTab;
  if (returnTab) {
    const scrollTop = this._jkTrainingReturnTab
      ? (this._jkTrainingScrollTop ?? 0)
      : (this._jkTecnicasScrollTop ?? 0);
    this._jkTrainingReturnTab = null;
    this._jkTrainingScrollTop = null;
    this._jkTecnicasReturnTab = null;
    this._jkTecnicasScrollTop = null;

    requestAnimationFrame(() => {
      this._tabs?.[0]?.activate(returnTab);
      const body = this.element.find(".sheet-body")[0];
      if (body) body.scrollTop = scrollTop;
    });
  }
}

}

function gerarResumoEspecializacoes(system, especializacoes) {
  const niveis = system.progressao?.niveis ?? [];

  const contagem = {};

  const abreviacoes = {
    lutador: "Lut.",
    especialistaCombate: "Esp. Comb.",
    especialistaTecnica: "Esp. Téc.",
    controlador: "Ctrl.",
    suporte: "Sup.",
    restringido: "Restr."
  };

  for (const nivel of niveis) {
    contagem[nivel.especializacao] =
      (contagem[nivel.especializacao] ?? 0) + 1;
  }

  return Object.entries(contagem)
    .map(([chave, total]) => {
      const nome = abreviacoes[chave] ?? chave;
      return `${nome} ${total}`;
    })
    .join(" / ");
}


function capitalizarInicial(valor) {
  const texto = String(valor ?? "").trim();
  if (!texto) return "";
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

function prepararItensCombate(items) {
  const listas = {
    ataques: [],
    equipamentos: [],
    consumiveis: [],
    tesouros: []
  };

  for (const item of items ?? []) {
    const system = item.system ?? {};
    const categoria = ["arma", "equipamento", "consumivel", "tesouro"].includes(item.type) ? item.type : system.categoria ?? "";

    const base = {
      id: item.id,
      sort: Number(item.sort ?? 0),
      nome: item.name ?? "Item",
      img: item.img,
      categoria,
      equipado: Boolean(system.equipado),
      quantidade: system.quantidade ?? "",
      espacos: system.espacos ?? "",
      preco: system.preco ?? "",
      rd: system.rd ?? "",
      pvAtual: system.pv?.atual ?? "",
      pvMax: system.pv?.max ?? ""
    };

    if (categoria === "arma") {
      listas.equipamentos.push({ ...base, tipo: "Arma", defesa: "—" });
      listas.ataques.push({
        ...base,
        bonus: system.arma?.ataque?.bonus ?? "",
        dano: obterResumoDanosArma(system.arma),
        tipo: obterResumoTiposDano(system.arma),
        municaoAtual: system.arma?.municaoAtual ?? "",
        alcance: system.arma?.alcance ?? "",
        critico: formatarCriticoArma(system.arma?.critico)
      });
      continue;
    }

    if (categoria === "equipamento") {
      listas.equipamentos.push({
        ...base,
        tipo: capitalizarInicial(system.equipamento?.tipo ?? ""),
        defesa: system.equipamento?.defesa ?? "",
        penalidadeArmadura: system.equipamento?.penalidadeArmadura ?? ""
      });
      continue;
    }

    if (categoria === "consumivel") {
      listas.consumiveis.push({
        ...base,
        tipo: capitalizarInicial(system.consumivel?.tipo ?? ""),
        execucao: system.consumivel?.ativacao?.execucao ?? "",
        duracao: system.consumivel?.ativacao?.duracao ?? ""
      });
      continue;
    }

    if (categoria === "tesouro") {
      listas.tesouros.push({
        ...base,
        recipiente: system.tesouro?.recipiente ?? false
      });
    }
  }

  for (const lista of Object.values(listas)) {
    lista.sort((a, b) => (a.sort - b.sort) || a.nome.localeCompare(b.nome, "pt-BR"));
  }

  return listas;
}

function prepararItensEstruturados(items) {
  const habilidadesCombate = [];
  const aptidoes = [];
  const feiticos = [];

  for (const item of items ?? []) {
    if (item.type === "habilidade") {
      const categoria = String(item.system?.habilidade?.categoria ?? "outra");
      const base = {
        id: item.id,
        sort: Number(item.sort ?? 0),
        nome: item.name ?? "Habilidade",
        categoria,
        categoriaLabel: formatarCategoriaHabilidade(categoria),
        tipo: item.system?.habilidade?.tipo ?? "",
        nivel: Number(item.system?.habilidade?.nivel) || 0,
        custo: item.system?.habilidade?.custo ?? "",
        atual: Number(item.system?.habilidade?.atual) || 0,
        max: Number(item.system?.habilidade?.max) || 0,
        execucao: item.system?.habilidade?.execucao ?? "",
        requisitos: item.system?.habilidade?.requisitos ?? "",
        descricao: item.system?.descricao ?? ""
      };
      if (categoria === "aptidao") aptidoes.push(base);
      else habilidadesCombate.push(base);
    }

    if (item.type === "feitico") {
      feiticos.push({
        id: item.id,
        sort: Number(item.sort ?? 0),
        nome: item.name ?? "Feitiço",
        nivel: Number(item.system?.feitico?.nivel) || 0,
        custoPe: Number(item.system?.feitico?.custoPE) || 0,
        conjuracao: item.system?.feitico?.conjuracao ?? "",
        alcance: item.system?.feitico?.alcance ?? "",
        alvo: item.system?.feitico?.alvo ?? "",
        duracao: item.system?.feitico?.duracao ?? "",
        descricao: item.system?.descricao ?? ""
      });
    }
  }

  for (const lista of [habilidadesCombate, aptidoes, feiticos]) {
    lista.sort((a, b) => (a.sort - b.sort) || a.nome.localeCompare(b.nome, "pt-BR"));
  }
  return { habilidadesCombate, aptidoes, feiticos };
}

function formatarCategoriaHabilidade(categoria) {
  return ({
    talento: "Talento",
    aptidao: "Aptidão",
    especializacao: "Especialização",
    lendaria: "Lendária",
    melhoria: "Melhoria",
    outra: "Outra"
  })[categoria] ?? "Outra";
}

function formatarCriticoArma(critico) {
  const margem = Number.isFinite(Number(critico?.margem)) ? Number(critico.margem) : 20;
  const multiplicador = Number.isFinite(Number(critico?.multiplicador)) ? Number(critico.multiplicador) : 2;
  return `${margem}/${multiplicador}x`;
}

function obterResumoDanosArma(arma) {
  const danos = arma?.danos && typeof arma.danos === "object" ? arma.danos : null;
  if (!danos) return arma?.dano?.formula ?? "";

  return Object.values(danos)
    .map(dano => dano?.formula)
    .filter(Boolean)
    .join(" + ");
}

function obterResumoTiposDano(arma) {
  const danos = arma?.danos && typeof arma.danos === "object" ? arma.danos : null;
  if (!danos) return arma?.dano?.tipo ?? "";

  return [...new Set(Object.values(danos).map(dano => dano?.tipo).filter(Boolean))].join(", ");
}

function prepararListaCombate(colecao, prefixo, chavesIgnoradas = []) {
  if (!colecao || typeof colecao !== "object" || Array.isArray(colecao)) {
    return [];
  }

  const ignorar = new Set(["_empty", ...chavesIgnoradas]);

  return Object.entries(colecao)
    .filter(([key]) => {
      // Ignora chaves reservadas
      if (ignorar.has(key)) return false;
      // Ignora chaves que não seguem o padrão prefixo+número
      // Ex: "equipamentos" dentro de combate.equipamentos é lixo de schema
      const n = parseInt(String(key).replace(prefixo, ""), 10);
      return Number.isFinite(n) && n > 0;
    })
    .map(([key, item]) => ({
      key,
      ...obterPadroesListaCombate(prefixo),
      ...item
    }))
    .sort((a, b) => {
      const temOrdemA = a.ordem !== null && a.ordem !== undefined && a.ordem !== "" && Number.isFinite(Number(a.ordem));
      const temOrdemB = b.ordem !== null && b.ordem !== undefined && b.ordem !== "" && Number.isFinite(Number(b.ordem));
      const ordemA = temOrdemA ? Number(a.ordem) : obterIndiceLista(a.key, prefixo) * 1000;
      const ordemB = temOrdemB ? Number(b.ordem) : obterIndiceLista(b.key, prefixo) * 1000;
      return ordemA - ordemB || obterIndiceLista(a.key, prefixo) - obterIndiceLista(b.key, prefixo);
    });
}

function obterPadroesListaCombate(prefixo) {
  if (prefixo === "habilidade") {
    return {
      nome: "",
      ordem: null,
      atributo: "presenca",
      bonus: 0,
      atual: 0,
      max: 0,
      custo: "",
      descricao: ""
    };
  }

  if (prefixo === "ataque") {
    return {
      nome: "",
      bonus: 0,
      dano: "",
      tipo: ""
    };
  }

  return {
    nome: "",
    quantidade: 1,
    peso: "",
    cargas: "",
    notas: ""
  };
}

function obterIndiceLista(key, prefixo) {
  const indice = Number(String(key).replace(prefixo, ""));
  return Number.isInteger(indice) ? indice : 0;
}


function criarLinhaVaziaCombate(prefixo) {
  if (prefixo === "habilidade") {
    return {
      key: "habilidade1",
      nome: "",
      atributo: "presenca",
      bonus: 0,
      atual: 0,
      max: 0,
      custo: "",
      descricao: ""
    };
  }

  if (prefixo === "ataque") {
    return {
      key: "ataque1",
      nome: "",
      bonus: 0,
      dano: "",
      tipo: ""
    };
  }

  return {
    key: `${prefixo}1`,
    nome: "",
    quantidade: 1,
    peso: "",
    cargas: "",
    notas: ""
  };
}























