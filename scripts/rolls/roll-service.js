import { getNaturalD20Result } from "./roll-utils.js";

export async function executeRoll({
  actor,
  title,
  flavor,
  formula,
  rollMode,
  highlightNaturalD20 = false
}) {
  const rollData = typeof actor?.getRollData === "function"
    ? actor.getRollData()
    : actor?.system ?? {};

  const roll = await new Roll(formula, rollData).evaluate();

  const message = {
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: flavor || title
  };

  if (highlightNaturalD20) {
    if (message.flavor === title) delete message.flavor;
    message.content = await renderRollSection(roll, {
      label: title,
      naturalD20: getNaturalD20Result(roll)
    });
  }

  await roll.toMessage(
    message,
    {
      rollMode: rollMode || game.settings.get("core", "rollMode")
    }
  );

  return roll;
}

export async function renderRollSection(roll, { label, naturalD20, criticalThreat = false, damage = false }) {
  let state = damage ? "damage" : "normal";
  let badge = "";

  if (naturalD20 === 1) {
    state = "fumble";
    badge = "1 natural";
  } else if (naturalD20 === 20) {
    state = "critical";
    badge = "20 natural";
  } else if (criticalThreat) {
    state = "threat";
    badge = `Margem crítica · ${naturalD20} natural`;
  }

  return `
    <div class="jk-chat-roll-group jk-chat-dice-section jk-roll-state-${state}${damage ? " jk-damage-result-block" : ""}">
      <div class="jk-chat-dice-heading">
        <strong class="jk-chat-roll-label">${foundry.utils.escapeHTML(label)}</strong>
        ${badge ? `<span class="jk-chat-dice-badge">${badge}</span>` : ""}
      </div>
      <div class="jk-native-roll jk-roll-state-${state}">${await roll.render()}</div>
    </div>
  `;
}
