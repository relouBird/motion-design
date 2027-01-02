import React, {useMemo} from "react";
import {useCurrentFrame, useVideoConfig} from "remotion";
import {ThreeCanvas} from "@remotion/three";
import {useFrame, useThree} from "@react-three/fiber";
import * as THREE from "three";

// ---------------------------------------------------------------------------
// Constantes du cycle de marche (identiques à la version 2D, exprimées en mètres)
// ---------------------------------------------------------------------------
const CYCLE = 30; // images par cycle (2 pas)
const APPUI = 0.6; // part du cycle où le pied touche le sol
const FOULEE = 0.56; // recul du pied par rapport à la hanche (m)
const VITESSE = FOULEE / (APPUI * CYCLE); // avance du corps (m/image) => pas de glissement
const LIFT = 0.22; // hauteur de levée du pied pendant le balancé (m)

const HANCHE = 0.95; // hauteur de hanche (m)
const BOB = 0.03; // amplitude verticale de la hanche (m)
const CUISSE = 0.5; // longueur cuisse (m)
const TIBIA = 0.48; // longueur tibia (m)
const TORSE = 0.6; // épaule au-dessus de la hanche (m)
const COU = 0.06; // centre de tête au-dessus de l'épaule (m)
const LEAN = 0.05; // inclinaison avant du torse (m)
const TETE_R = 0.17; // rayon de tête (m)
const BRAS = 0.34; // longueur du bras (m)
const AVBRAS = 0.32; // longueur de l'avant-bras (m)
const HIP_W = 0.12; // demi-largeur de hanches (m)
const SHOULDER_W = 0.2; // demi-largeur d'épaules (m)

// Couleurs (reprises du personnage 2D)
const SHIRT = "#d9534f";
const SLEEVE_BACK = "#a83f32";
const PANTS_FRONT = "#334a75";
const PANTS_BACK = "#22304d";
const SHOE_FRONT = "#333333";
const SHOE_BACK = "#222222";
const SKIN = "#e8b08a";
const HAIR = "#3b2a20";

const BG = "#dbe7f1";
const GROUND = "#cfe0c0";
const GRID_A = "#9fb98d";
const GRID_B = "#8ea27f";

const UP = new THREE.Vector3(0, 1, 0);

type V3 = {x: number; y: number; z: number};

// Point situé à une distance l de l'origine o selon un angle a (0 = vers le bas)
const polaire = (o: V3, a: number, l: number): V3 => ({
  x: o.x + Math.sin(a) * l,
  y: o.y - Math.cos(a) * l,
  z: o.z,
});

// Position cible du pied (x relatif à la hanche, y en hauteur monde)
const ciblePied = (p: number): {x: number; y: number} => {
  const ph = ((p % 1) + 1) % 1;
  if (ph < APPUI) {
    const t = ph / APPUI; // appui : recul linéaire à vitesse constante
    return {x: FOULEE / 2 - t * FOULEE, y: 0};
  }
  const u = (ph - APPUI) / (1 - APPUI); // balancé : arc vers l'avant
  const e = u * u * (3 - 2 * u); // smoothstep (ease in/out)
  return {x: -FOULEE / 2 + FOULEE * e, y: LIFT * Math.sin(Math.PI * u)};
};

// Cinématique inverse : position du genou pour atteindre la cheville
const genou = (hanche: V3, cheville: V3): V3 => {
  const dx = cheville.x - hanche.x;
  const dy = cheville.y - hanche.y;
  const d = Math.min(Math.hypot(dx, dy), CUISSE + TIBIA - 0.001);
  const cos = (CUISSE ** 2 + d ** 2 - TIBIA ** 2) / (2 * CUISSE * d);
  const a = Math.atan2(dx, dy) + Math.acos(Math.max(-1, Math.min(1, cos)));
  return {
    x: hanche.x + Math.sin(a) * CUISSE,
    y: hanche.y + Math.cos(a) * CUISSE,
    z: hanche.z,
  };
};

// ---------------------------------------------------------------------------
// "Os" : capsule entre deux points de l'espace, orientée correctement
// ---------------------------------------------------------------------------
const Bone = ({a, b, r, color}: {a: V3; b: V3; r: number; color: string}) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
  const mid: [number, number, number] = [
    (a.x + b.x) / 2,
    (a.y + b.y) / 2,
    (a.z + b.z) / 2,
  ];
  const quat = useMemo(() => {
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    return new THREE.Quaternion().setFromUnitVectors(UP, dir);
  }, [dx, dy, dz]);
  const cyl = Math.max(len - 2 * r, 0.002);
  return (
    <mesh position={mid} quaternion={quat} castShadow receiveShadow>
      <capsuleGeometry args={[r, cyl, 4, 16]} />
      <meshStandardMaterial color={color} roughness={0.5} />
    </mesh>
  );
};

const Chaussure = ({at, color}: {at: V3; color: string}) => (
  <mesh
    position={[at.x + 0.06, at.y - 0.02, at.z]}
    rotation={[0, 0, -0.06]}
    castShadow
    receiveShadow
  >
    <boxGeometry args={[0.3, 0.075, 0.11]} />
    <meshStandardMaterial color={color} roughness={0.7} />
  </mesh>
);

const Bras = ({o, p, manche}: {o: V3; p: number; manche: string}) => {
  const a = -0.45 * Math.cos(2 * Math.PI * p);
  const coude = polaire(o, a, BRAS);
  const poignet = polaire(coude, a + 0.35 + 0.15 * Math.max(a, 0), AVBRAS);
  return (
    <>
      <Bone a={o} b={coude} r={0.06} color={manche} />
      <Bone a={coude} b={poignet} r={0.05} color={SKIN} />
      <mesh position={[poignet.x, poignet.y, poignet.z]} castShadow>
        <sphereGeometry args={[0.055, 20, 20]} />
        <meshStandardMaterial color={SKIN} roughness={0.6} />
      </mesh>
    </>
  );
};

const Jambe = ({
  o,
  p,
  pantalon,
  chaussure,
}: {
  o: V3;
  p: number;
  pantalon: string;
  chaussure: string;
}) => {
  const f = ciblePied(p);
  const cheville: V3 = {x: o.x + f.x, y: f.y, z: o.z};
  const k = genou(o, cheville);
  return (
    <>
      <Bone a={o} b={k} r={0.075} color={pantalon} />
      <Bone a={k} b={cheville} r={0.065} color={pantalon} />
      <Chaussure at={cheville} color={chaussure} />
    </>
  );
};

const Tete = ({c}: {c: V3}) => (
  <group position={[c.x, c.y, c.z]}>
    <mesh castShadow receiveShadow>
      <sphereGeometry args={[TETE_R, 32, 32]} />
      <meshStandardMaterial color={SKIN} roughness={0.6} />
    </mesh>
    {/* cheveux : demi-sphère posée sur le dessus */}
    <mesh position={[0, 0.03, -0.02]} castShadow>
      <sphereGeometry args={[TETE_R + 0.015, 32, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial color={HAIR} roughness={0.85} />
    </mesh>
    {/* œil (vu de profil) */}
    <mesh position={[TETE_R * 0.45, 0.01, TETE_R * 0.88]}>
      <sphereGeometry args={[0.02, 16, 16]} />
      <meshStandardMaterial color="#1b1b1b" roughness={0.3} />
    </mesh>
  </group>
);

// ---------------------------------------------------------------------------
// Le marcheur : cinématique directe (bras) + inverse (jambes) en 3D
// ---------------------------------------------------------------------------
const Marcheur = ({frame}: {frame: number}) => {
  const phase = (frame % CYCLE) / CYCLE;
  const hancheY = HANCHE - BOB * Math.cos(4 * Math.PI * phase);
  const balanceZ = 0.03 * Math.sin(2 * Math.PI * phase);
  const corpsX = frame * VITESSE;

  // Hanches (repère local ancré au sol, sous le centre de gravité)
  const hancheD = {x: 0, y: hancheY, z: HIP_W};
  const hancheG = {x: 0, y: hancheY, z: -HIP_W};

  // Haut du corps (repère local centré sur la hanche)
  const epauleY = TORSE;
  const epauleD = {x: LEAN, y: epauleY, z: SHOULDER_W};
  const epauleG = {x: LEAN, y: epauleY, z: -SHOULDER_W};
  const teteC = {x: LEAN + 0.03, y: epauleY + COU, z: 0};

  return (
    <group position={[corpsX, 0, balanceZ]}>
      {/* Jambes (ancrées au sol) */}
      <Jambe o={hancheG} p={phase + 0.5} pantalon={PANTS_BACK} chaussure={SHOE_BACK} />
      <Jambe o={hancheD} p={phase} pantalon={PANTS_FRONT} chaussure={SHOE_FRONT} />
      {/* Bassin */}
      <Bone a={hancheG} b={hancheD} r={0.11} color={SHIRT} />

      {/* Tronc + tête + bras, pivotés autour de la hanche */}
      <group
        position={[0, hancheY, 0]}
        rotation={[0, 0, 0.03 * Math.sin(2 * Math.PI * phase)]}
      >
        <Bone a={{x: 0, y: 0, z: 0}} b={{x: LEAN, y: epauleY, z: 0}} r={0.16} color={SHIRT} />
        <Bras o={epauleG} p={phase + 0.5} manche={SLEEVE_BACK} />
        <Tete c={teteC} />
        <Bras o={epauleD} p={phase} manche={SHIRT} />
      </group>
    </group>
  );
};

// ---------------------------------------------------------------------------
// Raccord caméra : orbite lente qui suit le marcheur (via le render loop R3F)
// ---------------------------------------------------------------------------
const RaccordsCamera = ({frame, fps}: {frame: number; fps: number}) => {
  const camera = useThree((s) => s.camera);

  useFrame(() => {
    const cibleX = frame * VITESSE;
    const theta = (frame / fps) * 0.4; // orbite lente
    const rayon = 3.6;
    camera.position.set(
      cibleX + Math.sin(theta) * rayon,
      2.2,
      Math.cos(theta) * rayon,
    );
    camera.lookAt(cibleX + 0.3, 1.05, 0);
  });

  return null;
};

// ---------------------------------------------------------------------------
// Décor : arbres et lampadaires fixes que le personnage dépasse
// ---------------------------------------------------------------------------
const Arbre = ({x, z, s = 1}: {x: number; z: number; s?: number}) => (
  <group position={[x, 0, z]} scale={s}>
    <mesh position={[0, 0.6, 0]} castShadow>
      <cylinderGeometry args={[0.09, 0.13, 1.2, 8]} />
      <meshStandardMaterial color="#6b4a2b" roughness={0.9} />
    </mesh>
    <mesh position={[0, 1.5, 0]} castShadow>
      <coneGeometry args={[0.85, 1.7, 10]} />
      <meshStandardMaterial color="#3e7a46" roughness={0.8} />
    </mesh>
  </group>
);

const Lampadaire = ({x, z}: {x: number; z: number}) => (
  <group position={[x, 0, z]}>
    <mesh position={[0, 1, 0]} castShadow>
      <cylinderGeometry args={[0.04, 0.05, 2, 8]} />
      <meshStandardMaterial color="#3a3a40" roughness={0.6} metalness={0.4} />
    </mesh>
    <mesh position={[0, 0.08, 0]} castShadow>
      <cylinderGeometry args={[0.14, 0.18, 0.16, 8]} />
      <meshStandardMaterial color="#4a4a52" roughness={0.6} metalness={0.3} />
    </mesh>
    <mesh position={[0, 2.05, 0]} castShadow>
      <sphereGeometry args={[0.16, 20, 20]} />
      <meshStandardMaterial
        color="#ffd27a"
        roughness={0.3}
        emissive="#ffb84d"
        emissiveIntensity={0.7}
      />
    </mesh>
  </group>
);

// ---------------------------------------------------------------------------
// Scène complète (rendue dans le ThreeCanvas)
// ---------------------------------------------------------------------------
const Scene = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();

  return (
    <>
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, 16, 80]} />

      <hemisphereLight args={["#eaf6ff", "#8a8578", 0.7]} />
      <ambientLight intensity={0.2} />
      <directionalLight
        position={[8, 12, 6]}
        intensity={1.7}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-camera-near={2}
        shadow-camera-far={40}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-6, 5, -4]} intensity={0.5} />

      {/* Sol */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[120, 60]} />
        <meshStandardMaterial color={GROUND} roughness={0.95} />
      </mesh>
      <gridHelper args={[120, 120, GRID_A, GRID_B]} position={[0, 0.01, 0]} />

      {/* Décor */}
      <Arbre x={-1.2} z={2.6} />
      <Arbre x={1.6} z={-2.7} s={1.2} />
      <Arbre x={4.4} z={2.4} s={0.9} />
      <Arbre x={7.2} z={-2.5} s={1.1} />
      <Lampadaire x={0} z={-1.8} />
      <Lampadaire x={3} z={-1.8} />
      <Lampadaire x={6} z={-1.8} />
      <Lampadaire x={9} z={-1.8} />

      <Marcheur frame={frame} />
      <RaccordsCamera frame={frame} fps={fps} />
    </>
  );
};

export const Marche3D = () => {
  const {width, height} = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={1}
      shadows
      gl={{antialias: true}}
      camera={{fov: 42, near: 0.1, far: 200}}
    >
      <Scene />
    </ThreeCanvas>
  );
};