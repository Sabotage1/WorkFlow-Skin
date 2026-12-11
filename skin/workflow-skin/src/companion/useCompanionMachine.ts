import { useEffect, useRef, useState } from "react";
import type { ReaPrimeApi } from "../api/reaprime";
import type { MachineState } from "../api/types";
import { compactMachineMode, isSleepingMode } from "../lib/machineMode";

const refreshMs = 2500;
const readTimeoutMs = 2000;
type PowerAction = "wake" | "sleep";

function allowedPowerAction(machine: MachineState | null): PowerAction | null {
  if (machine?.connected === false) return null;
  const mode = compactMachineMode(machine?.state?.state);
  if (mode === "sleeping") return "wake";
  if (mode === "idle" || mode === "schedidle") return "sleep";
  return null;
}

function powerStateConfirmed(machine: MachineState | null, action: PowerAction): boolean {
  return Boolean(machine && machine.connected !== false && machine.state?.state &&
    isSleepingMode(machine.state.state) === (action === "sleep"));
}

export function useCompanionMachine(api: ReaPrimeApi) {
  const [connection, setConnection] = useState<"connecting" | "online" | "offline">("connecting");
  const [machine, setMachine] = useState<MachineState | null>(null);
  const [pendingPower, setPendingPower] = useState<PowerAction | null>(null);
  const [powerError, setPowerError] = useState("");
  const powerPending = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    let active = true;
    let reading = false;

    function offline() {
      generation.current += 1;
      setConnection("offline");
      setMachine(null);
    }

    async function refresh() {
      if (!active || reading || powerPending.current || document.visibilityState === "hidden") return;
      reading = true;
      const readGeneration = generation.current;
      try {
        const state = await api.getMachineState(readTimeoutMs).catch(() => null);
        // Decaid can still answer while it has lost its link to the espresso machine.
        const reachable = state !== null || await api.getAppInfo(readTimeoutMs).then(() => true, () => false);
        if (!active || generation.current !== readGeneration) return;
        setConnection(reachable ? "online" : "offline");
        setMachine(state);
      } finally {
        reading = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, refreshMs);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", offline);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", offline);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [api]);

  const availablePower = connection === "online" ? allowedPowerAction(machine) : null;

  async function changePower(action: PowerAction) {
    if (action !== availablePower || powerPending.current) return;
    powerPending.current = true;
    const commandGeneration = ++generation.current;
    setPendingPower(action);
    setPowerError("");
    try {
      const current = await api.getMachineState(readTimeoutMs);
      if (generation.current !== commandGeneration) return;
      setMachine(current);
      if (current.connected === false || !current.state?.state) throw new Error("Machine state unavailable");
      if (powerStateConfirmed(current, action)) return;
      if (allowedPowerAction(current) !== action) {
        setPowerError("Wait until the machine is idle to put it to sleep.");
        return;
      }

      // A timed-out request may already have reached the machine. Confirm its state before allowing a retry.
      await (action === "wake" ? api.wakeMachine() : api.sleepMachine()).catch(() => undefined);
      for (const delay of [0, 350, 800, 1600, 2500]) {
        if (delay) await new Promise<void>((resolve) => window.setTimeout(resolve, delay));
        if (generation.current !== commandGeneration) return;
        const state = await api.getMachineState(readTimeoutMs).catch(() => null);
        if (generation.current !== commandGeneration) return;
        if (state) setMachine(state);
        if (powerStateConfirmed(state, action)) return;
      }
      setPowerError(action === "wake"
        ? "Decaid couldn’t confirm the machine woke up. Try again."
        : "Decaid couldn’t confirm the machine went to sleep. Try again.");
    } catch {
      if (generation.current === commandGeneration) setPowerError("Could not reach the machine. Check its connection to Decaid.");
    } finally {
      powerPending.current = false;
      setPendingPower(null);
    }
  }

  return { connection, machine, availablePower, pendingPower, powerError, changePower };
}
