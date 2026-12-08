import { podeAtualizar, podeEditarFicha } from "../helpers/permissoes.js";
import { removerTreinosConcedidos } from "./ganhos-iniciais-listener.js";
import { ATRIBUTOS_LABELS } from "../constants/atributos.js";
import { obterEspecializacao, obterOpcoesEspecializacaoValidas, podeEscolherEspecializacao } from "../helpers/especializacoes.js";
import { calcularRecursosAoSubirNivel } from "../calculations/progressao.js";
import { obterGanhoPVAtualDoNivel } from "../calculations/recursos.js";
import { obterModificadorAtributo } from "../helpers/atributos.js";

export function registerLevelListener(sheet, html) {
  if (!podeEditarFicha(sheet)) return;
  html.find(".jk-add-level").on("click", async () => {
    abrirDialogoAdicionarNivel(sheet);
  });

  html.find(".jk-remove-level").on("click", async () => {
    confirmarRemoverUltimoNivel(sheet);
  });

  html.find(".jk-reset-progression").on("click", async () => {
    confirmarResetProgressao(sheet);
  });
}

async function abrirDialogoAdicionarNivel(sheet) {
  const actor = sheet.actor;
  const system = actor.system;

  const nivelAtual = Number(system.info?.nivel) || 0;
  const proximoNivel = nivelAtual + 1;

  const especializacoes = obterOpcoesEspecializacaoValidas(system);

  if (Object.keys(especializacoes).length === 0) {
    ui.notifications.warn("Nenhuma especialização válida disponível.");
    return;
  }

  const opcoesHtml = Object.entries(especializacoes)
    .map(([chave, nome]) => `<option value="${chave}">${nome}</option>`)
    .join("");

  new foundry.appv1.api.Dialog({
    title: `Adicionar Nível ${proximoNivel}`,
    content: `
      <form>
        <div class="form-group">
          <label>Especialização</label>
          <select name="especializacao">
            ${opcoesHtml}
          </select>
        </div>
      </form>
    `,
    buttons: {
      cancelar: {
        label: "Cancelar"
      },

      confirmar: {
        label: "Confirmar",
        callback: async (html) => {
          const especializacao =
            html.find("[name='especializacao']").val();

          if (!podeEscolherEspecializacao(actor.system, especializacao)) {
            ui.notifications.warn("A especialização escolhida não está disponível para este personagem.");
            return false;
          }
          await escolherAtributoChave(actor, { nivel: proximoNivel, especializacao });
        }
      }
    },
    default: "confirmar"
  }).render(true);
}

async function escolherAtributoChave(actor, novoNivel) {
  const { nivel, especializacao } = novoNivel;
  const regra = obterEspecializacao(especializacao);
  const niveis = actor.system.progressao?.niveis ?? [];
  const atributoConhecido = niveis.find(entrada => entrada.especializacao === especializacao && entrada.atributoChave)?.atributoChave;
  if (atributoConhecido) {
    await verificarGanhoPV(actor, { ...novoNivel, atributoChave: atributoConhecido });
    return;
  }

  const opcoes = regra.atributosChave.map(atributo =>
    `<option value="${atributo}">${ATRIBUTOS_LABELS[atributo] ?? atributo}</option>`
  ).join("");
  new foundry.appv1.api.Dialog({
    title: "Atributo-chave da especialização · Livro, p. 44",
    content: `<form><label>Atributo-chave <select name="atributoChave">${opcoes}</select></label></form>`,
    buttons: {
      continuar: {
        label: "Continuar",
        callback: async html => {
          const atributoChave = html.find('[name="atributoChave"]').val();
          if (!regra.atributosChave.includes(atributoChave)) return false;
          const novo = { ...novoNivel, atributoChave };
          if (nivel === 1) {
            if (regra.atributoRecurso.includes(atributoChave)) novo.atributoInicial = atributoChave;
            await adicionarNivel(actor, novo);
          } else {
            await verificarGanhoPV(actor, novo);
          }
        }
      },
      cancelar: { label: "Cancelar" }
    },
    default: "continuar"
  }).render(true);
}

async function verificarGanhoPV(actor, novoNivel) {
  const especializacao = obterEspecializacao(
    novoNivel.especializacao
  );

  const modCon =
    Number(actor.system.atributos?.constituicao?.mod) || 0;

  const bonusConTexto =
  `${modCon >= 0 ? "+ " : "- "}${Math.abs(modCon)} (CON)`;

  new foundry.appv1.api.Dialog({
    title: "Ganho de Pontos de Vida",

content: `
  <form>
    <div class="jk-dialog-summary">
      <p>
        <strong>Especialização:</strong>
        ${especializacao.nome}
      </p>

      <p>
        <strong>PV por rolagem:</strong>
        1d${especializacao.dadoPV} ${bonusConTexto}
      </p>

      <p>
        <strong>PV fixo:</strong>
        ${especializacao.pvFixoPorNivel} ${bonusConTexto}
      </p>
    </div>

    <hr>

    <div class="form-group">
      <label>Método</label>

      <select name="metodoPV">
        <option value="fixo">
  Valor Fixo
  (${especializacao.pvFixoPorNivel + modCon} PV)
</option>

<option value="rolagem">
  Rolar 1d${especializacao.dadoPV}
  ${bonusConTexto}
</option>

<option value="vantagem">
    Rolar 2d${especializacao.dadoPV}
    (melhor resultado)
    ${bonusConTexto}
</option>
      </select>
    </div>
  </form>
`,

    buttons: {
      cancelar: {
        label: "Cancelar"
      },

      confirmar: {
        label: "Confirmar",

        callback: async (html) => {
          const metodo =
            html.find("[name='metodoPV']").val();
          if (!["fixo", "rolagem", "vantagem"].includes(metodo)) {
            ui.notifications.warn("Escolha um método de ganho de PV.");
            return false;
          }

          let pvBase = 0;

          if (metodo === "fixo") {
            pvBase = especializacao.pvFixoPorNivel;
          }

          if (metodo === "rolagem") {
            const roll = await new Roll(
              `1d${especializacao.dadoPV}`
            ).evaluate();

            pvBase = roll.total;

            roll.toMessage({
              flavor: "Ganho de PV"
            });
          }

          if (metodo === "vantagem") {
            const roll = await new Roll(
              `2d${especializacao.dadoPV}kh`
            ).evaluate();

            pvBase = roll.total;

            roll.toMessage({
              flavor: "Ganho de PV (Vantagem)"
            });
          }

          const modAtual = Number(actor.system.atributos?.constituicao?.mod) || 0;
          const pvGanho = Math.max(1, pvBase + modAtual);

          await adicionarNivel(actor, {
            ...novoNivel,
            pvBase,
            pvModConAplicado: modAtual,
            pvGanho
          });
        }
      }
    },

    default: "confirmar"
  }).render(true);
}

async function adicionarNivel(actor, novoNivel) {
  if (!podeAtualizar(actor)) return;
  const system = actor.system;
  if ((Number(system.info?.nivel) || 0) + 1 !== novoNivel.nivel
    || !podeEscolherEspecializacao(system, novoNivel.especializacao)) {
    ui.notifications.warn("A progressão mudou enquanto o diálogo estava aberto. Abra-o novamente.");
    return;
  }

  const especializacao = obterEspecializacao(
    novoNivel.especializacao
  );

  if (!especializacao) {
    ui.notifications.error("Especialização inválida.");
    return;
  }

  const niveisAtuais = foundry.utils.deepClone(
    system.progressao?.niveis ?? []
  );

  const updateData = {};

  let nivelPersistido = { ...novoNivel };

  if (Number(novoNivel.nivel) === 1) {
    const modCon = Number(system.atributos?.constituicao?.mod) || 0;
    const pvBase = Number(especializacao.pvInicial) || 0;

    nivelPersistido = {
      ...nivelPersistido,
      pvBase,
      pvModConAplicado: modCon,
      cdAnterior: system.combate?.cd?.atributo ?? "",
      pvGanho: Math.max(1, pvBase + modCon)
    };
  }

  const recursosAtualizados = calcularRecursosAoSubirNivel(
    system,
    nivelPersistido,
    especializacao
  );

  niveisAtuais.push(nivelPersistido);

  updateData["system.info.nivel"] = nivelPersistido.nivel;
  updateData["system.progressao.niveis"] = niveisAtuais;

if (nivelPersistido.nivel === 1) {
  updateData["system.combate.cd.atributo"] = nivelPersistido.atributoChave;
  updateData["system.progressao.pvInicialAplicado"] = true;

if (nivelPersistido.atributoInicial) {
  updateData["system.progressao.atributoInicial"] =
    nivelPersistido.atributoInicial;

  updateData["system.progressao.bonusAtributoInicial"] =
    obterModificadorAtributo(
      system,
      nivelPersistido.atributoInicial
    );
}
}

  Object.assign(updateData, recursosAtualizados);

  await actor.update(updateData);

  ui.notifications.info(`Nível ${nivelPersistido.nivel} adicionado.`);
}

async function confirmarRemoverUltimoNivel(sheet) {
  const actor = sheet.actor;
  const system = actor.system;

  const niveisAtuais = foundry.utils.deepClone(
    system.progressao?.niveis ?? []
  );

  if (niveisAtuais.length === 0) {
    ui.notifications.warn("Este personagem ainda não possui níveis para remover.");
    return;
  }

  const ultimoNivel = niveisAtuais[niveisAtuais.length - 1];
  const especializacao = obterEspecializacao(ultimoNivel.especializacao);

  new foundry.appv1.api.Dialog({
    title: "Remover Último Nível",
    content: `
      <p>
        Remover o último nível adicionado?
      </p>

      <p>
        <strong>Nível:</strong> ${ultimoNivel.nivel}<br>
        <strong>Especialização:</strong> ${especializacao?.nome ?? ultimoNivel.especializacao}
      </p>
    `,
    buttons: {
      cancelar: {
        label: "Cancelar"
      },

      confirmar: {
        label: "Confirmar",
        callback: async () => {
          await removerUltimoNivel(actor, ultimoNivel);
        }
      }
    },
    default: "cancelar"
  }).render(true);
}

async function removerUltimoNivel(actor, confirmado) {
  if (!podeAtualizar(actor)) return;
  const system = actor.system;

  const niveisAtuais = foundry.utils.deepClone(
    system.progressao?.niveis ?? []
  );

  if (niveisAtuais.length === 0) return;

  const ultimoNivel = niveisAtuais.pop();
  if (ultimoNivel.nivel !== confirmado.nivel || ultimoNivel.especializacao !== confirmado.especializacao
    || Number(system.info?.nivel) !== ultimoNivel.nivel) {
    ui.notifications.warn("O último nível mudou. Confira o histórico antes de remover.");
    return;
  }
  const especializacao = obterEspecializacao(ultimoNivel.especializacao);

  if (!especializacao) {
    ui.notifications.error("Especialização inválida no histórico de níveis.");
    return;
  }

  const novoNivel = ultimoNivel.nivel - 1;
  const updateData = {
    "system.info.nivel": novoNivel,
    "system.progressao.niveis": niveisAtuais
  };

  const pvRemover = obterGanhoPVAtualDoNivel(
    system,
    ultimoNivel,
    especializacao
  );

  if (ultimoNivel.nivel === 1) {
    removerTreinosConcedidos(ultimoNivel, updateData);
    restaurarAtributoCd(system, ultimoNivel, updateData);
    updateData["system.progressao.atributoInicial"] = "";
    updateData["system.progressao.bonusAtributoInicial"] = 0;
    updateData["system.progressao.pvInicialAplicado"] = false;
  }

  if (pvRemover > 0) {
    const pvAtual = Number(system.recursos?.pv?.atual) || 0;
    const pvMax = Number(system.recursos?.pv?.max) || 0;

    const integridadeAtual =
      Number(system.recursos?.integridade?.atual) || 0;

    const integridadeMax =
      Number(system.recursos?.integridade?.max) || 0;

    updateData["system.recursos.pv.max"] =
      Math.max(0, pvMax - pvRemover);

    updateData["system.recursos.pv.atual"] =
      Math.min(
        Math.max(0, pvAtual - pvRemover),
        updateData["system.recursos.pv.max"]
      );

    updateData["system.recursos.integridade.max"] =
      Math.max(0, integridadeMax - pvRemover);

    updateData["system.recursos.integridade.atual"] =
      Math.min(
        Math.max(0, integridadeAtual - pvRemover),
        updateData["system.recursos.integridade.max"]
      );
  }

  const isNivel1 = ultimoNivel.nivel === 1;

  let recursoRemover = isNivel1
    ? Number(especializacao.recursoInicial) || 0
    : Number(especializacao.recursoPorNivel) || 0;

  if (
    isNivel1 &&
    especializacao.recurso === "pe" &&
    ultimoNivel.atributoInicial
  ) {
    recursoRemover += obterModificadorAtributo(
      system,
      ultimoNivel.atributoInicial
    );
  }

  recursoRemover = Math.max(0, recursoRemover);

  const recurso = especializacao.recurso;

  if (recurso === "estamina") {
    const atual = Number(system.recursos?.estamina?.atual) || 0;
    const max = Number(system.recursos?.estamina?.max) || 0;

    updateData["system.recursos.estamina.max"] =
      Math.max(0, max - recursoRemover);

    updateData["system.recursos.estamina.atual"] =
      Math.min(
        Math.max(0, atual - recursoRemover),
        updateData["system.recursos.estamina.max"]
      );
  }

  if (recurso === "pe") {
    const atual = Number(system.recursos?.pe?.atual) || 0;
    const max = Number(system.recursos?.pe?.max) || 0;

    updateData["system.recursos.pe.max"] =
      Math.max(0, max - recursoRemover);

    updateData["system.recursos.pe.atual"] =
      Math.min(
        Math.max(0, atual - recursoRemover),
        updateData["system.recursos.pe.max"]
      );
  }

  await actor.update(updateData);

  ui.notifications.info(`Nível ${ultimoNivel.nivel} removido.`);
}

function restaurarAtributoCd(system, inicial, changes) {
  if (inicial?.cdAnterior && system.combate?.cd?.atributo === inicial.atributoChave) {
    changes["system.combate.cd.atributo"] = inicial.cdAnterior;
  }
}

async function confirmarResetProgressao(sheet) {
  const actor = sheet.actor;

  new foundry.appv1.api.Dialog({
    title: "Resetar Progressão",
    content: `
      <p>
        Tem certeza que deseja remover toda a progressão deste personagem?
      </p>
      <p>
        Isso retornará o nível para 0 e limpará especializações, recursos de progressão e treinamentos concedidos por este assistente. Os itens continuam na ficha.
      </p>
    `,
    buttons: {
      cancelar: {
        label: "Cancelar"
      },

      confirmar: {
        label: "Confirmar",
        callback: async () => {
          if (!podeAtualizar(actor)) return false;
          const changes = {
            "system.info.nivel": 0,

            "system.progressao.atributoInicial": "",
	    "system.progressao.bonusAtributoInicial": 0,
            "system.progressao.pvInicialAplicado": false,
            "system.progressao.niveis": [],

            "system.recursos.pv.atual": 0,
            "system.recursos.pv.max": 0,
            "system.recursos.pe.atual": 0,
            "system.recursos.pe.max": 0,
            "system.recursos.estamina.atual": 0,
            "system.recursos.estamina.max": 0,
            "system.recursos.integridade.atual": 0,
            "system.recursos.integridade.max": 0
          };
          const inicial = actor.system.progressao?.niveis?.find(entrada => entrada.nivel === 1);
          removerTreinosConcedidos(inicial, changes);
          restaurarAtributoCd(actor.system, inicial, changes);
          await actor.update(changes);

          ui.notifications.info("Progressão resetada.");
        }
      }
    },
    default: "cancelar"
  }).render(true);
}


