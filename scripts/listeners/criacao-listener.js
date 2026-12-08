import { podeAtualizar, podeEditarFicha } from "../helpers/permissoes.js";
import { ATRIBUTOS_LABELS } from "../constants/atributos.js";
import { ATRIBUTOS_FIXOS, CUSTOS_ATRIBUTOS, validarDistribuicao } from "../calculations/criacao.js";

export function registrarCriacaoPersonagem(sheet, html) {
  if (!podeEditarFicha(sheet)) return;
  html.find(".jk-montar-atributos").on("click", () => abrirMontagemAtributos(sheet.actor));
}

function abrirMontagemAtributos(actor) {
  if (Number(actor.system.info?.nivel) > 0 || actor.system.progressao?.niveis?.length) return;
  const chaves = Object.keys(ATRIBUTOS_LABELS);
  let rolados = [];
  let painel;

  new foundry.appv1.api.Dialog({
    title: "Montar atributos · Livro, p. 18",
    content: `<form>
      <label>Método
        <select name="metodo">
          <option value="fixos">Valores fixos</option>
          <option value="pontos">Compra por pontos</option>
          <option value="rolagem">Rolagem 4d6, descartando o menor</option>
        </select>
      </label>
      <p data-instrucao></p>
      <button type="button" data-rolar hidden>Rolar seis valores</button>
      ${chaves.map((chave, i) => `
        <label class="form-group">${ATRIBUTOS_LABELS[chave]}
          <input name="${chave}" type="number" value="${ATRIBUTOS_FIXOS[i]}" />
        </label>
      `).join("")}
      <p>Os bônus de origem e outros benefícios são registrados depois da distribuição.</p>
    </form>`,
    render: html => {
      painel = html[0];
      const metodo = painel.querySelector('[name="metodo"]');
      const instrucao = painel.querySelector("[data-instrucao]");
      const botaoRolagem = painel.querySelector("[data-rolar]");
      const atualizarInstrucao = () => {
        botaoRolagem.hidden = metodo.value !== "rolagem";
        if (metodo.value === "fixos") {
          instrucao.textContent = "Use 15, 14, 13, 12, 10 e 8, uma vez cada.";
        } else if (metodo.value === "pontos") {
          instrucao.textContent = "Orçamento de 17. Valores e custos: " + Object.entries(CUSTOS_ATRIBUTOS).map(([v, c]) => `${v} (${c})`).join(", ") + ".";
        } else {
          instrucao.textContent = rolados.length ? "Distribua estes resultados: " + rolados.join(", ") + "." : "Role os seis valores uma vez.";
        }
      };
      atualizarInstrucao();
      metodo.addEventListener("change", atualizarInstrucao);
      botaoRolagem.addEventListener("click", async () => {
        if (rolados.length) return;
        botaoRolagem.disabled = true;
        try {
          for (const chave of chaves) {
            const roll = await new Roll("4d6kh3").evaluate();
            rolados.push(roll.total);
            painel.querySelector(`[name="${chave}"]`).value = roll.total;
          }
          atualizarInstrucao();
        } catch (erro) {
          rolados = [];
          botaoRolagem.disabled = false;
          ui.notifications.error("A rolagem de atributos não pôde ser concluída.");
          console.error(erro);
        }
      });
    },
    buttons: {
      aplicar: {
        label: "Aplicar atributos",
        callback: async () => {
          if (!podeAtualizar(actor)) return false;
          if (Number(actor.system.info?.nivel) > 0 || actor.system.progressao?.niveis?.length) {
            ui.notifications.warn("A criação só pode aplicar a distribuição antes do primeiro nível.");
            return false;
          }
          const metodo = painel.querySelector('[name="metodo"]').value;
          const valores = chaves.map(chave => painel.querySelector(`[name="${chave}"]`).valueAsNumber);
          const erro = validarDistribuicao(metodo, valores, rolados);
          if (erro) {
            ui.notifications.warn(erro);
            return false;
          }
          const changes = Object.fromEntries(chaves.map((chave, i) => [`system.atributos.${chave}.valor`, valores[i]]));
          await actor.update(changes);
        }
      },
      cancelar: { label: "Cancelar" }
    },
    default: "aplicar"
  }).render(true);
}
