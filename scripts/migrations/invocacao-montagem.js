// Opcional para mundos existentes. Faça backup antes de executar.
const CAMPOS = {
  tipo: "",
  intermediario: "",
  ajusteCustoPE: 0,
  nivelUsuario: null,
  nivelControlador: null,
  bonusTreinamentoUsuario: null,
  ataqueTreinado: "",
  resistenciaTreinada: "",
  periciasTreinadas: {}
};

export async function migrarMontagemInvocacoes({ dryRun = true } = {}) {
  if (!game.user?.isGM) throw new Error("Somente o Mestre pode migrar as invocações.");
  const atualizacoes = [];
  for (const actor of game.actors) {
    if (actor.type !== "invocacao") continue;
    const { montagem } = actor.toObject().system ?? {};
    const changes = Object.fromEntries(
      Object.entries(CAMPOS)
        .filter(([campo]) => montagem?.[campo] === undefined)
        .map(([campo, valor]) => [`system.montagem.${campo}`, valor])
    );
    if (Object.keys(changes).length) atualizacoes.push({ actor, changes });
  }
  if (!dryRun) {
    for (const { actor, changes } of atualizacoes) await actor.update(changes);
  }
  return { dryRun, invocacoes: atualizacoes.map(({ actor }) => actor.name) };
}
