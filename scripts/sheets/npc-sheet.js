import { JKCharacterSheet } from "./character-sheet.js";

export class JKNpcSheet extends JKCharacterSheet {
  static get defaultOptions() {
    const options = super.defaultOptions;
    return {
      ...options,
      width: 880,
      height: 690,
      tabs: options.tabs.map(tab => ({ ...tab, initial: "combate" }))
    };
  }

  getData() {
    const context = super.getData();
    context.fichaNpc = true;
    context.acoesNpc = Array.from(this.actor.items ?? [])
      .filter(item => item.type === "acao")
      .sort((a, b) => (a.sort - b.sort) || a.name.localeCompare(b.name, "pt-BR"))
      .map(item => ({
        id: item.id,
        nome: item.name,
        execucao: item.system?.acao?.execucao
      }));
    return context;
  }
}
