import React from "react";
import {AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig} from "remotion";

const CYCLE = 30;          // images par cycle de marche (2 pas)
const APPUI = 0.6;         // part du cycle où le pied touche le sol
const FOULEE = 120;        // recul du pied par rapport à la hanche pendant l'appui
const VITESSE = FOULEE / (APPUI * CYCLE); // px par image : pas de glissement
const SOL = 600;
const CUISSE = 110;
const TIBIA = 105;

type P = {x: number; y: number};
const polaire = (o: P, angle: number, l: number): P => ({
  x: o.x + Math.sin(angle) * l,
  y: o.y + Math.cos(angle) * l, // 0 rad = vers le bas
});

// Position de la cheville, relative à la hanche
const pied = (phase: number) => {
  if (phase < APPUI) {
    return {x: interpolate(phase, [0, APPUI], [FOULEE / 2, -FOULEE / 2]), y: SOL};
  }
  const u = (phase - APPUI) / (1 - APPUI);
  return {
    x: interpolate(u, [0, 1], [-FOULEE / 2, FOULEE / 2], {easing: Easing.inOut(Easing.sin)}),
    y: SOL - 40 * Math.sin(Math.PI * u),
  };
};

// Cinématique inverse : où placer le genou pour atteindre le pied ?
const genou = (hanche: P, cible: P): P => {
  const dx = cible.x - hanche.x;
  const dy = cible.y - hanche.y;
  const d = Math.min(Math.hypot(dx, dy), CUISSE + TIBIA - 0.1);
  const cos = (CUISSE ** 2 + d ** 2 - TIBIA ** 2) / (2 * CUISSE * d);
  return polaire(hanche, Math.atan2(dx, dy) + Math.acos(cos), CUISSE);
};

const Membre = ({points, couleur, l}: {points: P[]; couleur: string; l: number}) => (
  <polyline
    points={points.map((p) => `${p.x},${p.y}`).join(" ")}
    fill="none" stroke={couleur} strokeWidth={l}
    strokeLinecap="round" strokeLinejoin="round"
  />
);

export const Marche = () => {
  const frame = useCurrentFrame();
  const {width, height} = useVideoConfig();
  const phase = (frame % CYCLE) / CYCLE;
  const x = 140 + frame * VITESSE;
  const hanche: P = {x, y: SOL - 203 + 4 * Math.cos(4 * Math.PI * phase)};
  const epaule: P = {x: x + 8, y: hanche.y - 125};
  const tete: P = {x: x + 14, y: epaule.y - 55};

  const jambe = (decalage: number, pantalon: string, chaussure: string) => {
    const f = pied((phase + decalage) % 1);
    const cheville = {x: x + f.x, y: f.y};
    return (
      <>
        <Membre points={[hanche, genou(hanche, cheville), cheville]} couleur={pantalon} l={30} />
        <Membre points={[cheville, {x: cheville.x + 30, y: cheville.y + 4}]} couleur={chaussure} l={18} />
      </>
    );
  };

  // Le bras est en opposition avec la jambe du même côté
  const bras = (decalage: number, manche: string) => {
    const a = -0.45 * Math.cos(2 * Math.PI * (phase + decalage));
    const coude = polaire(epaule, a, 70);
    const main = polaire(coude, a + 0.35 + 0.15 * Math.max(a, 0), 65);
    return (
      <>
        <Membre points={[epaule, coude]} couleur={manche} l={24} />
        <Membre points={[coude, main]} couleur="#e8b08a" l={17} />
      </>
    );
  };

  return (
    <AbsoluteFill style={{backgroundColor: "#dcefff"}}>
      <svg width={width} height={height} viewBox="0 0 1280 720">
        <rect y={SOL + 13} width={1280} height={720 - SOL} fill="#7a8b6f" />
        {bras(0.5, "#a83f32")}
        {jambe(0.5, "#22304d", "#222222")}
        <Membre points={[hanche, epaule]} couleur="#d9534f" l={52} />
        <circle cx={tete.x} cy={tete.y} r={36} fill="#e8b08a" />
        <path d={`M ${tete.x - 36} ${tete.y} a 36 36 0 0 1 70 -12 q -40 -4 -44 32 z`} fill="#3b2a20" />
        <circle cx={tete.x + 18} cy={tete.y - 2} r={4} fill="#222" />
        {jambe(0, "#334a75", "#333333")}
        {bras(0, "#d9534f")}
      </svg>
    </AbsoluteFill>
  );
};
