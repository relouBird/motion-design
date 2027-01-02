import React, { useLayoutEffect, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { Personnage, COULEURS_BASE, VITESSE, CYCLE } from "./Personnage";
import type { Couleurs } from "./Personnage";

const DUREE = 240; // 8 s à 30 fps
const APPROCHE = 60; // images de marche avant la rencontre

const lisse = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

// Deux tenues distinctes pour que le duo soit lisible
const GAUCHE: Couleurs = { ...COULEURS_BASE };
const DROITE: Couleurs = {
  ...COULEURS_BASE,
  pull: "#3d7a63",
  pantalon: "#3a2f52",
  cheveux: "#36221a",
  chaussure: "#e6dfd2",
  semelle: "#2f261f",
};

// ---------------- Soleil : une ombre nette pour les deux personnages ----------------
const Soleil = () => {
  const soleil = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = soleil.current;
    if (l) {
      l.shadow.camera.updateProjectionMatrix();
      l.target.updateMatrixWorld();
    }
  }, []);
  return (
    <directionalLight
      ref={soleil}
      position={[3, 6.5, 4]}
      color="#ffe6c4"
      intensity={2.4}
      castShadow
      shadow-mapSize={[4096, 4096]}
      shadow-radius={2}
      shadow-camera-left={-2.6}
      shadow-camera-right={2.6}
      shadow-camera-top={2.6}
      shadow-camera-bottom={-2.6}
      shadow-camera-near={1}
      shadow-camera-far={16}
      shadow-bias={-0.0001}
      shadow-normalBias={0.005}
    />
  );
};

// ---------------- Caméra : glissement lent + léger travelling avant ----------------
const Camera = ({ frame, fps }: { frame: number; fps: number }) => {
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    const t = 1.05 - (frame / fps) * 0.14; // de 3/4 face vers le profil
    const r = 4.8 - 0.9 * clamp01((frame - 45) / 70); // rapprochement pendant l'étreinte
    camera.position.set(Math.sin(t) * r, 1.5, Math.cos(t) * r);
    camera.lookAt(0, 1.0, 0);
  }, [camera, frame, fps]);
  return null;
};

// ---------------- Décor : sol, trottoir et arbres en arrière-plan ----------------
const Sol = () => (
  <>
    <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, -0.02, 0]}>
      <planeGeometry args={[240, 120]} />
      <meshStandardMaterial color="#8fa878" roughness={1} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[240, 3]} />
      <meshStandardMaterial color="#cfc6b8" roughness={0.95} />
    </mesh>
    {Array.from({ length: 120 }, (_, i) => (
      <mesh
        key={i}
        rotation-x={-Math.PI / 2}
        position={[i * 0.9 - 54, 0.003, 0]}
        receiveShadow
      >
        <planeGeometry args={[0.02, 3]} />
        <meshStandardMaterial color="#a89f92" roughness={1} />
      </mesh>
    ))}
  </>
);

const Arbre = ({ x, z, s }: { x: number; z: number; s: number }) => (
  <group position={[x, 0, z]} scale={s}>
    <mesh position={[0, 0.6, 0]}>
      <cylinderGeometry args={[0.07, 0.11, 1.2, 10]} />
      <meshStandardMaterial color="#6d5039" roughness={0.9} />
    </mesh>
    <mesh position={[0, 1.55, 0]}>
      <sphereGeometry args={[0.7, 24, 18]} />
      <meshStandardMaterial color="#4f7d4a" roughness={0.9} />
    </mesh>
  </group>
);

const Scene = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const d = Math.min(frame, APPROCHE) * VITESSE;
  const gain =
    frame <= APPROCHE ? 1 : 1 - lisse(clamp01((frame - APPROCHE) / 16));
  const etreinte = lisse(clamp01((frame - 50) / 34));
  const p = (frame % CYCLE) / CYCLE;

  // Ils partent des deux côtés et se rejoignent au centre (x ≈ 0)
  const xA = -2.15 + d; // vient de la gauche, s'arrête à 15 cm du centre
  const xB = 2.15 - d; // vient de la droite, s'arrête à 15 cm du centre

  return (
    <>
      <color attach="background" args={["#dce8ee"]} />
      <fog attach="fog" args={["#dce8ee", 9, 34]} />
      <hemisphereLight args={["#dbeaff", "#8b7762", 1.1]} />
      <directionalLight position={[-5, 3, -6]} color="#a9c6ff" intensity={1.1} />
      <Soleil />
      <Camera frame={frame} fps={fps} />

      <Sol />
      <Arbre x={-3.4} z={-5.2} s={1.15} />
      <Arbre x={-1.2} z={-6.0} s={0.9} />
      <Arbre x={1.3} z={-5.4} s={1.05} />
      <Arbre x={3.6} z={-6.2} s={0.95} />

      <Personnage
        p={p}
        gain={gain}
        etreinte={etreinte}
        x={xA}
        z={0.04}
        cap={0}
        penche={[0.14 * etreinte, 0, -0.08 * etreinte]}
        couleurs={GAUCHE}
      />
      <Personnage
        p={p}
        gain={gain}
        etreinte={etreinte}
        x={xB}
        z={-0.04}
        cap={Math.PI}
        penche={[0.14 * etreinte, 0, -0.08 * etreinte]}
        couleurs={DROITE}
      />
    </>
  );
};

export const Rencontre = () => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={1}
      shadows="percentage"
      camera={{ fov: 34, near: 0.1, far: 200 }}
    >
      <Scene />
    </ThreeCanvas>
  );
};