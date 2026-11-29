import type { ReaPrimeApi } from "../api/reaprime";
import type { Profile, ShotSnapshot } from "../api/types";
import { machineTimestampMs, scaleTimestampMs } from "./shotWindow";

export const MIN_FLOW_MULTIPLIER = 0.13;
export const MAX_FLOW_MULTIPLIER = 2;
const AUTO_FLOW_PLUGIN = "auto-flow-cal.reaplugin";

export function flowMultiplier(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= MIN_FLOW_MULTIPLIER && value <= MAX_FLOW_MULTIPLIER
    ? Math.round(value * 1000) / 1000 : undefined;
}

export const FLOW_TESTS = [
  { flow: 2, seconds: 30 },
  { flow: 8, seconds: 10 },
  { flow: 5, seconds: 12 }
] as const;

export type FlowTest = (typeof FLOW_TESTS)[number];

export function flowTestProfile({ flow, seconds }: FlowTest): Profile {
  return {
    title: `Flow calibration · ${flow} mL/s × ${seconds} s`,
    version: "2", author: "WorkFlow", beverage_type: "calibrate", tank_temperature: 0,
    target_weight: 0, target_volume: 0, target_volume_count_start: 0,
    steps: [{ name: "Measure water flow", pump: "flow", flow, transition: "fast", sensor: "water", temperature: 80,
      seconds, weight: 0, volume: flow * seconds + 15, limiter: { value: 8, range: 1 } }]
  };
}

export function recordedFlowComparison(samples: ShotSnapshot[]) {
  const timed = samples.flatMap((sample) => {
    const time = machineTimestampMs(sample);
    const flow = sample.machine?.flow;
    const pressure = sample.machine?.pressure;
    return time !== null && typeof flow === "number" && Number.isFinite(flow) && flow > 0.1
      && typeof pressure === "number" && Number.isFinite(pressure) ? [{ time, flow, pressure }] : [];
  }).sort((a, b) => a.time - b.time);
  const first = timed[0]?.time;
  const last = timed[timed.length - 1]?.time;
  if (first === undefined || last - first < 5000) return null;
  // Leave out the startup ramp and the end of the pour.
  const stable = timed.filter(({ time }) => time >= first + 2000 && time <= last - 1000);
  if (stable.length < 4 || Math.max(...stable.map(({ pressure }) => pressure)) - Math.min(...stable.map(({ pressure }) => pressure)) > 0.75) return null;
  const start = stable[0].time;
  const end = stable[stable.length - 1].time;
  const weights = samples.flatMap((sample) => {
    const time = scaleTimestampMs(sample);
    const weight = sample.scale?.weight;
    return time !== null && time >= start && time <= end && typeof weight === "number" && Number.isFinite(weight)
      ? [{ time, weight }] : [];
  }).sort((a, b) => a.time - b.time);
  const from = weights[0];
  const to = weights[weights.length - 1];
  const elapsed = from && to ? (to.time - from.time) / 1000 : 0;
  if (elapsed < 2 || to.weight <= from.weight) return null;
  const matched = stable.filter(({ time }) => time >= from.time && time <= to.time);
  if (matched.length < 3) return null;
  return {
    measured: (to.weight - from.weight) / elapsed,
    reported: matched.reduce((sum, sample) => sum + sample.flow, 0) / matched.length
  };
}

type CalibrationJournal = { baseline: number; applied: number; previous?: number };
export type FlowCalibrationReading = { machine: number; baseline: number; managedByPlugin: boolean };

export class FlowCalibration {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly api: ReaPrimeApi, private readonly namespace: string) {}

  private serialized<T>(task: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      if (typeof navigator !== "undefined" && navigator.locks) {
        return await navigator.locks.request("workflow-machine-flow-calibration", task);
      }
      return task();
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async identity(): Promise<string> {
    const { serialNumber } = await this.api.getFirmwareMachineInfo();
    if (!serialNumber?.trim()) throw new Error("Connect a machine with a readable serial number.");
    return `flow-calibration-${serialNumber.trim()}`;
  }

  private async isManagedByPlugin(): Promise<boolean> {
    const plugins = await this.api.listPlugins();
    const plugin = plugins.find(({ id }) => id === AUTO_FLOW_PLUGIN);
    if (!plugin?.loaded) return false;
    const settings = await this.api.getPluginSettings(AUTO_FLOW_PLUGIN);
    const flag = (key: string, fallback: boolean) => {
      const value = settings?.[key];
      const defaultValue = (plugin.settings?.[key] as { default?: boolean } | undefined)?.default;
      return typeof value === "boolean" ? value : typeof defaultValue === "boolean" ? defaultValue : fallback;
    };
    return flag("Enabled", true) && !flag("DryRun", false);
  }

  private async readMachine() {
    const live = flowMultiplier((await this.api.getMachineCalibration()).flowMultiplier);
    if (live === undefined) throw new Error("Decaid did not report a supported flow multiplier.");
    return live;
  }

  private async context() {
    const key = await this.identity();
    const [machine, journal] = await Promise.all([this.readMachine(), this.api.getKv<CalibrationJournal>(this.namespace, key)]);
    const owned = [flowMultiplier(journal?.applied), flowMultiplier(journal?.previous)].includes(machine)
      ? flowMultiplier(journal?.baseline) : undefined;
    return { key, machine, journal, baseline: owned ?? machine, owned: owned !== undefined };
  }

  private async write(key: string, value: number) {
    if (await this.isManagedByPlugin()) throw new Error("The Auto Flow Calibration plugin is managing this machine.");
    const state = await this.api.getMachineState();
    if (state.connected === false || state.state?.state?.toLowerCase() !== "idle" || await this.identity() !== key) {
      throw new Error("Wait for the same machine to become idle before changing flow calibration.");
    }
    await this.api.updateMachineCalibration({ flowMultiplier: value });
    if (await this.identity() !== key || (await this.readMachine()) !== value) {
      throw new Error("Decaid could not confirm the flow calibration change.");
    }
  }

  read(): Promise<FlowCalibrationReading> {
    return this.serialized(async () => {
      const [current, managedByPlugin] = await Promise.all([this.context(), this.isManagedByPlugin()]);
      return { machine: current.machine, baseline: current.baseline, managedByPlugin };
    });
  }

  saveDefault(value: number) {
    return this.serialized(async () => {
      const multiplier = flowMultiplier(value);
      if (multiplier === undefined) throw new Error("Enter a multiplier between 0.13 and 2.0.");
      const current = await this.context();
      if (current.owned) {
        if (await this.isManagedByPlugin()) throw new Error("The Auto Flow Calibration plugin is managing this machine.");
        await this.api.putKv(this.namespace, current.key, { baseline: multiplier, applied: current.machine });
      } else if (multiplier !== current.machine) {
        await this.write(current.key, multiplier);
      }
    });
  }

  select<T>(managed: boolean, override: number | undefined, apply: () => Promise<T>): Promise<T>;
  select<T>(managed: boolean, override: number | undefined, apply: () => Promise<T>, superseded: () => boolean): Promise<T | undefined>;
  select<T>(managed: boolean, override: number | undefined, apply: () => Promise<T>, superseded?: () => boolean): Promise<T | undefined> {
    if (!managed && override === undefined) return apply();
    return this.serialized(async () => {
      if (superseded?.()) return undefined;
      const current = await this.context();
      if (superseded?.()) return undefined;
      const desired = flowMultiplier(override) ?? current.baseline;
      if (desired === current.machine) return apply();
      // Save the baseline before the hardware write so an interrupted session can restore it.
      const restoring = override === undefined;
      const intended = { baseline: current.baseline, applied: desired };
      if (!restoring) await this.api.putKv(this.namespace, current.key, {
        ...intended, ...(current.owned ? { previous: current.machine } : {})
      });
      let result: T;
      try {
        await this.write(current.key, desired);
        result = await apply();
      } catch (error) {
        // A failed request may still have reached the machine.
        if (await this.identity() === current.key && await this.readMachine() === desired) await this.write(current.key, current.machine);
        if (!restoring) await this.api.putKv(this.namespace, current.key, current.owned ? current.journal : {});
        throw error;
      }
      if (restoring) await this.api.putKv(this.namespace, current.key, {}).catch(() => undefined);
      else if (current.owned) await this.api.putKv(this.namespace, current.key, intended).catch(() => undefined);
      return result;
    });
  }
}
