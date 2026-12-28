import { useCircuitStore } from "../../store/circuitStore";
import { useSimulationStore } from "../../store/simulationStore";

/** Place and start a beginner-friendly 2-input AND Gate + LED demo circuit. */
export function loadStarterAndGate(): void {
  const circuit = useCircuitStore.getState();
  if (circuit.project.mode !== "schematic") circuit.setEditorMode("schematic");

  const swA = circuit.addComponent("input-toggle", { x: -180, y: -40 });
  const swB = circuit.addComponent("input-toggle", { x: -180, y: 40 });
  const gate = circuit.addComponent("gate-and", { x: -20, y: 0 });
  const led = circuit.addComponent("output-led-green", { x: 140, y: 0 });
  const gnd = circuit.addComponent("power-gnd", { x: 240, y: 60 });
  if (!swA || !swB || !gate || !led || !gnd) return;

  circuit.addWire(
    { componentId: swA.id, pinId: swA.pins[0].id },
    { componentId: gate.id, pinId: gate.pins[0].id },
  );
  circuit.addWire(
    { componentId: swB.id, pinId: swB.pins[0].id },
    { componentId: gate.id, pinId: gate.pins[1].id },
  );
  circuit.addWire(
    { componentId: gate.id, pinId: gate.pins[2].id },
    { componentId: led.id, pinId: led.pins[0].id },
  );
  circuit.addWire(
    { componentId: led.id, pinId: led.pins[1].id },
    { componentId: gnd.id, pinId: gnd.pins[0].id },
    [{ x: 240, y: 0 }],
  );

  const latest = useCircuitStore.getState().project;
  const sim = useSimulationStore.getState();
  sim.runSimulation({
    components: latest.components,
    wires: latest.wires,
    nets: latest.nets,
    breadboard: latest.breadboard,
  });
  sim.appendLog("info", "STARTER", "Loaded AND Gate starter circuit — click switches to toggle inputs!");
}

/** Place and start a powered SN7474N D Flip-Flop starter circuit with manual clock pulse. */
export function loadStarterFlipFlop(): void {
  const circuit = useCircuitStore.getState();
  if (circuit.project.mode !== "schematic") circuit.setEditorMode("schematic");

  const vcc = circuit.addComponent("power-vcc", { x: -240, y: -120 });
  const gnd = circuit.addComponent("power-gnd", { x: -240, y: 120 });
  const swD = circuit.addComponent("input-toggle", { x: -220, y: -20 });
  const pulse = circuit.addComponent("input-manual-clock", { x: -220, y: 40 });
  const ic = circuit.addComponent("ttl-7474", { x: 0, y: 0 });
  const probeQ = circuit.addComponent("output-probe", { x: 220, y: -20 });
  if (!vcc || !gnd || !swD || !pulse || !ic || !probeQ) return;

  const findPin = (name: string) => ic.pins.find((p) => p.name === name);
  const pVcc = findPin("VCC");
  const pGnd = findPin("GND");
  const pPre = findPin("1PRE");
  const pClr = findPin("1CLR");
  const pD = findPin("1D");
  const pClk = findPin("1CLK");
  const pQ = findPin("1Q");
  if (!pVcc || !pGnd || !pPre || !pClr || !pD || !pClk || !pQ) return;

  circuit.addWire(
    { componentId: vcc.id, pinId: vcc.pins[0].id },
    { componentId: ic.id, pinId: pVcc.id },
    [{ x: 120, y: -120 }],
  );
  circuit.addWire(
    { componentId: gnd.id, pinId: gnd.pins[0].id },
    { componentId: ic.id, pinId: pGnd.id },
  );
  circuit.addWire(
    { componentId: vcc.id, pinId: vcc.pins[0].id },
    { componentId: ic.id, pinId: pPre.id },
  );
  circuit.addWire(
    { componentId: vcc.id, pinId: vcc.pins[0].id },
    { componentId: ic.id, pinId: pClr.id },
  );
  circuit.addWire(
    { componentId: swD.id, pinId: swD.pins[0].id },
    { componentId: ic.id, pinId: pD.id },
  );
  circuit.addWire(
    { componentId: pulse.id, pinId: pulse.pins[0].id },
    { componentId: ic.id, pinId: pClk.id },
  );
  circuit.addWire(
    { componentId: ic.id, pinId: pQ.id },
    { componentId: probeQ.id, pinId: probeQ.pins[0].id },
  );

  const latest = useCircuitStore.getState().project;
  const sim = useSimulationStore.getState();
  sim.runSimulation({
    components: latest.components,
    wires: latest.wires,
    nets: latest.nets,
    breadboard: latest.breadboard,
  });
  sim.appendLog("info", "STARTER", "Loaded SN7474N D Flip-Flop demo — toggle D and click Pulse CLK!");
}

/** Place and start a Seven-Segment Display demo showing digit "7" with toggleable segments. */
export function loadStarterSevenSeg(): void {
  const circuit = useCircuitStore.getState();
  if (circuit.project.mode !== "schematic") circuit.setEditorMode("schematic");

  const vcc = circuit.addComponent("power-vcc", { x: -200, y: -120 });
  const swD = circuit.addComponent("input-toggle", { x: -220, y: -20 });
  const swE = circuit.addComponent("input-toggle", { x: -220, y: 20 });
  const swF = circuit.addComponent("input-toggle", { x: -220, y: 60 });
  const swG = circuit.addComponent("input-toggle", { x: -220, y: 100 });
  const seg = circuit.addComponent("output-7seg", { x: 60, y: 0 });
  if (!vcc || !swD || !swE || !swF || !swG || !seg) return;

  const pinByName = (name: string) => seg.pins.find((p) => p.name === name);
  const pa = pinByName("a");
  const pb = pinByName("b");
  const pc = pinByName("c");
  const pd = pinByName("d");
  const pe = pinByName("e");
  const pf = pinByName("f");
  const pg = pinByName("g");
  if (!pa || !pb || !pc || !pd || !pe || !pf || !pg) return;

  circuit.addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: seg.id, pinId: pa.id }, [{ x: -60, y: -100 }]);
  circuit.addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: seg.id, pinId: pb.id }, [{ x: -80, y: -100 }]);
  circuit.addWire({ componentId: vcc.id, pinId: vcc.pins[0].id }, { componentId: seg.id, pinId: pc.id }, [{ x: -100, y: -100 }]);
  circuit.addWire({ componentId: swD.id, pinId: swD.pins[0].id }, { componentId: seg.id, pinId: pd.id });
  circuit.addWire({ componentId: swE.id, pinId: swE.pins[0].id }, { componentId: seg.id, pinId: pe.id });
  circuit.addWire({ componentId: swF.id, pinId: swF.pins[0].id }, { componentId: seg.id, pinId: pf.id });
  circuit.addWire({ componentId: swG.id, pinId: swG.pins[0].id }, { componentId: seg.id, pinId: pg.id });

  const latest = useCircuitStore.getState().project;
  const sim = useSimulationStore.getState();
  sim.runSimulation({
    components: latest.components,
    wires: latest.wires,
    nets: latest.nets,
    breadboard: latest.breadboard,
  });
  sim.appendLog("info", "STARTER", "Loaded 7-Segment Display (shows 7) — toggle d, e, f, g switches to form 0, 3, 8, 9!");
}
