'use strict';
// Spieldaten – alle Werte eigene Erfindung.
const TILE = 24;
const TEAM_COLORS = ['#3d8bff', '#e8423a', '#3fbf4a', '#f2c230'];
const TEAM_NAMES = ['Du', 'Bot Rot', 'Bot Grün', 'Bot Gelb'];

// Schaden je Panzerungsklasse: [keine, leicht, schwer, Gebäude]
const WARHEADS = {
  bullet: [1.0, 0.45, 0.2, 0.25],
  rocket: [0.35, 1.0, 1.0, 0.6],
  cannon: [0.45, 0.9, 1.0, 0.8],
  shell:  [1.0, 0.8, 0.6, 1.0],
  flame:  [1.3, 0.6, 0.3, 0.7],
};
const ARMOR = { none: 0, light: 1, heavy: 2, building: 3 };

const WEAPONS = {
  rifle:   { dmg: 9,  range: 4.2, rof: 22,  wh: 'bullet', proj: 'tracer', snd: 'mg', ra: 'gun11' },
  mg:      { dmg: 10, range: 5,   rof: 14,  wh: 'bullet', proj: 'tracer', snd: 'mg', ra: 'pillbox1' },
  rocket:  { dmg: 42, range: 5.5, rof: 70,  wh: 'rocket', proj: 'rocket', speed: 6, snd: 'rocket', ra: 'missile6' },
  cannon:  { dmg: 30, range: 4.8, rof: 50,  wh: 'cannon', proj: 'shell',  speed: 9, snd: 'cannon' },
  hcannon: { dmg: 44, range: 5.2, rof: 58,  wh: 'cannon', proj: 'shell',  speed: 9, snd: 'cannon', twin: true, ra: 'cannon2' },
  arty:    { dmg: 90, range: 9,   rof: 120, wh: 'shell',  proj: 'arc',    speed: 4.5, snd: 'arty', splash: 1.2, minRange: 2.5, ra: 'tank5' },
  turret:  { dmg: 34, range: 6,   rof: 45,  wh: 'cannon', proj: 'shell',  speed: 10, snd: 'cannon', ra: 'turret1' },
  pillbox: { dmg: 12, range: 5.5, rof: 12,  wh: 'bullet', proj: 'tracer', snd: 'mg', ra: 'gun13' },
};

// Gebäude: w/h in Kacheln
const BUILDINGS = {
  hq:       { name: 'Hauptquartier', short: 'HQ',      w: 3, h: 3, hp: 1800, cost: 0,    time: 0,   power: 10,  sight: 6, req: [], buildable: false },
  power:    { name: 'Kraftwerk',     short: 'Strom',   w: 2, h: 2, hp: 500,  cost: 300,  time: 260, power: 100, sight: 4, req: [] },
  refinery: { name: 'Raffinerie',    short: 'Raffin.', w: 3, h: 3, hp: 900,  cost: 1400, time: 520, power: -30, sight: 4, req: ['power'], freeUnit: 'harvester' },
  barracks: { name: 'Kaserne',       short: 'Kaserne', w: 2, h: 2, hp: 600,  cost: 400,  time: 300, power: -20, sight: 4, req: ['power'] },
  factory:  { name: 'Fahrzeugwerk',  short: 'Werk',    w: 3, h: 2, hp: 1100, cost: 1600, time: 600, power: -30, sight: 4, req: ['refinery'] },
  radar:    { name: 'Radarzentrum',  short: 'Radar',   w: 2, h: 2, hp: 700,  cost: 1000, time: 450, power: -40, sight: 9, req: ['refinery'] },
  silo:     { name: 'Erzsilo',       short: 'Silo',    w: 1, h: 1, hp: 300,  cost: 150,  time: 120, power: -5,  sight: 2, req: ['refinery'], storage: 1500 },
  pillbox:  { name: 'Bunker',        short: 'Bunker',  w: 1, h: 1, hp: 500,  cost: 400,  time: 220, power: 0,   sight: 6, req: ['barracks'], weapon: 'pillbox', defense: true },
  turret:   { name: 'Geschützturm',  short: 'Turm',    w: 1, h: 1, hp: 700,  cost: 700,  time: 320, power: -40, sight: 7, req: ['factory'], weapon: 'turret', defense: true },
};

const UNITS = {
  rifle:     { name: 'Schütze',       short: 'Schütze', cost: 100,  time: 110, hp: 55,  speed: 0.55, armor: 'none',  weapon: 'rifle',  sight: 5, inf: true,  from: 'barracks', req: [] },
  rocketeer: { name: 'Raketenschütze', short: 'Rakete', cost: 300,  time: 170, hp: 50,  speed: 0.5,  armor: 'none',  weapon: 'rocket', sight: 6, inf: true,  from: 'barracks', req: [] },
  scout:     { name: 'Späher',        short: 'Späher',  cost: 500,  time: 200, hp: 160, speed: 1.6,  armor: 'light', weapon: 'mg',     sight: 8, from: 'factory', req: [] },
  tank:      { name: 'Kampfpanzer',   short: 'Panzer',  cost: 800,  time: 300, hp: 380, speed: 0.95, armor: 'heavy', weapon: 'cannon', sight: 5, from: 'factory', req: [], turret: true },
  heavy:     { name: 'Schwerer Panzer', short: 'Schwer', cost: 1400, time: 460, hp: 750, speed: 0.6,  armor: 'heavy', weapon: 'hcannon', sight: 5, from: 'factory', req: ['radar'], turret: true, big: true },
  artillery: { name: 'Artillerie',    short: 'Artill.', cost: 900,  time: 360, hp: 160, speed: 0.75, armor: 'light', weapon: 'arty',   sight: 5, from: 'factory', req: ['radar'] },
  harvester: { name: 'Sammler',       short: 'Sammler', cost: 1400, time: 420, hp: 650, speed: 0.7,  armor: 'heavy', weapon: null,     sight: 4, from: 'factory', req: ['refinery'], harvester: true, big: true },
};

const BUILD_TABS = [
  { id: 'base', label: 'Bau', items: ['power', 'refinery', 'barracks', 'factory', 'radar'], kind: 'building' },
  { id: 'def', label: 'Abwehr', items: ['pillbox', 'turret'], kind: 'building' },
  { id: 'inf', label: 'Infant.', items: ['rifle', 'rocketeer'], kind: 'unit' },
  { id: 'veh', label: 'Fahrz.', items: ['scout', 'tank', 'heavy', 'artillery', 'harvester'], kind: 'unit' },
];

const ORE_PER_LOAD = 25;      // Credits pro "Ballen"
const HARVEST_CAP = 20;       // Ballen pro Ladung
const BASE_STORAGE = 2000;    // Lager ohne Silos
const BUILD_RADIUS = 4;       // Bauabstand in Kacheln
