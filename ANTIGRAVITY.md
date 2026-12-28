# Digital Electronics Virtual Lab (DEVL)

> A browser-based digital electronics laboratory for designing, building, simulating, and analyzing digital circuits using virtual electronic components.

**Project Type:** Interactive Engineering Simulation Platform  
**Platform:** Web Application  
**Primary Goal:** Build a functional digital electronics laboratory accessible directly through a web browser.  
**Deployment:** GitHub Pages  
**Development Approach:** Modular, component-based, simulation-driven architecture.

---

# 1. Project Overview

Digital Electronics Virtual Lab (DEVL) is an interactive virtual laboratory designed to replicate the experience of working with digital electronics components in a physical laboratory.

Users should be able to select electronic components, place them on a virtual breadboard or schematic workspace, connect their pins using wires, configure inputs, run simulations, and observe the resulting circuit behavior.

The platform should provide two different circuit-building environments:

1. **Breadboard Mode:** A physical-style virtual electronics laboratory where users can place DIP ICs, switches, LEDs, resistors, power supplies, and other components.
2. **Schematic Mode:** A schematic-based circuit editor where users can construct digital circuits using standard logic symbols, IC symbols, and connecting wires.

Both environments must share the same underlying circuit representation and simulation engine.

The project should combine the usability of a modern engineering application with the educational value of an interactive electronics laboratory.

## Core Vision

Create a functional browser-based alternative for basic digital electronics experimentation, particularly for students learning digital logic, TTL ICs, combinational circuits, and sequential circuits.

The application must prioritize actual functionality and simulation accuracy over visual appearance alone.

---

# 2. Core Objectives

The application should eventually allow users to:

- Build digital circuits using virtual electronic components.
- Work with actual 7400-series TTL IC packages.
- Use individual logic gates.
- Connect components through interactive wires.
- Configure digital inputs and clock signals.
- Simulate combinational and sequential circuits.
- Observe LED outputs and digital signal transitions.
- Visualize waveforms using an oscilloscope and logic analyzer.
- Switch between breadboard and schematic environments.
- Save, reopen, import, and export circuit projects.
- Experiment with predefined circuit examples.

The application must work entirely on the client side for its initial releases.

No backend or paid external service should be required.

---

# 3. Technology Stack

Use the following technology stack.

| Technology | Purpose |
|---|---|
| React | Frontend application |
| TypeScript | Application logic and type safety |
| Vite | Development server and production build |
| Tailwind CSS | Styling and responsive layouts |
| shadcn/ui | Reusable UI components |
| Zustand | Application state management |
| SVG | Circuit graphics and component rendering |
| React Flow (@xyflow/react) | Schematic editor foundation |
| IndexedDB | Persistent circuit storage |
| LocalStorage | Lightweight preferences |
| Lucide React | Icons |
| Vitest | Unit and simulation testing |
| React Testing Library | Component testing |
| GitHub Actions | Automated deployment |
| GitHub Pages | Static hosting |

### Important architectural requirement

Do not place the entire application inside one React component.

Use a modular architecture with separate layers for:

- User interface
- Circuit editing
- Component definitions
- Circuit data
- Simulation
- Persistence
- Testing

The simulation engine must remain independent of React components.

---

# 4. Application Design and User Experience

## 4.1 Visual Direction

The application should use a modern dark engineering dashboard aesthetic.

The interface should feel like professional electronics design software rather than a conventional educational website.

### Design characteristics

- Dark graphite background.
- Subtle borders and panel separation.
- Professional typography.
- Clear visual hierarchy.
- Minimal unnecessary decoration.
- Precise technical diagrams.
- Consistent component dimensions.
- Smooth but restrained animations.
- Functional toolbars and contextual panels.
- Responsive layout.

Suggested color palette:

| Element | Color |
|---|---|
| Main background | #0B0F14 |
| Secondary background | #111821 |
| Panel background | #151D27 |
| Border | #263342 |
| Primary accent | #3B82F6 |
| Active signal | #22C55E |
| Inactive signal | #64748B |
| Warning | #F59E0B |
| Error | #EF4444 |
| Primary text | #E5E7EB |
| Secondary text | #94A3B8 |

These colors are design references. Maintain consistency throughout the application.

Do not use excessive gradients, glowing effects, large rounded cards, or unnecessary visual effects.

The workspace should receive the most visual attention.

## 4.2 Main Application Layout

The main laboratory interface should contain four primary areas.

### A. Top Navigation Bar

Include:

- Application logo and name.
- Project name.
- New Project.
- Save.
- Undo and Redo.
- Import Project.
- Export Project.
- Active editor mode.
- Simulation Run / Pause / Stop controls.

### B. Left Component Library

A collapsible sidebar containing searchable electronic components.

Organize components into expandable categories.

Categories:

1. Power Supplies
2. Input Devices
3. Logic Gates
4. TTL ICs
5. Flip-Flops
6. Registers and Counters
7. Output Devices
8. Passive Components
9. Instruments

Each component entry should display:

- Component name.
- Component symbol or thumbnail.
- Short description.
- Component category.

Components should be draggable from the library into the active workspace.

### C. Central Workspace

This is the most important area of the application.

It should support:

- Grid-based component placement.
- Dragging and repositioning.
- Pin selection.
- Wire drawing.
- Zooming and panning.
- Component rotation.
- Component deletion.
- Selection and multi-selection.
- Snap-to-grid.
- Context menus.

The workspace must support both breadboard and schematic modes.

### D. Right Properties Inspector

When a component is selected, display its relevant properties.

Examples:

For a switch:
- Switch state.
- HIGH / LOW.
- Component identification.

For an LED:
- Color.
- Current logic state.
- Connected pin information.

For a clock:
- Frequency.
- Period.
- Duty cycle.
- Start / Stop.

For a TTL IC:
- IC model.
- Pin configuration.
- Power status.
- Input and output states.

When nothing is selected, display general workspace properties.

### E. Bottom Simulation Panel

Include:

- Simulation status.
- Run / Pause / Reset.
- Simulation speed.
- Current simulation time.
- Circuit validation messages.
- Waveform viewer.
- Logic analyzer controls.

The panel should be collapsible.

---

# 5. Component Library

The component library should be expandable and registry-driven.

Each component must have a definition containing its metadata, pin configuration, visual representation, and simulation behavior.

## 5.1 TTL Logic ICs

The first TTL library should include:

| IC | Description |
|---|---|
| 7400 | Quad 2-input NAND |
| 7402 | Quad 2-input NOR |
| 7404 | Hex inverter |
| 7408 | Quad 2-input AND |
| 7432 | Quad 2-input OR |
| 7486 | Quad 2-input XOR |
| 7474 | Dual D Flip-Flop |
| 7476 | Dual JK Flip-Flop |

Implement the actual package pinouts.

For DIP ICs, display:

- Physical package shape.
- Pin numbers.
- Pin names.
- Pin connection points.
- Notch orientation.
- VCC and GND pins.
- Current pin signal values.

**Critical requirement:** A quad-gate IC must be represented as one physical IC containing multiple independent internal gates.

For example, the 7408 must contain four AND gates with the correct pin mapping.

Do not treat a 7408 as a single two-input AND gate.

All pin mappings must be verified against the relevant manufacturer's datasheet before implementation.

## 5.2 Individual Logic Gates

Support:

- AND
- OR
- NOT
- NAND
- NOR
- XOR
- XNOR
- BUFFER

Individual gates must work independently of physical TTL IC packages.

They should have their own visual symbols, input pins, output pins, and simulation functions.

## 5.3 Input Components

Implement:

- Toggle Switch
- Push Button
- DIP Switch
- Logic HIGH
- Logic LOW
- Clock Generator
- Manual Clock Pulse

Switches must be interactive during simulation.

## 5.4 Output Components

Implement:

- Single LED
- Red LED
- Green LED
- Blue LED
- LED Array
- Seven-Segment Display
- Logic Probe
- Buzzer (visual simulation)

Outputs must respond to actual simulation signals.

## 5.5 Power Components

Implement:

- DC Voltage Source
- AC Waveform Source
- VCC Terminal
- GND Terminal

Initially, AC and DC components should provide simplified source configuration and electrical validation.

Do not claim to provide full analog circuit simulation.

The first release should focus on digital logic simulation.

## 5.6 Sequential Components

Implement:

- SR Flip-Flop
- JK Flip-Flop
- D Flip-Flop
- T Flip-Flop
- Binary Counter
- Registers
- Shift Registers

Where possible, implement individual sequential components and corresponding physical TTL IC models separately, using shared behavior modules.

---

# 6. Dual Circuit Editing Environments

Both editors must use a shared circuit model.

Switching between editors must not destroy or alter circuit connectivity or component behavior.

## 6.1 Breadboard Mode

Breadboard mode should resemble a physical electronics laboratory.

Features:

- Virtual breadboard.
- Connected hole groups.
- Power rails.
- DIP IC placement.
- Pin-level connection points.
- Jumper wires.
- Component rotation.
- Switches and LEDs.
- Resistors and other passive components.
- VCC and GND rails.

The breadboard must have a real internal connectivity model.

For example, holes belonging to the same electrically connected breadboard row must share an electrical net.

Placing a component on the breadboard must not automatically connect its pins unless the physical layout establishes a connection.

IC packages should be positioned across the breadboard's central gap where appropriate.

## 6.2 Schematic Mode

Schematic mode should provide a professional digital circuit editor.

Features:

- Standard logic symbols.
- TTL IC symbols.
- Input and output terminals.
- Orthogonal connecting wires.
- Wire junctions.
- Pin labels.
- Grid snapping.
- Component positioning.
- Wire selection and deletion.
- Zoom and pan.
- Clear circuit organization.

Use SVG for custom symbols and precise pin positioning.

React Flow can provide the underlying node interaction where appropriate, but the application must retain control over electrical connections and simulation behavior.

---

# 7. Circuit Data Architecture

Use TypeScript interfaces to define all circuit entities.

Create separate types for:

- CircuitProject
- CircuitComponent
- Pin
- Wire
- Net
- ComponentDefinition
- SimulationState
- SimulationEvent

A circuit component should contain:

- Unique ID.
- Component type.
- Component name.
- Position.
- Rotation.
- Pin definitions.
- Component properties.
- Editor-specific layout information.

A wire should reference its source and destination pins.

The simulation should use electrical nets to represent connected conductors.

Multiple pins can belong to the same net.

Do not rely on direct pairwise wire connections alone for the final electrical connectivity model.

## Signal representation

Use four-state digital logic:

```typescript
export type LogicValue = 0 | 1 | "X" | "Z";
```

Definitions:

- 0: Logic LOW
- 1: Logic HIGH
- X: Unknown
- Z: High impedance

Implement correct four-state logic operations.

Include tests for every logic function.

---

# 8. Simulation Engine

Build a custom, modular digital simulation engine using TypeScript.

The engine must be independent of React and the rendering system.

## 8.1 Simulation Pipeline

The engine should follow this general sequence:

1. Receive user input changes.
2. Update input component states.
3. Resolve connected electrical nets.
4. Evaluate affected combinational components.
5. Schedule and propagate output changes.
6. Process sequential events and clock edges.
7. Update simulation outputs.
8. Notify the UI of relevant state changes.

The simulation should avoid unnecessary recalculation of unaffected components.

## 8.2 Combinational Logic

Implement:

- AND
- OR
- NOT
- NAND
- NOR
- XOR
- XNOR
- BUFFER

Support four-state input and output behavior.

Include appropriate tests for unknown and high-impedance signals.

## 8.3 Sequential Logic

Implement stateful simulation for:

- SR Flip-Flop.
- JK Flip-Flop.
- D Flip-Flop.
- T Flip-Flop.
- Registers.
- Counters.
- Shift Registers.

Support:

- Rising-edge triggering.
- Falling-edge triggering.
- Asynchronous reset.
- Asynchronous preset.
- State retention.
- Configurable propagation delays.

Use datasheet-appropriate behavior for physical TTL ICs.

## 8.4 Clock Generator

The clock generator should support:

- Adjustable frequency.
- Period.
- Duty cycle.
- Start.
- Pause.
- Reset.
- Manual pulse generation.

Clock simulation should be deterministic and based on simulation time.

Do not make the circuit's logical correctness depend on browser rendering frame rates.

## 8.5 TTL IC Simulation

Create separate behavior definitions for each supported IC.

For example:

- 7400: Four NAND gates.
- 7402: Four NOR gates.
- 7404: Six inverters.
- 7408: Four AND gates.
- 7432: Four OR gates.
- 7486: Four XOR gates.
- 7474: Two D flip-flops.
- 7476: Two JK flip-flops.

Internal gate connections must follow verified datasheet pin configurations.

Power pins must be validated.

Detect relevant issues such as:

- Missing VCC.
- Missing GND.
- Unconnected inputs.
- Invalid connections.
- Conflicting output drivers.
- Invalid component states.

Do not silently assume invalid circuits are functioning correctly.

---

# 9. Circuit Validation

Create a validation engine that checks circuit integrity.

Initial validation rules:

- Input pins must have valid connections or defined input states.
- Power pins must be connected appropriately.
- Output-to-output conflicts should be detected.
- Invalid pin references should be rejected.
- Unconnected required inputs should generate warnings.
- Incompatible component connections should be reported.
- Floating signals should be represented correctly.

Separate warnings from simulation-stopping errors.

Display understandable error messages in the application.

---

# 10. Waveform Viewer and Instruments

Develop a waveform visualization panel.

It should eventually support:

- Clock waveforms.
- Switch input signals.
- Gate outputs.
- Flip-flop outputs.
- Selected net signals.
- Multiple signal channels.
- Time scale.
- Zoom.
- Pause and resume.
- Signal labels.

Build a logic analyzer that allows users to select multiple signals for comparison.

The oscilloscope and logic analyzer should consume simulation data rather than independently calculating circuit behavior.

---

# 11. State Management

Use Zustand with three main stores.

### circuitStore

Manages:

- Project metadata.
- Components.
- Wires.
- Nets.
- Active editor mode.
- Circuit editing operations.

### simulationStore

Manages:

- Simulation status.
- Visible simulation time.
- Selected signals.
- Output snapshots.
- Simulation errors.

The actual simulation engine should maintain its own runtime state outside React's UI state.

### uiStore

Manages:

- Selected component.
- Active sidebar.
- Inspector visibility.
- Bottom panel visibility.
- Zoom level.
- Current tool.
- Dialog states.

Avoid putting the complete simulation engine into React component state.

---

# 12. Project Persistence

The initial application must work without an account or backend.

Use:

**IndexedDB**
- Store circuit projects.
- Store project metadata.
- Maintain multiple projects.
- Support automatic saving.

**LocalStorage**
- Theme preferences.
- UI settings.
- Lightweight user preferences.

**JSON Import/Export**
- Export circuit projects.
- Import circuit projects.
- Validate imported data.
- Support project versioning.

Example:

```json
{
  "id": "circuit-001",
  "name": "AND Gate Experiment",
  "version": "1.0.0",
  "mode": "schematic",
  "components": [],
  "wires": [],
  "settings": {
    "gridSize": 20,
    "snapToGrid": true
  }
}
```

The actual export must include all necessary component configurations, connections, and editor layouts.

Do not export temporary runtime simulation objects unless an explicit simulation snapshot option is implemented.

---

# 13. Suggested Folder Structure

Use the following feature-based project architecture.

```text
src/
│
├── app/
│   ├── App.tsx
│   ├── routes.tsx
│   └── providers.tsx
│
├── components/
│   ├── layout/
│   ├── common/
│   └── panels/
│
├── features/
│   ├── dashboard/
│   │
│   ├── breadboard/
│   │   ├── BreadboardCanvas.tsx
│   │   ├── BreadboardGrid.tsx
│   │   ├── BreadboardRenderer.tsx
│   │   └── breadboardModel.ts
│   │
│   ├── schematic/
│   │   ├── SchematicCanvas.tsx
│   │   ├── GateRenderer.tsx
│   │   ├── ICRenderer.tsx
│   │   └── WireRenderer.tsx
│   │
│   ├── components/
│   │   ├── ComponentFactory.ts
│   │   ├── ComponentRegistry.ts
│   │   ├── GateComponents.ts
│   │   ├── TTLComponents.ts
│   │   ├── InputComponents.ts
│   │   └── OutputComponents.ts
│   │
│   ├── simulation/
│   │   ├── engine/
│   │   ├── logic/
│   │   ├── sequential/
│   │   ├── devices/
│   │   └── validation/
│   │
│   ├── instruments/
│   │   ├── Oscilloscope.tsx
│   │   ├── LogicAnalyzer.tsx
│   │   └── WaveformViewer.tsx
│   │
│   └── projects/
│       ├── ProjectManager.tsx
│       ├── ProjectImporter.ts
│       └── ProjectExporter.ts
│
├── store/
│   ├── circuitStore.ts
│   ├── simulationStore.ts
│   └── uiStore.ts
│
├── services/
│   ├── storageService.ts
│   ├── exportService.ts
│   └── importService.ts
│
├── types/
│   ├── circuit.ts
│   ├── component.ts
│   ├── pin.ts
│   ├── wire.ts
│   └── simulation.ts
│
├── hooks/
├── utils/
├── data/
├── styles/
│
└── main.tsx
```

This is a target structure. Create directories and files progressively as functionality is developed.

Avoid generating dozens of empty files.

---

# 14. Development Roadmap

Develop the application incrementally.

Do not attempt to implement every feature in one generation.

## Milestone 1: Foundation and UI

- Initialize React, TypeScript and Vite.
- Configure Tailwind CSS.
- Establish the dark engineering design system.
- Create the application shell.
- Build the navigation system.
- Build the component library sidebar.
- Build the properties inspector.
- Build the simulation toolbar.
- Create the empty workspace.

**Acceptance criteria:** The application runs successfully and the main dashboard is responsive and visually consistent.

## Milestone 2: Circuit Workspace

- Create the grid canvas.
- Implement component placement.
- Implement selection and movement.
- Implement rotation and deletion.
- Add zoom and pan.
- Add wire drawing.
- Implement component property editing.

**Acceptance criteria:** Users can create and edit a circuit layout.

## Milestone 3: Combinational Simulation

- Implement four-state logic.
- Implement logic gates.
- Implement input switches.
- Implement LEDs.
- Implement wire connectivity.
- Implement simulation controls.
- Add truth-table tests.

**Acceptance criteria:** Users can build and simulate working basic logic circuits.

## Milestone 4: TTL IC Library

- Implement DIP package graphics.
- Add verified pin definitions.
- Implement internal gate mapping.
- Add power validation.
- Add 7400-series simulation.
- Add IC properties inspector.

**Acceptance criteria:** Users can build working circuits using actual TTL package pins.

## Milestone 5: Sequential Logic

- Clock generator.
- D flip-flop.
- JK flip-flop.
- SR and T flip-flops.
- Registers.
- Counters.
- Shift registers.

**Acceptance criteria:** Clock-driven sequential circuits behave correctly.

## Milestone 6: Dual Editing Environment

- Implement physical breadboard.
- Implement electrical breadboard rows.
- Implement DIP placement.
- Implement schematic editor.
- Add editor switching.
- Preserve shared circuit data.

**Acceptance criteria:** The same logical circuit can be viewed and edited in both modes without losing its connections or behavior.

## Milestone 7: Instruments and Advanced Simulation

- Waveform viewer.
- Logic analyzer.
- Oscilloscope interface.
- DC source configuration.
- AC waveform configuration.
- Propagation delay.
- Advanced circuit validation.

**Acceptance criteria:** Users can analyze simulation results and inspect signal transitions.

## Milestone 8: Persistence and Deployment

- IndexedDB storage.
- Autosave.
- Project manager.
- JSON import/export.
- Example circuits.
- Application documentation.
- Unit and integration tests.
- GitHub Actions deployment.

**Acceptance criteria:** Users can create, save, reopen, export and import projects on the deployed GitHub Pages website.

---

# 15. GitHub Pages Requirements

The application must be deployable as a static website.

Configure Vite with the repository base path.

Example:

```typescript
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/digital-electronics-lab/",
});
```

Use hash-based routing initially to avoid GitHub Pages refresh and route fallback problems.

Deployment must use GitHub Actions.

Do not introduce backend-dependent functionality into the initial release.

All application features should work on the client side.

---

# 16. Coding Standards and Development Rules

These requirements are mandatory.

1. Use TypeScript for all application logic.
2. Avoid `any` wherever possible.
3. Use reusable React components.
4. Keep simulation logic independent of UI.
5. Keep component definitions separate from component rendering.
6. Use unique IDs for circuit entities.
7. Avoid hardcoding component behavior inside the editor.
8. Use a registry-driven component architecture.
9. Validate imported circuit files.
10. Test simulation behavior independently.
11. Use proper error handling.
12. Maintain responsive layouts.
13. Do not create nonfunctional buttons.
14. Do not use mock data as a substitute for actual simulation.
15. Do not claim a feature is complete unless it works.
16. Keep dependencies reasonable.
17. Avoid unnecessary abstractions.
18. Document complex simulation behavior.
19. Verify TTL pin configurations against datasheets.
20. Preserve existing working functionality when adding features.

### Development workflow

Before implementing a major feature:

1. Inspect the existing project structure.
2. Identify relevant modules.
3. Understand existing interfaces and dependencies.
4. Plan the implementation.
5. Implement incrementally.
6. Run TypeScript checks.
7. Run tests.
8. Fix regressions.
9. Summarize changes and remaining limitations.

Do not unnecessarily rewrite working modules.

---

# 17. Initial Release Scope

The first public release should prioritize a smaller set of fully working features.

### Must have

- Dark engineering dashboard.
- Interactive circuit workspace.
- Component library.
- AND, OR, NOT, NAND, NOR, XOR, XNOR.
- Switches.
- LEDs.
- Basic wires and connectivity.
- Working simulation engine.
- Basic TTL IC support.
- Project saving.
- JSON import/export.
- GitHub Pages deployment.

### Later additions

- Full breadboard mode.
- Complete TTL library.
- Flip-flops and counters.
- Oscilloscope.
- Logic analyzer.
- AC/DC source configuration.
- Advanced electrical modeling.
- Example experiment library.

Do not delay a functional first release in pursuit of complete simulation coverage.

---

# 18. Instructions for Antigravity

You are acting as the lead frontend engineer and software architect for this project.

Your responsibility is to develop a maintainable, functional and professional Digital Electronics Virtual Lab according to this specification.

Follow these instructions:

### First: Analyze

- Inspect the repository.
- Check the existing files and dependencies.
- Identify missing configurations.
- Understand the project architecture.

### Second: Plan

- Establish the design system.
- Define reusable UI components.
- Define TypeScript data models.
- Establish the simulation architecture.
- Prepare an implementation plan.

### Third: Build

Start with Milestone 1.

Build the complete application shell and dark engineering dashboard before attempting advanced circuit simulation.

The initial interface must be polished, consistent and functional.

### Fourth: Verify

- Run the development server.
- Check for TypeScript errors.
- Test responsiveness.
- Check navigation and interactions.
- Verify that no buttons are merely decorative.

### Fifth: Report

After each development milestone, provide:

- Files created.
- Files modified.
- Features implemented.
- Dependencies installed.
- Tests performed.
- Known limitations.
- Recommended next step.

### Final instruction

Do not attempt to build the entire project in one step.

Work milestone by milestone.

Prioritize architecture, simulation correctness, maintainability and usability.

The goal is to build a real digital electronics laboratory in the browser, not merely a dashboard that looks like one.

---

# Project Success Criteria

The project will be considered successful when a user can open the GitHub Pages website, create a digital circuit, place real-style TTL ICs, connect their pins, apply inputs, run a simulation, observe the outputs and save the completed experiment.

**Digital Electronics Virtual Lab — Learn. Build. Simulate.**