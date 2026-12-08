import { podeEditarFicha } from "../helpers/permissoes.js";
import { obterBonusTreino, obterBonusMaestria } from "../helpers/proficiencia.js";
import { calcularAjustePVPorConstituicao } from "../calculations/recursos.js";

import { calcularEstadoIntegridade } from "../calculations/integridade.js";

const gravacoesDeAtributo = new WeakMap();

export function aguardarEdicoesDeAtributo(actor) {
  return gravacoesDeAtributo.get(actor);
}

function enfileirarGravacao(actor, tarefa) {
  const anterior = gravacoesDeAtributo.get(actor);
  const atual = Promise.resolve(anterior).then(tarefa, tarefa).finally(() => {
    if (gravacoesDeAtributo.get(actor) === atual) gravacoesDeAtributo.delete(actor);
  });
  gravacoesDeAtributo.set(actor, atual);
  return atual;
}

export function registerAttributeListener(sheet, html) {
  if (!podeEditarFicha(sheet)) return;

  const syncDerivedPrincipalTotals = () => {
    const system = sheet.actor.system;

    html.find(".jk-resistencia-row").each((_, rowElement) => {
      const key = rowElement.dataset.resistanceKey;
      if (!key) return;

      const total = Number(system.combate?.testesResistencia?.[key]?.total) || 0;
      const totalElement = rowElement.querySelector(".jk-resistencia-total");
      if (totalElement) totalElement.textContent = formatSigned(total);
    });

    html.find(".jk-skill-row").each((_, rowElement) => {
      const key = rowElement.dataset.skillKey;
      if (!key) return;

      const totalElement = rowElement.querySelector(".jk-skill-total");
      if (totalElement) {
        totalElement.textContent = system.pericias?.[key]?.totalFormatado ?? "+0";
      }
    });

    setText(html, ".jk-defense-total", system.combate?.defesa?.total);
    setText(html, ".jk-attention-total", system.combate?.atencao?.total);
    setText(html, ".jk-initiative-total", system.combate?.iniciativa?.total);
    setText(html, ".jk-cd-total", system.combate?.cd?.total);
  };

  const salvarPericia = changes => enfileirarGravacao(sheet.actor, async () => {
    if (!podeEditarFicha(sheet)) return false;
    try {
      const alterados = Object.fromEntries(Object.entries(changes).filter(([path, value]) =>
        foundry.utils.getProperty(sheet.actor.system, path.slice("system.".length)) !== value
      ));
      if (Object.keys(alterados).length) await sheet.actor.update(alterados, { render: false });
      syncDerivedPrincipalTotals();
      return true;
    } catch (erro) {
      console.error("Jiujitsu Kaisen | Falha ao salvar a perícia.", erro);
      ui.notifications?.error("Não foi possível salvar a perícia.");
      return false;
    }
  });

  const refreshSkillTotals = () => {
    const bonusTreinos = sheet.actor.dadosDerivados.bonusTreinamentos;
    const metadeNivel = Math.floor((Number(sheet.actor.system.info?.nivel) || 0) / 2);

    const attrMods = obterModificadoresAtributosConfirmados(sheet.actor.system);

    html.find(".jk-skill-row").each((_, rowElement) => {
      const row = rowElement;
      const key = row.dataset.skillKey;
      if (!key) return;

      const attribute = row.querySelector(".jk-skill-attribute")?.value ?? "";
      const trained = Boolean(row.querySelector(".jk-skill-trained")?.checked);
      const mastery = Boolean(row.querySelector(".jk-skill-mastery")?.checked);
      const others = Number(row.querySelector(".jk-skill-others")?.value) || 0;

      const proficiency = mastery
        ? obterBonusMaestria(sheet.actor.system)
        : trained
          ? obterBonusTreino(sheet.actor.system)
          : 0;

      const trainingBonus = Number(bonusTreinos.pericias?.[key]) || 0;
      const total =
        (Number(attrMods[attribute]) || 0) +
        metadeNivel +
        proficiency +
        others +
        trainingBonus;

      const totalElement = row.querySelector(".jk-skill-total");
      if (totalElement) totalElement.textContent = formatSigned(total);
    });
  };

  const camposAtributos = html.find(".jk-training-derived-attribute");
  camposAtributos.on("change", event => {
    event.stopImmediatePropagation();
    const input = event.currentTarget;
    const atributo = input.dataset.attribute;
    const actor = sheet.actor;
    if (!sheet.isEditable || input.disabled || input.readOnly || !Object.hasOwn(actor.system.atributos ?? {}, atributo)) return;

    const textoDigitado = input.value;
    const totalDigitado = input.valueAsNumber;
    void enfileirarGravacao(actor, async () => {
      if (!podeEditarFicha(sheet)) return false;
      try {
        if (!Number.isInteger(totalDigitado)) {
          restaurarSeEdicaoAtual(actor.system, input, atributo, textoDigitado);
          ui.notifications?.warn("Informe um número inteiro para o atributo.");
          return false;
        }

        const bonus = Number(actor.dadosDerivados.bonusTreinamentos.atributos?.[atributo]) || 0;
        const valorBase = totalDigitado - bonus;
        if (valorBase === Number(actor.system.atributos[atributo].valor)) return true;

        await atualizarAtributoBase(actor, atributo, valorBase);
        const { carga, recursosEfetivos } = actor.dadosDerivados;
        syncDerivedPrincipalTotals();
        sincronizarAtributoERecursos(html, input, actor.system, atributo, recursosEfetivos);
        sincronizarCarga(html, carga);
        sheet.atualizarDeslocamentoNaFicha(html);
        return true;
      } catch (error) {
        restaurarSeEdicaoAtual(actor.system, input, atributo, textoDigitado);
        console.error("Jiujitsu Kaisen | Falha ao confirmar atributo.", error);
        ui.notifications?.error("Não foi possível confirmar o atributo. Confira a ficha e tente novamente.");
        return false;
      }
    });
  });

  camposAtributos.on("keydown", event => {
    if (event.key !== "Enter" || event.originalEvent?.isComposing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.currentTarget.blur();
  });

  html.find(".jk-skill-attribute").on("change", event => {
    event.preventDefault();
    event.stopImmediatePropagation();

    const select = event.currentTarget;
    const row = select.closest(".jk-skill-row");
    const key = row?.dataset.skillKey;
    if (!key) return;

    refreshSkillTotals();
    void salvarPericia({ [`system.pericias.${key}.atributo`]: select.value });
  });

  html.find(".jk-skill-trained").on("change", event => {
    event.preventDefault();
    event.stopImmediatePropagation();

    const checkbox = event.currentTarget;
    const row = checkbox.closest(".jk-skill-row");
    const key = row?.dataset.skillKey;
    if (!key) return;

    // Uma perícia Mestre também é, necessariamente, Treinada.
    const mastery = row.querySelector(".jk-skill-mastery");
    const changes = { [`system.pericias.${key}.treinado`]: checkbox.checked };
    if (!checkbox.checked && mastery?.checked) {
      mastery.checked = false;
      changes[`system.pericias.${key}.maestria`] = false;
    }

    refreshSkillTotals();
    void salvarPericia(changes);
  });

  html.find(".jk-skill-mastery").on("change", event => {
    event.preventDefault();
    event.stopImmediatePropagation();

    const checkbox = event.currentTarget;
    const row = checkbox.closest(".jk-skill-row");
    const key = row?.dataset.skillKey;
    if (!key) return;

    const trained = row.querySelector(".jk-skill-trained");
    const changes = { [`system.pericias.${key}.maestria`]: checkbox.checked };
    if (checkbox.checked && trained && !trained.checked) {
      trained.checked = true;
      changes[`system.pericias.${key}.treinado`] = true;
    }

    refreshSkillTotals();
    void salvarPericia(changes);
  });

  html.find(".jk-skill-others").on("input change", event => {
    event.preventDefault();
    event.stopImmediatePropagation();

    const input = event.currentTarget;
    const row = input.closest(".jk-skill-row");
    const key = row?.dataset.skillKey;
    if (!key) return;

    const value = Number(input.value) || 0;
    refreshSkillTotals();
    if (event.type === "change") void salvarPericia({ [`system.pericias.${key}.outros`]: value });
  });

  // A primeira renderização já vem calculada pelo pipeline da sheet.
  syncDerivedPrincipalTotals();
}

async function atualizarAtributoBase(actor, atributoAlterado, novoValor) {
  const system = actor.system;
  const atributoInicial = system.progressao?.atributoInicial;

  const updateData = {
    [`system.atributos.${atributoAlterado}.valor`]: novoValor
  };

  // Salva Constituição, histórico de níveis e máximos de recursos na mesma atualização.
  if (atributoAlterado === "constituicao") {
    const bonusConTreinamento =
      Number(actor.dadosDerivados.bonusTreinamentos.atributos?.constituicao) || 0;
    const valorEfetivoNovo = novoValor + bonusConTreinamento;
    const modConNovo = Math.floor((valorEfetivoNovo - 10) / 2);

    const { diferencaPV, niveis } = calcularAjustePVPorConstituicao(
      system,
      modConNovo
    );

    if (niveis.length) {
      updateData["system.progressao.niveis"] = niveis;
    }

    if (diferencaPV !== 0) {
      const pvMaxAnterior = Number(system.recursos?.pv?.max) || 0;
      const pvAtualAnterior = Number(system.recursos?.pv?.atual) || 0;
      const pvMaxNovo = Math.max(0, pvMaxAnterior + diferencaPV);

      updateData["system.recursos.pv.max"] = pvMaxNovo;
      updateData["system.recursos.pv.atual"] = Math.min(
        Math.max(0, pvAtualAnterior),
        pvMaxNovo
      );

      const integridadeMaxAnterior =
        Number(system.recursos?.integridade?.max) || 0;
      const integridadeAtualAnterior =
        Number(system.recursos?.integridade?.atual) || 0;
      const integridadeMaxNova = Math.max(
        0,
        integridadeMaxAnterior + diferencaPV
      );

      updateData["system.recursos.integridade.max"] = integridadeMaxNova;
      updateData["system.recursos.integridade.atual"] = Math.min(
        Math.max(0, integridadeAtualAnterior),
        integridadeMaxNova
      );
    }
  }

  // Mantém compatibilidade com a regra existente de atributo inicial que
  // influencia PE. O cálculo continua usando o valor-base persistido.
  if (atributoInicial && atributoAlterado === atributoInicial) {
    const bonusAnterior = Number(system.progressao?.bonusAtributoInicial) || 0;
    const bonusNovo = Math.floor((novoValor - 10) / 2);
    const diferenca = bonusNovo - bonusAnterior;

    if (diferenca !== 0) {
      const peAtual = Number(system.recursos?.pe?.atual) || 0;
      const peMax = Number(system.recursos?.pe?.max) || 0;

      updateData["system.recursos.pe.atual"] = Math.max(0, peAtual + diferenca);
      updateData["system.recursos.pe.max"] = Math.max(0, peMax + diferenca);
      updateData["system.progressao.bonusAtributoInicial"] = bonusNovo;
    }
  }

  await actor.update(updateData, { render: false });
}

function obterModificadoresAtributosConfirmados(system) {
  const resultado = {};

  for (const [key, atributo] of Object.entries(system.atributos ?? {})) {
    resultado[key] = Number(atributo?.mod) || 0;
  }

  return resultado;
}

function restaurarSeEdicaoAtual(system, input, atributo, textoDigitado) {
  if (input.value === textoDigitado && input !== input.ownerDocument.activeElement) {
    input.value = String(system.atributos?.[atributo]?.valorEfetivo ?? "");
  }
}

function sincronizarAtributoERecursos(html, input, system, atributo, efetivos) {
  const modificador = input.closest(".jk-attribute-box")?.querySelector(".jk-attribute-mod");
  if (modificador) modificador.textContent = system.atributos[atributo].modFormatado;

  if (atributo === "constituicao" || atributo === system.progressao?.atributoInicial) {
    const recursos = system.recursos;
    for (const [seletor, valor] of [
      ['[name="system.recursos.pv.atual"]', recursos?.pv?.atual],
      ['[name="system.recursos.pe.atual"]', recursos?.pe?.atual],
      ['[name="system.recursos.integridade.atual"]', recursos?.integridade?.atual],
      ['[name="system.recursos.integridade.max"]', recursos?.integridade?.max],
      ['.jk-training-derived-resource-max[data-resource="pv"]', efetivos.pv.total],
      ['.jk-training-derived-resource-max[data-resource="pe"]', efetivos.pe.total],
      ['.jk-estado-integridade', calcularEstadoIntegridade(system)]
    ]) {
      const campo = html.find(seletor)[0];
      if (campo && campo !== campo.ownerDocument.activeElement && valor != null) {
        campo.value = String(valor);
      }
    }
  }

  setText(html, ".jk-cd-tecnica-total", system.tecnicas?.perfil?.cdTecnica ?? 10);
  setText(html, ".jk-cd-amaldicoada-total", system.tecnicas?.perfil?.cdAmaldicoada ?? 10);
}

function sincronizarCarga(html, { atual, limite, maxima, percentual, ativa, sobrecarregado, impossivel }) {
  const caixa = html.find(".jk-carry-capacity");
  caixa.find(".jk-carry-capacity-header strong").text(ativa ? atual + " / " + limite : atual + " espaços");
  if (!ativa) return;
  caixa.toggleClass("is-overloaded", sobrecarregado);
  caixa.toggleClass("is-impossible", impossivel);
  caixa.attr("title", "Limite normal: " + limite + ". Máximo absoluto: " + maxima + ".");
  caixa.find(".jk-carry-track").attr("aria-label", "Carga atual " + atual + ", limite " + limite + ", máximo " + maxima);
  caixa.find(".jk-carry-fill").css("width", percentual + "%");
  caixa.find(".jk-carry-impossible").prop("hidden", !impossivel);
  caixa.find(".jk-carry-overloaded").prop("hidden", impossivel || !sobrecarregado);
  caixa.find(".jk-carry-normal").prop("hidden", sobrecarregado || impossivel);
  caixa.find(".jk-carry-absolute-max").text(maxima);
}

function setText(html, selector, value) {
  const numero = Number(value) || 0;
  html.find(selector).text(numero);
}

function formatSigned(value) {
  const numero = Number(value) || 0;
  return numero >= 0 ? `+${numero}` : `${numero}`;
}


