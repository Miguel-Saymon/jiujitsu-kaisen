import { calcularAtributos } from "../calculations/atributos.js";
import { calcularPericias } from "../calculations/pericias.js";
import { calcularCombate } from "../calculations/combate.js";
import { calcularDadosVida } from "../calculations/recursos.js";
import { calcularPerfilTecnicas } from "../calculations/tecnicas.js";
import {
  calcularAptidoesEfetivas, calcularBonusTreinamentos, calcularRecursosEfetivos
} from "../trainings/training-calculations.js";

export class JKActor extends foundry.documents.Actor {
  prepareDerivedData() {
    super.prepareDerivedData();
    if (this.type !== "character") return;

    const system = this.system;
    const bonusTreinamentos = calcularBonusTreinamentos(system);
    calcularAtributos(system, bonusTreinamentos);
    calcularPericias(system, bonusTreinamentos);

    const regraAtiva = game.settings.get("jiujitsu-kaisen", "usarRegraDeCarga");
    const { carga, defesa } = calcularInventario(this.items, system, regraAtiva);
    if (system.combate?.defesa) system.combate.defesa.equipamentos = defesa;
    calcularCombate(system, { penalidadeDefesa: carga.penalidadeDefesa, bonusTreinos: bonusTreinamentos });
    calcularDadosVida(system);

    this.dadosDerivados = {
      carga,
      deslocamentoTotal: somarDeslocamento(
        system.combate?.deslocamento,
        system.combate?.deslocamentoOutros,
        bonusTreinamentos,
        carga
      ),
      bonusTreinamentos,
      perfilTecnicas: calcularPerfilTecnicas(system, this.items),
      aptidoesEfetivas: calcularAptidoesEfetivas(system, bonusTreinamentos),
      recursosEfetivos: calcularRecursosEfetivos(system, bonusTreinamentos)
    };
  }

  calcularDeslocamento(base = this.system.combate?.deslocamento, outros = this.system.combate?.deslocamentoOutros) {
    const { carga, bonusTreinamentos } = this.dadosDerivados;
    return somarDeslocamento(base, outros, bonusTreinamentos, carga);
  }

  getRollData() {
    const data = super.getRollData();
    if (this.type !== "character") return data;
    return {
      ...data,
      combate: {
        ...data.combate,
        deslocamentoTotal: this.dadosDerivados.deslocamentoTotal,
        carga: { ...this.dadosDerivados.carga }
      }
    };
  }
}

function somarDeslocamento(base, outros, bonusTreinamentos, carga) {
  const total = (Number(base) || 0) + (Number(outros) || 0) + bonusTreinamentos.combate.deslocamento;
  return Math.max(0, total + carga.penalidadeDeslocamento);
}

function calcularInventario(items, system, regraAtiva) {
  let atual = 0;
  let defesa = 0;

  for (const item of items ?? []) {
    const categoria = ["arma", "equipamento", "consumivel", "tesouro"].includes(item.type)
      ? item.type
      : item.system?.categoria;
    if (!["arma", "equipamento", "consumivel", "tesouro"].includes(categoria)) continue;
    if (categoria === "equipamento" && item.system?.equipado) {
      defesa += Number(item.system.equipamento?.defesa) || 0;
    }

    const peso = Math.max(0, Number(item.system?.espacos) || 0);
    const quantidadeFonte = item.system?.quantidade;
    const quantidadeRaw = Number(quantidadeFonte);
    const quantidade = quantidadeFonte === null || quantidadeFonte === undefined || quantidadeFonte === ""
      ? 1
      : (Number.isFinite(quantidadeRaw) ? Math.max(0, quantidadeRaw) : 1);
    atual += peso * quantidade;
  }

  const modForca = Number(system.atributos?.forca?.mod) || 0;
  const limite = Math.max(0, 8 + (2 * modForca));
  const maxima = limite * 2;
  const sobrecarregado = regraAtiva && atual > limite;
  const basePercentual = maxima > 0 ? (atual / maxima) * 100 : (atual > 0 ? 100 : 0);

  const carga = {
    atual: formatarCarga(atual),
    limite: formatarCarga(limite),
    maxima: formatarCarga(maxima),
    percentual: Math.min(100, Math.max(0, basePercentual)).toFixed(2),
    ativa: regraAtiva,
    sobrecarregado,
    impossivel: regraAtiva && atual > maxima,
    penalidadeDefesa: sobrecarregado ? -5 : 0,
    penalidadeDeslocamento: sobrecarregado ? -4.5 : 0
  };
  return { carga, defesa };
}

function formatarCarga(valor) {
  const numero = Number(valor) || 0;
  return Number.isInteger(numero) ? numero : Number(numero.toFixed(2));
}
