// Master registry of all 16 BEE Practicals (aligned with exam syllabus list)
// Modes marked `core: true` run automatically when "Run ALL Simulations" is selected.
window.BEE_PRACTICALS = [
  {
    num: 1,
    title: "Familiarisation with Resistor",
    source: "VLab (Exp-1) + Falstad",
    defaultUrl: "/exp-1-resistor/simulation/index.html?autorun=1&exp=1",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=resistors.txt&autorun=1&exp=1",
    modes: [
      { id: "vlab", shortLabel: "6 Resistors", core: true, label: "VLab 6 Resistor Color Code Quiz (Auto-Solve All 6)", url: "/exp-1-resistor/simulation/index.html?autorun=1&exp=1" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Resistors Circuit", url: "/falstad/circuitjs.html?startCircuit=resistors.txt&autorun=1&exp=1" }
    ],
    summary: "Solves all 6 color-band resistors (47 kΩ ±5%, 5.2 Ω ±10%, 97 Ω ±20%, 3.3 kΩ ±0.1%, 158 GΩ ±2%, 615 GΩ ±0.25%) & verifies."
  },
  {
    num: 2,
    title: "Familiarisation with Capacitor",
    source: "Falstad + Interactive Studio",
    defaultUrl: "/falstad/circuitjs.html?startCircuit=bee_02_capacitor.txt&autorun=1&exp=2",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=bee_02_capacitor.txt&autorun=1&exp=2",
    modes: [
      { id: "falstad", shortLabel: "Falstad RC", core: true, label: "Falstad: RC Charging & Discharging (Auto-Stop + Table)", url: "/falstad/circuitjs.html?startCircuit=bee_02_capacitor.txt&autorun=1&exp=2" },
      { id: "studio", shortLabel: "Cap Studio", core: false, label: "Capacitor Dielectric & RC Charge/Discharge Studio", url: "/exp-2-capacitor/simulation/interactive.html?autorun=1&exp=2" }
    ],
    summary: "Runs RC charging then toggles SPDT switch to discharging, stops automatically, and logs 5–6 random readings from the graph."
  },
  {
    num: 3,
    title: "Familiarisation with Inductor",
    source: "Falstad + Interactive Studio",
    defaultUrl: "/falstad/circuitjs.html?startCircuit=bee_03_inductor.txt&autorun=1&exp=3",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=bee_03_inductor.txt&autorun=1&exp=3",
    modes: [
      { id: "falstad", shortLabel: "Falstad RL", core: true, label: "Falstad: RL Charging & Discharging (Auto-Stop + Table)", url: "/falstad/circuitjs.html?startCircuit=bee_03_inductor.txt&autorun=1&exp=3" },
      { id: "studio", shortLabel: "Inductor Studio", core: false, label: "Solenoid Inductance & RL Charge/Discharge Studio", url: "/exp-3-inductor/simulation/interactive.html?autorun=1&exp=3" }
    ],
    summary: "Runs RL charging then toggles SPDT switch to discharging, stops automatically, and logs 5–6 random readings from the graph."
  },
  {
    num: 4,
    title: "Ohm's Law",
    source: "VLab (Exp-4) + Falstad",
    defaultUrl: "/exp-4-ohm-law/simulation/ohmslaw_ver1.html?autorun=1&exp=4",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=ohms.txt&autorun=1&exp=4",
    modes: [
      { id: "single", shortLabel: "Single R", core: true, label: "Single Resistor (Draw Circuit + V-I Plot)", url: "/exp-4-ohm-law/simulation/ohmslaw_ver1.html?autorun=1&exp=4" },
      { id: "series", shortLabel: "Series R", core: true, label: "Series Resistors (Draw Circuit + V-I Plot)", url: "/exp-4-ohm-law/simulation/ohmssries_ver1.html?autorun=1&exp=4" },
      { id: "parallel", shortLabel: "Parallel R", core: true, label: "Parallel Resistors (Draw Circuit + V-I Plot)", url: "/exp-4-ohm-law/simulation/ohmsparalel_ver1.html?autorun=1&exp=4" },
      { id: "nonohmic", shortLabel: "Non-Ohmic", core: true, label: "Non-Ohmic Device (Si Diode)", url: "/exp-4-ohm-law/simulation/nonohmc.html?autorun=1&exp=4" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Ohm's Law", url: "/falstad/circuitjs.html?startCircuit=ohms.txt&autorun=1&exp=4" }
    ],
    summary: "Runs all 4 sub-simulations: Single Resistor, Series Resistors, Parallel Resistors, and Non-Ohmic Diode (varied R & V)."
  },
  {
    num: 5,
    title: "VI Characteristics of a Diode",
    source: "VLab (Exp-5) + Falstad",
    defaultUrl: "/exp-5-diode-characteristics/simulation/forwardbiaseddiode_si_ver1.html?autorun=1&exp=5",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=diodecurve.txt&autorun=1&exp=5",
    modes: [
      { id: "si_fb", shortLabel: "Si Fwd", core: true, label: "Si Diode Forward Bias (Draw Circuit + Plot)", url: "/exp-5-diode-characteristics/simulation/forwardbiaseddiode_si_ver1.html?autorun=1&exp=5" },
      { id: "si_rb", shortLabel: "Si Rev", core: true, label: "Si Diode Reverse Bias (Draw Circuit + Plot)", url: "/exp-5-diode-characteristics/simulation/reversebiaseddiode_si_ver1.html?autorun=1&exp=5" },
      { id: "ge_fb", shortLabel: "Ge Fwd", core: true, label: "Ge Diode Forward Bias", url: "/exp-5-diode-characteristics/simulation/diodefrwge.html?autorun=1&exp=5" },
      { id: "ge_rb", shortLabel: "Ge Rev", core: true, label: "Ge Diode Reverse Bias", url: "/exp-5-diode-characteristics/simulation/dioderevrge.html?autorun=1&exp=5" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Diode I/V Curve", url: "/falstad/circuitjs.html?startCircuit=diodecurve.txt&autorun=1&exp=5" }
    ],
    summary: "Runs all 4 Diode simulations: Si Forward Bias, Si Reverse Bias, Ge Forward Bias (fixed R=1kΩ), and Ge Reverse Bias."
  },
  {
    num: 6,
    title: "Half Wave Rectification",
    source: "VLab (Exp-6) + Falstad",
    defaultUrl: "/exp-6-half-wave-rectification/simulation/halfwaverectifier_ver3.html?autorun=1&exp=6",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=rectify.txt&autorun=1&exp=6",
    modes: [
      { id: "draw", shortLabel: "HWR Draw+CRO", core: true, label: "Half Wave Rectifier (Draw Circuit + CRO Dual)", url: "/exp-6-half-wave-rectification/simulation/halfwaverectifier_ver3.html?autorun=1&exp=6" },
      { id: "direct", shortLabel: "HWR Direct", core: false, label: "Half Wave Rectifier (Direct CRO)", url: "/exp-6-half-wave-rectification/simulation/halfwaverectifier_ver2.html?autorun=1&exp=6" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Half-Wave Rectifier", url: "/falstad/circuitjs.html?startCircuit=rectify.txt&autorun=1&exp=6" }
    ],
    summary: "Wires HWR circuit, sets varied RL, powers ON, generates Sine Wave, runs CRO & switches to Dual mode (γ = 1.21)."
  },
  {
    num: 7,
    title: "Full Wave Rectification",
    source: "VLab (Exp-7) + Falstad",
    defaultUrl: "/exp-7-full-wave-rectification/simulation/fullwaverectifier_ver3.html?autorun=1&exp=7",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=fullrect.txt&autorun=1&exp=7",
    modes: [
      { id: "draw", shortLabel: "FWR Draw+CRO", core: true, label: "Full Wave Rectifier (Draw Circuit + CRO Dual)", url: "/exp-7-full-wave-rectification/simulation/fullwaverectifier_ver3.html?autorun=1&exp=7" },
      { id: "direct", shortLabel: "FWR Direct", core: false, label: "Full Wave Rectifier (Direct CRO)", url: "/exp-7-full-wave-rectification/simulation/fullwaverectifier_ver2.html?autorun=1&exp=7" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Full-Wave Bridge Rectifier", url: "/falstad/circuitjs.html?startCircuit=fullrect.txt&autorun=1&exp=7" }
    ],
    summary: "Wires Full-Wave Rectifier, sets varied RL, powers ON, enables Sine Wave & Oscilloscope in Dual trace (γ = 0.483)."
  },
  {
    num: 8,
    title: "Capacitative Rectification",
    source: "VLab (Exp-8) + Falstad",
    defaultUrl: "/exp-8-capacitative-rectification/simulation/caparecfl.html?autorun=1&exp=8",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=fullrectf.txt&autorun=1&exp=8",
    modes: [
      { id: "full", shortLabel: "Full-Wave Filter", core: true, label: "Full-Wave Capacitative Rectifier (CRO Dual)", url: "/exp-8-capacitative-rectification/simulation/caparecfl.html?autorun=1&exp=8" },
      { id: "half", shortLabel: "Half-Wave Filter", core: true, label: "Half-Wave Capacitative Rectifier (CRO Dual)", url: "/exp-8-capacitative-rectification/simulation/caparechlf.html?autorun=1&exp=8" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Full-Wave Rectifier w/ Filter", url: "/falstad/circuitjs.html?startCircuit=fullrectf.txt&autorun=1&exp=8" }
    ],
    summary: "Runs both Capacitative Filter simulations (Full-Wave & Half-Wave), varies Vp & frequency, and shows Dual CRO traces."
  },
  {
    num: 9,
    title: "Zener Diode-Voltage Regulator",
    source: "VLab (Exp-9) + Falstad",
    defaultUrl: "/exp-9-zener-voltage-regulator/simulation/znrli_ver1.html?autorun=1&exp=9",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=zenerref.txt&autorun=1&exp=9",
    modes: [
      { id: "line", shortLabel: "Line Reg", core: true, label: "Line Regulation (Draw Circuit + Plot)", url: "/exp-9-zener-voltage-regulator/simulation/znrli_ver1.html?autorun=1&exp=9" },
      { id: "load", shortLabel: "Load Reg", core: true, label: "Load Regulation (Draw Circuit + Plot)", url: "/exp-9-zener-voltage-regulator/simulation/znrlo_ver1.html?autorun=1&exp=9" },
      { id: "char", shortLabel: "Zener V-I", core: true, label: "Zener V-I Characteristics", url: "/exp-9-zener-voltage-regulator/simulation/zenercharac.html?autorun=1&exp=9" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Zener Regulator", url: "/falstad/circuitjs.html?startCircuit=zenerref.txt&autorun=1&exp=9" }
    ],
    summary: "Runs all 3 Zener simulations: Line Regulation, Load Regulation, and Zener V-I Characteristics with randomized Vz/Rs/RL."
  },
  {
    num: 10,
    title: "RC Frequency Response",
    source: "VLab (Exp-13) + Falstad",
    defaultUrl: "/exp-13-rc-frequency-response/simulation/rc_lpf_ver1.html?autorun=1&exp=10",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=filt-lopass.txt&autorun=1&exp=10",
    modes: [
      { id: "lpf", shortLabel: "RC LPF", core: true, label: "RC Low-Pass Filter (Draw Circuit + Bode Plot)", url: "/exp-13-rc-frequency-response/simulation/rc_lpf_ver1.html?autorun=1&exp=10" },
      { id: "hpf", shortLabel: "RC HPF", core: true, label: "RC High-Pass Filter (Draw Circuit + Bode Plot)", url: "/exp-13-rc-frequency-response/simulation/rc_hpf_ver1.html?autorun=1&exp=10" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: RC Low-Pass Filter", url: "/falstad/circuitjs.html?startCircuit=filt-lopass.txt&autorun=1&exp=10" }
    ],
    summary: "Runs both RC Low-Pass Filter and RC High-Pass Filter (wiring + varied RL/CL/Vin/log-freq sweep + Bode magnitude plots)."
  },
  {
    num: 11,
    title: "Black Box",
    source: "VLab (Exp-15)",
    defaultUrl: "/exp-15-black-box/simulation/unkwn.html?autorun=1&exp=11",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=diodecurve.txt&autorun=1&exp=11",
    modes: [
      { id: "diode", shortLabel: "Diode Fwd", core: true, label: "Unknown Device 1 (Diode Forward Identification)", url: "/exp-15-black-box/simulation/unkwn.html?autorun=1&exp=11" },
      { id: "rev_diode", shortLabel: "Rev PN Diode", core: true, label: "Unknown Reverse Device (PN Diode Identification)", url: "/exp-15-black-box/simulation/unkrevrse.html?autorun=1&exp=11" },
      { id: "resistor", shortLabel: "Resistor", core: true, label: "Unknown Device 2 (Resistor Identification)", url: "/exp-15-black-box/simulation/unkwn2.html?autorun=1&exp=11" },
      { id: "capacitor", shortLabel: "Capacitor", core: true, label: "Unknown Device 3 (Capacitor Identification)", url: "/exp-15-black-box/simulation/unkwn3.html?autorun=1&exp=11" }
    ],
    summary: "Runs all 4 Unknown Black Box simulations (Forward Diode, Reverse PN Diode, Resistor, Capacitor) & verifies each identity."
  },
  {
    num: 12,
    title: "Operational Amplifier: Inverting and Non-Inverting Amplifiers",
    source: "VLab (Exp-16) + Falstad",
    defaultUrl: "/exp-16-opamp-inverting-non-inverting/simulation/inverting_opamp.html?autorun=1&exp=12",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=amp-invert.txt&autorun=1&exp=12",
    modes: [
      { id: "inv", shortLabel: "Inverting", core: true, label: "Inverting Op-Amp (Draw + Varied Gain Plot)", url: "/exp-16-opamp-inverting-non-inverting/simulation/inverting_opamp.html?autorun=1&exp=12" },
      { id: "noninv", shortLabel: "Non-Inverting", core: true, label: "Non-Inverting Op-Amp (Draw + Varied Gain Plot)", url: "/exp-16-opamp-inverting-non-inverting/simulation/noninverting_opamp.html?autorun=1&exp=12" },
      { id: "falstad_inv", shortLabel: "Falstad Inv", core: false, label: "Falstad: Inverting Op-Amp", url: "/falstad/circuitjs.html?startCircuit=amp-invert.txt&autorun=1&exp=12" },
      { id: "falstad_noninv", shortLabel: "Falstad NonInv", core: false, label: "Falstad: Non-Inverting Op-Amp", url: "/falstad/circuitjs.html?startCircuit=amp-noninvert.txt&autorun=1&exp=12" }
    ],
    summary: "Runs both Inverting and Non-Inverting Op-Amp simulations (wires circuit, varies R1, Rf, Vin sweep, logs & plots Vout vs Vin)."
  },
  {
    num: 13,
    title: "To Design a regulated power supply",
    source: "IITR VLab + Falstad (Offline)",
    defaultUrl: "/exp-19-regulated-power-supply/simulation/index.html?autorun=1&exp=13",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=bee_13_regulated_psu.txt&autorun=1&exp=13",
    modes: [
      { id: "vlab", shortLabel: "IITR PSU", core: true, label: "IITR VLab: Regulated DC Power Supply (Auto-Wire + CRO)", url: "/exp-19-regulated-power-supply/simulation/index.html?autorun=1&exp=13" },
      { id: "proc", shortLabel: "Procedure", core: false, label: "IITR VLab: Procedure & Connection Table", url: "/exp-19-regulated-power-supply/procedure.html" },
      { id: "wrap", shortLabel: "Wrapper", core: false, label: "IITR VLab: Full Nav + Simulation Wrapper", url: "/exp-19-regulated-power-supply/simulation.html?autorun=1&exp=13" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: 24V AC -> Bridge -> 1000µF -> 12V Regulator", url: "/falstad/circuitjs.html?startCircuit=bee_13_regulated_psu.txt&autorun=1&exp=13" },
      { id: "studio", shortLabel: "Studio", core: false, label: "Custom 12V PSU Studio (Backup)", url: "/exp-19-regulated-power-supply/studio.html?autorun=1&exp=13" }
    ],
    summary: "Places breadboard/supply/transformer/bridge/1000µF/IC7812/resistor/LED/CRO, wires circuit, verifies & adjusts CRO knobs."
  },
  {
    num: 14,
    title: "Single phase IGBT inverter under sinusoidal PWM control",
    source: "IITD VLab (PE1) + Falstad",
    defaultUrl: "/exp-20-spwm-inverter/simulation/index.html?autorun=1&exp=14&mode=spwm",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=bee_14_spwm_inverter.txt&autorun=1&exp=14",
    modes: [
      { id: "spwm", shortLabel: "IITD SPWM", core: true, label: "IITD VLab: Circuit Wiring + Sinusoidal PWM Analysis", url: "/exp-20-spwm-inverter/simulation/index.html?autorun=1&exp=14&mode=spwm" },
      { id: "mpwm", shortLabel: "IITD MPWM", core: true, label: "IITD VLab: Circuit Wiring + Multiple-Pulse PWM Analysis", url: "/exp-20-spwm-inverter/simulation/index.html?autorun=1&exp=14&mode=mpwm" },
      { id: "compare", shortLabel: "IITD Compare", core: false, label: "IITD VLab: Multi-Pulse vs Sinusoidal PWM Comparison", url: "/exp-20-spwm-inverter/simulation/index.html?autorun=1&exp=14&mode=compare" },
      { id: "proc", shortLabel: "Procedure", core: false, label: "IITD VLab: Procedure & Theory", url: "/exp-20-spwm-inverter/procedure.html" },
      { id: "wrap", shortLabel: "Wrapper", core: false, label: "IITD VLab: Full Nav + Simulation Wrapper", url: "/exp-20-spwm-inverter/simulation.html?autorun=1&exp=14" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Full-Bridge SPWM Inverter", url: "/falstad/circuitjs.html?startCircuit=bee_14_spwm_inverter.txt&autorun=1&exp=14" },
      { id: "studio", shortLabel: "Studio", core: false, label: "Custom SPWM Inverter Studio (Backup)", url: "/exp-20-spwm-inverter/studio.html?autorun=1&exp=14&mode=spwm" }
    ],
    summary: "IITD VLab 1-phase IGBT bridge wiring (12 terminals), randomized Vin & 6 M sweeps for SPWM & Multi-Pulse PWM with plots."
  },
  {
    num: 15,
    title: "Three Phase VSI with 120° and 180° Conduction Mode",
    source: "IITR VLab (PE) + Falstad",
    defaultUrl: "/exp-18-three-phase-conduction/simulation/index.html?autorun=1&exp=15&mode=120",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=bee_15_three_phase_vsi.txt&autorun=1&exp=15",
    modes: [
      { id: "vsi_120", shortLabel: "3-Phase 120°", core: true, label: "IITR VLab: 3-Phase VSI 120° Conduction Mode", url: "/exp-18-three-phase-conduction/simulation/index.html?autorun=1&exp=15&mode=120" },
      { id: "vsi_180", shortLabel: "3-Phase 180°", core: true, label: "IITR VLab: 3-Phase VSI 180° Conduction Mode", url: "/exp-18-three-phase-conduction/simulation/index.html?autorun=1&exp=15&mode=180" },
      { id: "proc", shortLabel: "Procedure", core: false, label: "IITR VLab: Procedure & Wiring Guide", url: "/exp-18-three-phase-conduction/procedure.html" },
      { id: "wrap", shortLabel: "Wrapper", core: false, label: "IITR VLab: Full Nav + Simulation Wrapper", url: "/exp-18-three-phase-conduction/simulation.html?autorun=1&exp=15" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: 3-Phase VSI (180° Mode)", url: "/falstad/circuitjs.html?startCircuit=bee_15_three_phase_vsi.txt&autorun=1&exp=15" },
      { id: "studio", shortLabel: "Studio", core: false, label: "Custom 3-Phase VSI Studio (Backup)", url: "/exp-18-three-phase-conduction/studio/index.html?autorun=1&exp=15" }
    ],
    summary: "Runs 120° Conduction and 180° Conduction modes in separate tabs (23 components, 33 wires, varied Vs/f & waveforms)."
  },
  {
    num: 16,
    title: "Basics of breadboard",
    source: "IITR VLab (ADE) + Falstad",
    defaultUrl: "/exp-21-breadboard-basics/simulation/index.html?autorun=1&exp=16&stage=series",
    falstadUrl: "/falstad/circuitjs.html?startCircuit=bee_16_breadboard_led.txt&autorun=1&exp=16",
    modes: [
      { id: "series", shortLabel: "BB Series", core: true, label: "IITR VLab: Breadboard Series LED Circuit", url: "/exp-21-breadboard-basics/simulation/index.html?autorun=1&exp=16&stage=series" },
      { id: "parallel", shortLabel: "BB Parallel", core: true, label: "IITR VLab: Breadboard Parallel LED Circuit", url: "/exp-21-breadboard-basics/simulation/index.html?autorun=1&exp=16&stage=parallel" },
      { id: "ic7432", shortLabel: "IC 7432 OR", core: true, label: "IITR VLab: Breadboard IC 7432 OR Gate + Truth Table", url: "/exp-21-breadboard-basics/simulation/index.html?autorun=1&exp=16&stage=ic7432" },
      { id: "proc", shortLabel: "Procedure", core: false, label: "IITR VLab: Procedure & Diagrams", url: "/exp-21-breadboard-basics/procedure.html" },
      { id: "wrap", shortLabel: "Wrapper", core: false, label: "IITR VLab: Full Nav + Simulation Wrapper", url: "/exp-21-breadboard-basics/simulation.html?autorun=1&exp=16" },
      { id: "falstad", shortLabel: "Falstad", core: false, label: "Falstad: Breadboard 5V + 330Ω + LED Circuit", url: "/falstad/circuitjs.html?startCircuit=bee_16_breadboard_led.txt&autorun=1&exp=16" },
      { id: "studio", shortLabel: "Studio", core: false, label: "Custom Breadboard Continuity Studio (Backup)", url: "/exp-21-breadboard-basics/studio.html?autorun=1&exp=16" }
    ],
    summary: "Runs Series LEDs, Parallel LEDs, and IC 7432 OR Gate in 3 separate tabs so each breadboard circuit stays live."
  }
];
