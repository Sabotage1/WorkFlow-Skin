import type { JsonMap, Profile } from "../api/types";

type TclFields = ReadonlyMap<string, string>;
type Pump = "pressure" | "flow";
type TclWord = { value: string; start: number; end: number };

// Decent exports profile settings as Tcl lists. Read the words as data without
// Tcl evaluation, variable substitution or command substitution.
function tokenize(text: string, comments = false): TclWord[] {
  const result: TclWord[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    if (/\s/.test(text[cursor])) {
      cursor++;
      continue;
    }
    if (comments && text[cursor] === "#" && !text.slice(text.lastIndexOf("\n", cursor - 1) + 1, cursor).trim()) {
      const end = text.indexOf("\n", cursor);
      cursor = end === -1 ? text.length : end + 1;
      continue;
    }

    const start = cursor;
    const delimiter = text[cursor];
    if (delimiter === "{") {
      cursor++;
      let depth = 1;
      while (cursor < text.length && depth > 0) {
        const char = text[cursor++];
        if (char === "\\") cursor++;
        else if (char === "{") depth++;
        else if (char === "}") depth--;
      }
      if (depth || (cursor < text.length && !/\s/.test(text[cursor]))) throw new Error("Invalid braces in the TCL profile.");
      result.push({ value: text.slice(start + 1, cursor - 1), start, end: cursor });
      continue;
    }

    const quoted = delimiter === '"';
    if (quoted) cursor++;
    let value = "";
    let closed = !quoted;
    while (cursor < text.length) {
      const char = text[cursor];
      if (!quoted && /\s/.test(char)) break;
      cursor++;
      if (quoted && char === '"') {
        closed = true;
        break;
      }
      if (char === "\\") {
        if (cursor >= text.length) throw new Error("Incomplete escape in the TCL profile.");
        const escaped = text[cursor++];
        value += escaped === "n" ? "\n" : escaped === "t" ? "\t" : escaped;
      } else {
        value += char;
      }
    }
    if (!closed || (quoted && cursor < text.length && !/\s/.test(text[cursor]))) throw new Error("Invalid quotes in the TCL profile.");
    result.push({ value, start, end: cursor });
  }
  return result;
}

const words = (text: string) => tokenize(text).map(({ value }) => value);

function fields(tokens: string[]): TclFields {
  if (tokens.length % 2) throw new Error("The TCL profile has a setting without a value.");
  const values = new Map<string, string>();
  for (let index = 0; index < tokens.length; index += 2) values.set(tokens[index], tokens[index + 1]);
  return values;
}

function profileFields(text: string): TclFields {
  const tokens = tokenize(text, true);
  if (tokens.length === 1 && text[tokens[0].start] === "{") return fields(words(tokens[0].value));
  const rows: string[][] = [];
  let row: string[] = [];
  let previousEnd = 0;
  for (const token of tokens) {
    if (row.length && text.slice(previousEnd, token.start).includes("\n")) {
      rows.push(row);
      row = [];
    }
    row.push(token.value);
    previousEnd = token.end;
  }
  if (row.length) rows.push(row);
  if (rows.length <= 1) return fields(row);
  return new Map(rows.map(([key, ...values]) => {
    if (!values.length) throw new Error("The TCL profile has a setting without a value.");
    return [key, values.join(" ")];
  }));
}

function number(values: TclFields, key: string, fallback?: number): number {
  const raw = values.get(key);
  const value = raw?.trim() ? Number(raw) : fallback;
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    throw new Error("Invalid value for " + key.replace(/_/g, " ") + " in the TCL profile.");
  }
  return value;
}

function advancedStep(values: TclFields, index: number): JsonMap {
  const pump = values.get("pump") || "pressure";
  if (pump !== "pressure" && pump !== "flow") throw new Error("TCL brew steps must use pressure or flow.");
  const step: JsonMap = {
    name: values.get("name")?.trim() || "Step " + (index + 1),
    pump,
    [pump]: number(values, pump),
    temperature: number(values, "temperature"),
    seconds: number(values, "seconds"),
    transition: values.get("transition") || "fast",
    sensor: values.get("sensor") || "coffee",
    weight: number(values, "weight", 0),
    volume: number(values, "volume", 0)
  };
  const exitEnabled = values.get("exit_if") ?? "0";
  if (exitEnabled === "1" || /^(true|yes|on)$/i.test(exitEnabled)) {
    const type = values.get("exit_type") ?? "";
    const match = /^(pressure|flow)_(over|under)$/.exec(type);
    if (!match) throw new Error("Invalid early exit in the TCL profile.");
    step.exit = { type: match[1], condition: match[2], value: number(values, "exit_" + type) };
  }
  const limit = number(values, "max_flow_or_pressure", 0);
  if (limit > 0) step.limiter = { value: limit, range: number(values, "max_flow_or_pressure_range", 0.6) };
  return step;
}

function simpleSteps(values: TclFields, mode: Pump) {
  const steps: JsonMap[] = [];
  const baseTemperature = number(values, "espresso_temperature");
  const stepped = number(values, "espresso_temperature_steps_enabled", 0) === 1;
  const temperature = (stage: number) => stepped ? number(values, "espresso_temperature_" + stage, baseTemperature) : baseTemperature;
  const makeStep = (name: string, pump: Pump, target: number, seconds: number, stage: number, transition = "fast") => ({
    name, pump, [pump]: target, seconds, temperature: temperature(stage), transition, sensor: "coffee", weight: 0, volume: 0
  });
  const preinfusionTime = number(values, "preinfusion_time", 0);
  const boost = stepped ? number(values, "temp_bump_time_seconds", 2) : 0;
  if (boost || preinfusionTime) {
    const flow = number(values, "preinfusion_flow_rate");
    const stop = number(values, "preinfusion_stop_pressure", 0);
    const exit = stop > 0 ? { type: "pressure", condition: "over", value: stop } : null;
    if (boost > 0) steps.push({ ...makeStep("Preinfusion boost", "flow", flow, boost, 0), exit });
    if (preinfusionTime > boost) steps.push({ ...makeStep("Preinfusion", "flow", flow, preinfusionTime - boost, 1), exit });
  }
  let countStart = steps.length;
  const opposite = mode === "pressure" ? "flow" : "pressure";
  const limit = number(values, "maximum_" + opposite, 0);
  const limiter = limit > 0 ? { value: limit, range: number(values, "maximum_" + opposite + "_range_default", 0.6) } : null;
  let hold = number(values, "espresso_hold_time", 0);
  let decline = number(values, "espresso_decline_time", 0);
  const holdKey = mode === "pressure" ? "espresso_pressure" : "flow_profile_hold";
  const declineKey = mode === "pressure" ? "pressure_end" : "flow_profile_decline";
  const brewStep = (name: string, key: string, seconds: number, stage: number, transition?: string) => {
    steps.push({ ...makeStep(name, mode, number(values, key), seconds, stage, transition), limiter });
  };
  if (mode === "pressure" && hold > 3) {
    brewStep("Rise", holdKey, 3, 2);
    hold -= 3;
    countStart++;
  }
  if (hold > 0) brewStep("Hold", holdKey, hold, 2);
  if (mode === "pressure" && hold < 3 && decline > 3) {
    brewStep("Rise", holdKey, 3, 3);
    decline -= 3;
    countStart++;
  }
  if (decline > 0) brewStep("Decline", declineKey, decline, 3, "smooth");
  return { steps, countStart: Math.min(countStart, Math.max(0, steps.length - 1)) };
}

const beverageAliases = new Map([
  ["filter", "pourover"], ["tea", "pourover"], ["tea_portafilter", "pourover"], ["descale", "cleaning"]
]);

export function parseTclProfile(text: string): Profile {
  const settings = profileFields(text);
  const title = settings.get("profile_title")?.trim();
  if (!title) throw new Error("Choose a Decent TCL profile file with a profile title.");
  const type = settings.get("settings_profile_type") ?? "";
  const mode = ["settings_2", "settings_2a", "settings_profile_pressure"].includes(type) ? "pressure"
    : ["settings_2b", "settings_profile_flow"].includes(type) ? "flow" : undefined;
  const rawFrames = settings.get("advanced_shot") ?? "";
  const frames = words(rawFrames);
  if (frames.length && !rawFrames.trimStart().startsWith("{")) frames.splice(0, frames.length, rawFrames);
  const storedFrames = frames.length > 0;
  const { steps, countStart } = storedFrames
    ? { steps: frames.map((frame, index) => advancedStep(fields(words(frame)), index)),
      countStart: number(settings, "final_desired_shot_volume_advanced_count_start", 0) }
    : mode ? simpleSteps(settings, mode) : { steps: [], countStart: 0 };
  if (!steps.length) throw new Error("The TCL profile contains no brew steps.");
  const target = (name: string) => {
    const key = "final_desired_shot_" + name;
    const advancedKey = key + "_advanced";
    const [first, second] = storedFrames ? [advancedKey, key] : [key, advancedKey];
    return settings.get(first)?.trim() ? number(settings, first) : number(settings, second, 0);
  };
  const beverage = settings.get("beverage_type") || "espresso";
  return {
    title,
    author: settings.get("author"),
    notes: settings.get("profile_notes"),
    beverage_type: beverageAliases.get(beverage) ?? beverage,
    version: "2",
    steps,
    target_weight: target("weight"),
    target_volume: target("volume"),
    target_volume_count_start: countStart,
    tank_temperature: number(settings, "tank_desired_water_temperature", 0)
  };
}
