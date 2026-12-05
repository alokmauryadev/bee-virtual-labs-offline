# Three-Phase VSI Conduction Studio (120° & 180° Modes)

An interactive Power Electronics virtual laboratory for learning and verifying **Three-Phase Voltage Source Inverter (VSI)** operation in **120°** and **180° Conduction Modes** with a balanced star-connected resistive load.

## Features
- **Live Animated 6-Switch Bridge Schematic:** Highlights conducting IGBTs (`S1`–`S6`), directional load currents, node potentials, and the real-time equivalent star resistor network for every 60° switching step.
- **Multi-Channel Digital Storage Oscilloscope:** Stacked view, Phase Voltages ($V_R, V_Y, V_B$), Line Voltages ($V_{RY}, V_{YB}, V_{RB}$), Gate Firing Pulses ($GP1$–$GP6$ with 60° dead-time highlighting), and FFT Harmonic Spectrum showing zero triplen harmonics.
- **Mode Comparison Overlay:** Overlay 120° and 180° waveforms directly on the scope to inspect the 15.5% RMS voltage boost vs. 60° commutation safety.
- **Interactive 33-Node Circuit Rigging Lab:** Node-by-node bench wiring (`01`–`45`, groups `(a)`–`(e)`) with live progress checklist, next-wire hints, auto-wire, and explicit diagnostics.
- **Observation Tables & Lab Export:** Separate 120° and 180° tables with explicit duplicate/limit validation, sample presets, CSV export, and print-ready report styling.
