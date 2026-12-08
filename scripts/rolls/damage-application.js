import { podeAtualizar } from "../helpers/permissoes.js";
import { obterMaximoRecursoEfetivo } from "../trainings/training-calculations.js";
const botoesRegistrados = new WeakSet();
const mensagensPendentes = new Set();
const acoesDoChat = [
  [".jk-apply-damage", applyDamageFromMessage],
  [".jk-apply-healing", applyHealingFromMessage],
  [".jk-spend-ammo-chat", spendAmmoFromChat]
];

export function registerDamageApplicationHooks() {
  Hooks.on("renderChatMessageHTML", (message, root) => {
    const ataqueId = message.getFlag("jiujitsu-kaisen", "ataqueComparado");
    const comparacaoAnterior = message.getFlag("jiujitsu-kaisen", "alvoDaComparacao");

    if (ataqueId || comparacaoAnterior) {
      if (!game.user?.isGM || !message.isContentVisible) {
        root.classList.add("jk-chat-comparacao-recolhida");
        return;
      }

      if (ataqueId) {
        root.dataset.jkComparacaoPara = ataqueId;
        root.dataset.jkComparacaoId = message.id;
        requestAnimationFrame(() => juntarComparacaoAoAtaque(root.parentElement, ataqueId));
      }
    } else if (game.user?.isGM && message.isContentVisible
      && message.getFlag("jiujitsu-kaisen", "cartaoAtaque")) {
      root.dataset.jkAtaqueId = message.id;
      requestAnimationFrame(() => juntarComparacaoAoAtaque(root.parentElement, message.id));
    }

    if (message.isContentVisible) bindChatActions(message, root);
  });

  Hooks.on("deleteChatMessage", message => {
    if (!game.user?.isGM) return;

    if (message.getFlag("jiujitsu-kaisen", "ataqueComparado")) {
      const comparacoes = document.querySelectorAll(
        '[data-jk-comparacao-inserida="' + CSS.escape(message.id) + '"]'
      );
      for (const comparacao of comparacoes) comparacao.remove();
    }

    if (message.getFlag("jiujitsu-kaisen", "cartaoAtaque")) {
      requestAnimationFrame(() => {
        const comparacoes = document.querySelectorAll(
          '[data-jk-comparacao-para="' + CSS.escape(message.id) + '"]'
        );
        for (const comparacao of comparacoes) juntarComparacaoAoAtaque(comparacao.parentElement, message.id);
      });
    }
  });
}

function juntarComparacaoAoAtaque(log, ataqueId) {
  if (!log || !game.user?.isGM) return;

  const id = CSS.escape(ataqueId);
  const origem = log.querySelector('[data-jk-comparacao-para="' + id + '"]');
  if (!origem) return;

  const mensagemPrivada = game.messages.get(origem.dataset.jkComparacaoId);
  if (!mensagemPrivada?.isContentVisible) return;

  const secaoAtaque = log.querySelector('[data-jk-ataque-id="' + id + '"] .jk-chat-roll-group');
  const detalhes = origem.querySelector(".jk-attack-private-details");
  if (!secaoAtaque || !detalhes) {
    origem.classList.remove("jk-chat-comparacao-recolhida");
    return;
  }

  const copia = detalhes.cloneNode(true);
  copia.dataset.jkComparacaoInserida = mensagemPrivada.id;
  const anterior = secaoAtaque.nextElementSibling;
  if (anterior?.dataset.jkComparacaoInserida) anterior.replaceWith(copia);
  else secaoAtaque.after(copia);

  bindChatActions(mensagemPrivada, copia);
  origem.classList.add("jk-chat-comparacao-recolhida");
}

function bindChatActions(message, root) {
  const ataqueId = message.getFlag("jiujitsu-kaisen", "ataqueComparado");
  const comparacaoAnterior = message.getFlag("jiujitsu-kaisen", "alvoDaComparacao");
  const chave = ataqueId ?? message.id ?? message;

  for (const [seletor, executar] of acoesDoChat) {
    for (const button of root.querySelectorAll(seletor)) {
      if (botoesRegistrados.has(button)) continue;
      botoesRegistrados.add(button);

      button.addEventListener("click", async event => {
        event.preventDefault();
        event.stopPropagation();
        if (!message.isContentVisible || ((ataqueId || comparacaoAnterior) && !game.user?.isGM)) return;
        if (mensagensPendentes.has(chave)) return;

        mensagensPendentes.add(chave);
        button.disabled = true;
        try {
          await executar(message, button);
        } catch (error) {
          console.error("Jiujitsu Kaisen | Erro ao executar ação do chat.", error);
          ui.notifications?.error("Não foi possível concluir a ação do chat. Confira a ficha antes de tentar novamente.");
        } finally {
          button.disabled = false;
          mensagensPendentes.delete(chave);
        }
      });
    }
  }
}

async function applyDamageFromMessage(message, button) {
  const damage = getMessageDamageTotal(message, button);

  if (!Number.isFinite(damage) || damage <= 0) {
    ui.notifications?.warn("Não foi possível identificar um dano válido nesta rolagem.");
    return;
  }

  const token = await getTargetForDamage(message);
  if (!token) return;
  let targetActor = token.actor;

  if (!podeAtualizar(targetActor)) {
    ui.notifications?.warn("Você não tem permissão para alterar os PV deste alvo.");
    return;
  }

  if (!await confirmarDestinatario(token, "Aplicar dano", damage)) return;
  const atorAtual = token.actor;
  if (!podeAtualizar(atorAtual) || atorAtual.uuid !== targetActor.uuid) {
    ui.notifications?.warn("O destinatário ou sua permissão mudou durante a confirmação.");
    return;
  }
  targetActor = atorAtual;
  const result = calculateDamageApplication(targetActor, damage);

  const changes = { "system.recursos.pv.atual": result.pvFinal };
  if (targetActor.system.recursos?.pv?.temp != null) {
    changes["system.recursos.pv.temp"] = result.tempFinal;
  }
  await targetActor.update(changes);

  ui.notifications?.info(`Dano aplicado em ${targetActor.name}: ${result.dano}.`);
}

async function applyHealingFromMessage(message, button) {
  const healing = getHealingTotal(message, button);

  if (!Number.isFinite(healing) || healing <= 0) {
    ui.notifications?.warn("Não foi possível identificar uma cura válida nesta rolagem.");
    return;
  }

  const token = getSingleTargetToken("aplicar cura");
  if (!token) return;
  let targetActor = token.actor;

  if (!podeAtualizar(targetActor)) {
    ui.notifications?.warn("Você não tem permissão para alterar os PV deste alvo.");
    return;
  }

  if (!await confirmarDestinatario(token, "Aplicar cura", healing)) return;
  const atorAtual = token.actor;
  if (!podeAtualizar(atorAtual) || atorAtual.uuid !== targetActor.uuid) {
    ui.notifications?.warn("O destinatário ou sua permissão mudou durante a confirmação.");
    return;
  }
  targetActor = atorAtual;
  const result = calculateHealingApplication(targetActor, healing);

  await targetActor.update({
    "system.recursos.pv.atual": result.pvFinal
  });

  ui.notifications?.info(`Cura aplicada em ${targetActor.name}: ${result.curaAplicada}.`);
}

async function spendAmmoFromChat(message, button) {
  const itemId = button.dataset.itemId;
  const actor = await resolverOrigemDaMunicao(message, button);
  const item = actor?.items?.get(itemId);

  if (!actor || !item) {
    ui.notifications?.warn("Não foi possível encontrar a arma na ficha.");
    return;
  }

  if (!podeAtualizar(actor) || !podeAtualizar(item)) {
    ui.notifications?.warn("Você não tem permissão para alterar esta ficha.");
    return;
  }

  const tipoConsumo = item.system?.arma?.consumivel ?? "";
  if (!tipoConsumo) {
    ui.notifications?.info("Esta arma não usa munição ou recurso.");
    return;
  }

  const atual = Number(item.system?.arma?.municaoAtual) || 0;
  if (atual <= 0) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: "Você não tem munição."
    });
    return;
  }

  await item.update({ "system.arma.municaoAtual": Math.max(0, atual - 1) });
  ui.notifications?.info(`${item.name}: munição/recurso restante ${Math.max(0, atual - 1)}.`);
}

function getMessageDamageTotal(message, button) {
  const buttonValue = Number(button?.dataset?.damage);
  if (Number.isFinite(buttonValue)) return buttonValue;

  const roll = message?.rolls?.[1] ?? message?.rolls?.[0] ?? message?.roll;
  return Number(roll?.total);
}

function getHealingTotal(message, button) {
  const buttonValue = Number(button?.dataset?.healing);
  if (Number.isFinite(buttonValue)) return buttonValue;

  const roll = message?.rolls?.[1] ?? message?.rolls?.[0] ?? message?.roll;
  return Number(roll?.total);
}

async function resolverOrigemDaMunicao(message, button) {
  const uuid = message.getFlag("jiujitsu-kaisen", "origemMunicao");
  if (uuid) {
    const origem = await foundry.utils.fromUuid(uuid);
    if (origem?.documentName === "Token") return origem.actor;
    return origem?.documentName === "Actor" ? origem : null;
  }

  // Cartões antigos podem identificar a origem pelos dados do remetente.
  const speaker = message.speaker;
  const actorId = button.dataset.actorId;
  if (!actorId || speaker?.actor !== actorId) return null;
  if (speaker.token) {
    return game.scenes.get(speaker.scene)?.tokens.get(speaker.token)?.actor ?? null;
  }
  return game.actors.get(actorId) ?? null;
}

async function getTargetForDamage(message) {
  const uuid = message.getFlag("jiujitsu-kaisen", "alvoDaComparacao");
  if (!uuid) return getSingleTargetToken("aplicar dano");

  const token = await foundry.utils.fromUuid(uuid);
  if (token?.documentName === "Token" && token.actor) return token;
  ui.notifications?.warn("O token comparado nesta rolagem não está mais disponível.");
  return null;
}

function getSingleTargetToken(actionLabel) {
  const controlledTokens = canvas?.tokens?.controlled ?? [];
  const targetedTokens = Array.from(game.user?.targets ?? []);
  const candidates = targetedTokens.length ? targetedTokens : controlledTokens;

  if (candidates.length !== 1) {
    ui.notifications?.warn(`Marque exatamente um alvo ou, sem alvos marcados, selecione um único token para ${actionLabel}.`);
    return null;
  }

  const token = candidates[0];
  if (!token?.actor) {
    ui.notifications?.warn("O token selecionado não possui uma ficha.");
    return null;
  }

  return token;
}

function confirmarDestinatario(token, acao, valor) {
  const nome = foundry.utils.escapeHTML(token.name || token.actor.name);
  return foundry.applications.api.DialogV2.confirm({
    window: { title: acao },
    content: `<p>Destinatário: <strong>${nome}</strong></p><p>Valor selecionado: ${Math.floor(valor)}</p>`,
    yes: { label: acao },
    no: { label: "Cancelar" },
    rejectClose: false
  });
}

function calculateDamageApplication(actor, damage) {
  const pvAtual = getNumber(actor.system?.recursos?.pv?.atual);
  const tempAtual = getNumber(actor.system?.recursos?.pv?.temp);
  const dano = Math.max(0, Math.floor(Number(damage) || 0));

  const absorvidoPorTemp = Math.min(tempAtual, dano);
  const danoRestante = Math.max(0, dano - absorvidoPorTemp);

  const tempFinal = Math.max(0, tempAtual - absorvidoPorTemp);
  const pvFinal = Math.max(0, pvAtual - danoRestante);

  return {
    dano,
    pvInicial: pvAtual,
    pvFinal,
    tempInicial: tempAtual,
    tempFinal,
    absorvidoPorTemp,
    danoAplicadoPV: danoRestante
  };
}

function calculateHealingApplication(actor, healing) {
  const pvAtual = getNumber(actor.system?.recursos?.pv?.atual);
  const pvMax = obterMaximoRecursoEfetivo(actor.system, "pv");
  const cura = Math.max(0, Math.floor(Number(healing) || 0));
  const pvFinal = pvMax > 0
    ? Math.min(pvMax, pvAtual + cura)
    : pvAtual + cura;
  const curaAplicada = Math.max(0, pvFinal - pvAtual);

  return {
    cura,
    curaAplicada,
    pvInicial: pvAtual,
    pvFinal,
    pvMax
  };
}

function getNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}


