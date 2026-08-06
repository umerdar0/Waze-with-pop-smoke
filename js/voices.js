/*
 * Voice packs: turn raw OSRM maneuver data into spoken lines.
 * "Pop Smoke" is a hype/tactical-radio STYLE pack (text phrasing + pitch/rate),
 * not a synthesized likeness of any real person's voice.
 */

function cap(word) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function directionWord(modifier) {
  const map = {
    "uturn": "around",
    "sharp right": "sharp right",
    "right": "right",
    "slight right": "slight right",
    "straight": "straight ahead",
    "slight left": "slight left",
    "left": "left",
    "sharp left": "sharp left",
  };
  return map[modifier] || "ahead";
}

const VOICE_PACKS = {
  standard: {
    label: "Standard",
    rate: 1.0,
    pitch: 1.0,

    depart() {
      return "Starting route.";
    },

    instruction(step, distanceText) {
      const { type, modifier } = step.maneuver;
      const road = step.name && step.name.length ? ` onto ${step.name}` : "";

      switch (type) {
        case "depart":
          return `Head ${modifier && modifier !== "uturn" ? directionWord(modifier) : "out"}${road}.`;
        case "arrive":
          return "You have arrived at your destination.";
        case "roundabout":
        case "rotary":
          return `In ${distanceText}, enter the roundabout and take the ${ordinal(step.maneuver.exit || 1)} exit.`;
        case "exit roundabout":
        case "exit rotary":
          return `Exit the roundabout${road}.`;
        case "fork":
          return `In ${distanceText}, keep ${directionWord(modifier)} at the fork.`;
        case "merge":
          return `In ${distanceText}, merge ${directionWord(modifier)}.`;
        case "end of road":
          return `In ${distanceText}, turn ${directionWord(modifier)} at the end of the road${road}.`;
        case "continue":
        case "new name":
          return `Continue straight${road}.`;
        case "use lane":
          return `Stay in lane, continuing${road}.`;
        default:
          if (modifier === "uturn") return `In ${distanceText}, make a U-turn${road}.`;
          return `In ${distanceText}, turn ${directionWord(modifier)}${road}.`;
      }
    },

    nowInstruction(step) {
      const { type, modifier } = step.maneuver;
      const road = step.name && step.name.length ? ` onto ${step.name}` : "";

      switch (type) {
        case "arrive":
          return "You have arrived at your destination.";
        case "roundabout":
        case "rotary":
          return `Enter the roundabout now and take the ${ordinal(step.maneuver.exit || 1)} exit.`;
        case "fork":
          return `Keep ${directionWord(modifier)} at the fork now.`;
        case "merge":
          return `Merge ${directionWord(modifier)} now.`;
        case "end of road":
          return `Turn ${directionWord(modifier)} now at the end of the road${road}.`;
        default:
          if (modifier === "uturn") return `Make a U-turn now${road}.`;
          return `Turn ${directionWord(modifier)} now${road}.`;
      }
    },

    reroute() {
      return "Recalculating route.";
    },

    offRoute() {
      return "You are off route.";
    },
  },

  popsmoke: {
    label: "Pop Smoke",
    rate: 1.12,
    pitch: 0.82,

    depart() {
      return "Copy that. Popping smoke — route is live, let's move!";
    },

    instruction(step, distanceText) {
      const { type, modifier } = step.maneuver;
      const road = step.name && step.name.length ? `, on ${step.name}` : "";

      switch (type) {
        case "depart":
          return `We're oscar mike${road}. Stay frosty.`;
        case "arrive":
          return "Target location reached. Mission complete, smoke 'em out!";
        case "roundabout":
        case "rotary":
          return `Heads up, roundabout in ${distanceText} — take the ${ordinal(step.maneuver.exit || 1)} exit and push through.`;
        case "exit roundabout":
        case "exit rotary":
          return `Breaking off the roundabout${road}, go go go!`;
        case "fork":
          return `Fork ahead in ${distanceText} — stay ${directionWord(modifier)}, hold the line.`;
        case "merge":
          return `Merge ${directionWord(modifier)} in ${distanceText} — clear your lane and move.`;
        case "end of road":
          return `Dead end in ${distanceText} — cut ${directionWord(modifier)}${road}.`;
        case "continue":
        case "new name":
          return `Hold your heading${road}. Straight and steady.`;
        case "use lane":
          return `Lock that lane${road}, keep pushing forward.`;
        default: {
          if (modifier === "uturn") return `Pop smoke! Flip it around in ${distanceText}${road} — U-turn, let's go!`;
          const emphasis = modifier === "left" || modifier === "right" ? "Hard " : "";
          const word = emphasis ? directionWord(modifier) : cap(directionWord(modifier));
          return `Pop smoke! ${emphasis}${word} in ${distanceText}${road} — move, move, move!`;
        }
      }
    },

    nowInstruction(step) {
      const { type, modifier } = step.maneuver;
      const road = step.name && step.name.length ? `, on ${step.name}` : "";

      switch (type) {
        case "arrive":
          return "Target location reached. Mission complete, smoke 'em out!";
        case "roundabout":
        case "rotary":
          return `Roundabout now — take the ${ordinal(step.maneuver.exit || 1)} exit, push through!`;
        case "fork":
          return `Fork now — stay ${directionWord(modifier)}, hold the line!`;
        case "merge":
          return `Merge ${directionWord(modifier)} now — clear your lane!`;
        case "end of road":
          return `Dead end — cut ${directionWord(modifier)} now${road}!`;
        default: {
          if (modifier === "uturn") return `Pop smoke! Flip it around now${road}!`;
          const emphasis = modifier === "left" || modifier === "right" ? "Hard " : "";
          const word = emphasis ? directionWord(modifier) : cap(directionWord(modifier));
          return `Pop smoke! ${emphasis}${word} now${road} — move, move, move!`;
        }
      }
    },

    reroute() {
      return "We lost the marker — popping new smoke, recalculating.";
    },

    offRoute() {
      return "You're off the grid! Bring it back to the route.";
    },
  },
};

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
