import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";

// ---------------- Cycle de marche (mètres) ----------------
const CYCLE = 30; // images pour 2 pas
const APPUI = 0.6;
const FOULEE = 0.6;
const VITESSE = FOULEE / (APPUI * CYCLE); // m/image, sans glissement
const CUISSE = 0.45;
const TIBIA = 0.43;
const CHEVILLE = 0.092; // hauteur cheville, pied à plat

const C = {
  peau: "#c98a62",
  levre: "#9c5a4c",
  cheveux: "#1f1612",
  pull: "#c8553d",
  pantalon: "#2e3f5c",
  chaussure: "#e9e4da",
  semelle: "#3a3530",
};

const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const lisse = (t: number) => t * t * (3 - 2 * t);

// ---------------- Surface continue à section variable ----------------
// rayons[i] = [rayon dans le plan de marche, rayon latéral] au point i
type R = [number, number];

const loft = (points: THREE.Vector3[], rayons: R[]) => {
  const courbe = new THREE.CatmullRomCurve3(points, false, "centripetal");
  const N = 48; // anneaux
  const S = 32; // segments autour
  const Z = v(0, 0, 1);
  const anneaux: {
    c: THREE.Vector3;
    t: THREE.Vector3;
    rx: number;
    rz: number;
  }[] = [];

  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const k = s * (rayons.length - 1);
    const j = Math.min(Math.floor(k), rayons.length - 2);
    const f = k - j;
    anneaux.push({
      c: courbe.getPoint(s),
      t: courbe.getTangent(s),
      rx: THREE.MathUtils.lerp(rayons[j][0], rayons[j + 1][0], f),
      rz: THREE.MathUtils.lerp(rayons[j][1], rayons[j + 1][1], f),
    });
  }

  // extrémités arrondies
  const calotte = (a: (typeof anneaux)[number], sens: number) =>
    [1, 2, 3, 4, 5, 6].map((n) => {
      const q = (n / 6) * (Math.PI / 2) * 0.995;
      const h = Math.min(a.rx, a.rz) * 0.7 * Math.sin(q);
      return {
        c: a.c.clone().addScaledVector(a.t, sens * h),
        t: a.t,
        rx: a.rx * Math.cos(q),
        rz: a.rz * Math.cos(q),
      };
    });
  const tous = [
    ...calotte(anneaux[0], -1).reverse(),
    ...anneaux,
    ...calotte(anneaux[N], 1),
  ];

  const pos: number[] = [];
  const idx: number[] = [];
  tous.forEach(({ c, t, rx, rz }) => {
    const u = new THREE.Vector3().crossVectors(Z, t).normalize();
    for (let j = 0; j < S; j++) {
      const a = (j / S) * Math.PI * 2;
      const p = c
        .clone()
        .addScaledVector(u, Math.cos(a) * rx)
        .addScaledVector(Z, Math.sin(a) * rz);
      pos.push(p.x, p.y, p.z);
    }
  });
  for (let i = 0; i < tous.length - 1; i++) {
    for (let j = 0; j < S; j++) {
      const a = i * S + j;
      const b = i * S + ((j + 1) % S);
      idx.push(a, b, a + S, b, b + S, a + S);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
};

const Mat = ({ color, rough = 0.75 }: { color: string; rough?: number }) => (
  <meshStandardMaterial color={color} roughness={rough} />
);

const Forme = ({
  pts,
  r,
  color,
  rough,
}: {
  pts: THREE.Vector3[];
  r: R[];
  color: string;
  rough?: number;
}) => {
  const geo = useMemo(() => loft(pts, r), [pts, r]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} castShadow>
      <Mat color={color} rough={rough} />
    </mesh>
  );
};

const Boule = ({
  p,
  s,
  color,
  rz = 0,
  rough,
  ombre = true,
}: {
  ombre?: boolean;
  p: [number, number, number];
  s: [number, number, number];
  color: string;
  rz?: number;
  rough?: number;
}) => (
  <mesh position={p} scale={s} rotation={[0, 0, rz]} castShadow={ombre}>
    <sphereGeometry args={[1, 24, 18]} />
    <Mat color={color} rough={rough} />
  </mesh>
);

// ---------------- Jambes : déroulé du pied + cinématique inverse ----------------
// Cheville en appui, t de 0 (talon) à 1 (pointe)
const appui = (t: number) => {
  let x = FOULEE / 2 - t * FOULEE;
  let y = CHEVILLE;
  let a = 0; // inclinaison du pied (+ = pointe levée)
  if (t < 0.2) {
    a = 0.3 * (1 - lisse(t / 0.2));
    const c = 0.065; // pivot au talon
    x += -c + c * Math.cos(a) - CHEVILLE * Math.sin(a);
    y = c * Math.sin(a) + CHEVILLE * Math.cos(a);
  } else if (t > 0.6) {
    a = -0.6 * lisse((t - 0.6) / 0.4);
    const b = 0.13; // pivot sous l'avant du pied
    x += b - b * Math.cos(a) - CHEVILLE * Math.sin(a);
    y = CHEVILLE * Math.cos(a) - b * Math.sin(a);
  }
  return { x, y, a };
};

const pied = (p: number) => {
  if (p < APPUI) return appui(p / APPUI);
  const u = (p - APPUI) / (1 - APPUI);
  const de = appui(1);
  const vers = appui(0);
  const e = lisse(u);
  return {
    x: THREE.MathUtils.lerp(de.x, vers.x, e),
    y: THREE.MathUtils.lerp(de.y, vers.y, e) + 0.07 * Math.sin(Math.PI * u),
    a: THREE.MathUtils.lerp(de.a, vers.a, e),
  };
};

const R_JAMBE: R[] = [
  [0.088, 0.085],
  [0.08, 0.077],
  [0.058, 0.056],
  [0.063, 0.058],
  [0.048, 0.046],
  [0.047, 0.047],
];

const Jambe = ({ p, hy, cote }: { p: number; hy: number; cote: number }) => {
  const f = pied(p % 1);
  const H = v(0, hy, cote * 0.092);
  const A = v(f.x, f.y, cote * 0.085);
  const dx = A.x - H.x;
  const dy = A.y - H.y;
  const d = Math.min(Math.hypot(dx, dy), CUISSE + TIBIA - 0.002);
  const cos = (CUISSE ** 2 + d ** 2 - TIBIA ** 2) / (2 * CUISSE * d);
  const ang =
    Math.atan2(dx, -dy) + Math.acos(THREE.MathUtils.clamp(cos, -1, 1));
  const G = v(
    Math.sin(ang) * CUISSE,
    hy - Math.cos(ang) * CUISSE,
    cote * 0.088,
  );
  const pts = [
    H,
    H.clone().lerp(G, 0.5),
    G,
    G.clone().lerp(A, 0.3),
    G.clone().lerp(A, 0.68),
    A,
  ];

  return (
    <>
      <Forme pts={pts} r={R_JAMBE} color={C.pantalon} />
      <group position={A} rotation={[0, 0, f.a]}>
        <Forme
          pts={CHAUSSURE}
          r={R_CHAUSSURE}
          color={C.chaussure}
          rough={0.5}
        />
        <Forme pts={SEMELLE} r={R_SEMELLE} color={C.semelle} />
      </group>
    </>
  );
};

const CHAUSSURE = [
  v(-0.05, -0.042),
  v(-0.01, -0.035),
  v(0.06, -0.052),
  v(0.125, -0.06),
  v(0.17, -0.062),
];
const R_CHAUSSURE: R[] = [
  [0.036, 0.042],
  [0.048, 0.05],
  [0.033, 0.055],
  [0.026, 0.053],
  [0.02, 0.04],
];
const SEMELLE = [v(-0.055, -0.078), v(0.06, -0.08), v(0.175, -0.078)];
const R_SEMELLE: R[] = [
  [0.013, 0.046],
  [0.012, 0.059],
  [0.012, 0.042],
];

// ---------------- Bras ----------------
const R_BRAS: R[] = [
  [0.06, 0.056],
  [0.047, 0.045],
  [0.04, 0.038],
  [0.04, 0.037],
  [0.031, 0.029],
];

const Bras = ({ p, cote }: { p: number; cote: number }) => {
  const a = -0.36 * Math.cos(2 * Math.PI * p);
  const b = a + 0.25 + 0.3 * Math.max(a, 0);
  const E = v(0.02, 0.47, cote * 0.195);
  const K = v(E.x + Math.sin(a) * 0.3, E.y - Math.cos(a) * 0.3, cote * 0.235);
  const P = v(K.x + Math.sin(b) * 0.26, K.y - Math.cos(b) * 0.26, cote * 0.24);
  const pts = [E, E.clone().lerp(K, 0.5), K, K.clone().lerp(P, 0.4), P];

  return (
    <>
      <Forme pts={pts} r={R_BRAS} color={C.pull} />
      <group position={P} rotation={[0, 0, b]}>
        <Boule p={[0, -0.042, 0]} s={[0.032, 0.048, 0.019]} color={C.peau} />
        <Boule
          p={[0.004, -0.088, 0]}
          s={[0.026, 0.04, 0.016]}
          color={C.peau}
          rz={0.15}
        />
        <Boule
          p={[0.03, -0.045, -cote * 0.008]}
          s={[0.011, 0.032, 0.011]}
          color={C.peau}
          rz={0.55}
        />
      </group>
    </>
  );
};

// ---------------- Tête ----------------
// Sphère sculptée : crâne large, mâchoire resserrée, menton en avant
const crane = (echelle: number, cheveux: boolean) => {
  const g = new THREE.SphereGeometry(1, 96, 64);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const n = v(p.getX(i), p.getY(i), p.getZ(i));
    const bas = Math.max(0, -n.y);
    let k = echelle;
    if (cheveux) {
      // limite d'implantation : front haut, nuque basse
      const limite = n.x > 0 ? 0.02 + 0.62 * n.x : 0.02 + 0.55 * n.x;
      if (n.y < limite) k = 0.9;
    }
    p.setXYZ(
      i,
      (n.x * 0.11 + (n.x > 0 ? 0.014 * bas * bas : 0)) * k,
      n.y * 0.135 * k,
      n.z * 0.095 * (1 - 0.3 * bas * bas) * k,
    );
  }
  g.computeVertexNormals();
  return g;
};

const Tete = () => {
  const visage = useMemo(() => crane(1, false), []);
  const chevelure = useMemo(() => crane(1.075, true), []);
  return (
    <group position={[0.045, 0.745, 0]}>
      <mesh geometry={visage} castShadow>
        <Mat color={C.peau} rough={0.6} />
      </mesh>
      <mesh geometry={chevelure} castShadow>
        <Mat color={C.cheveux} rough={0.95} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Boule
            p={[0.0985, 0.008, s * 0.035]}
            s={[0.006, 0.01, 0.016]}
            color="#f4efe9"
            rough={0.3}
          />
          <Boule
            p={[0.104, 0.008, s * 0.035]}
            s={[0.003, 0.0075, 0.0075]}
            color="#2a170e"
            rough={0.15}
          />
          <Boule
            p={[0.102, 0.033, s * 0.036]}
            s={[0.006, 0.0045, 0.022]}
            color={C.cheveux}
          />
          <Boule
            p={[-0.008, -0.005, s * 0.096]}
            s={[0.018, 0.03, 0.01]}
            color={C.peau}
          />
        </group>
      ))}
      <Boule
        p={[0.109, -0.018, 0]}
        s={[0.018, 0.028, 0.013]}
        rz={0.3}
        color={C.peau}
      />
      <Boule
        p={[0.102, -0.056, 0]}
        s={[0.006, 0.007, 0.026]}
        color={C.levre}
        rough={0.45}
      />
    </group>
  );
};

// ---------------- Tronc ----------------
const BASSIN = [v(0, -0.06), v(0, 0.02), v(0.005, 0.1)];
const R_BASSIN: R[] = [
  [0.09, 0.135],
  [0.112, 0.16],
  [0.094, 0.13],
];
const TORSE = [
  v(0, 0.08),
  v(0.008, 0.17),
  v(0.02, 0.3),
  v(0.028, 0.42),
  v(0.028, 0.5),
  v(0.03, 0.555),
];
const R_TORSE: R[] = [
  [0.104, 0.142],
  [0.097, 0.137],
  [0.118, 0.165],
  [0.122, 0.19],
  [0.095, 0.2],
  [0.058, 0.085],
];
const COU = [v(0.03, 0.55), v(0.038, 0.61), v(0.044, 0.66)];
const R_COU: R[] = [
  [0.052, 0.052],
  [0.045, 0.045],
  [0.045, 0.045],
];

const Marcheur = ({ frame }: { frame: number }) => {
  const p = (frame % CYCLE) / CYCLE;
  const hy = 0.925 - 0.02 * Math.cos(4 * Math.PI * p); // haut en milieu d'appui
  const c = Math.cos(2 * Math.PI * p);

  return (
    <group position={[frame * VITESSE, 0, 0.018 * Math.sin(2 * Math.PI * p)]}>
      <Contact p={[0, 0.006, 0]} taille={[0.9, 0.55]} opacite={0.28} />
      <Jambe p={p} hy={hy} cote={1} />
      <Jambe p={p + 0.5} hy={hy} cote={-1} />
      <group position={[0, hy, 0]}>
        <group rotation={[0, 0.06 * c, 0]}>
          <Forme pts={BASSIN} r={R_BASSIN} color={C.pantalon} />
        </group>
        {/* les épaules tournent à l'opposé du bassin */}
        <group rotation={[0, -0.09 * c, -0.02]}>
          <Forme pts={TORSE} r={R_TORSE} color={C.pull} />
          <Forme pts={COU} r={R_COU} color={C.peau} rough={0.6} />
          <Tete />
          <Bras p={p} cote={1} />
          <Bras p={p + 0.5} cote={-1} />
        </group>
      </group>
    </group>
  );
};

// ---------------- Caméra et lumière, pilotées par l'image courante ----------------
const Suivi = ({ frame, fps }: { frame: number; fps: number }) => {
  const camera = useThree((s) => s.camera);
  const soleil = useRef<THREE.DirectionalLight>(null);
  const x = frame * VITESSE;

  useLayoutEffect(() => {
    const t = 0.95 - (frame / fps) * 0.12; // de 3/4 face vers le profil
    camera.position.set(x + Math.sin(t) * 3.7, 1.35, Math.cos(t) * 3.7);
    camera.lookAt(x, 0.98, 0);
    const l = soleil.current;
    if (l) {
      l.position.set(x + 2, 6.5, 2.5);
      l.target.position.set(x, 0.8, 0);
      l.target.updateMatrixWorld();
      l.shadow.camera.updateProjectionMatrix();
    }
  }, [camera, frame, fps, x]);

  return (
    <directionalLight
      ref={soleil}
      color="#ffe6c4"
      intensity={2.4}
      castShadow
      shadow-mapSize={[4096, 4096]}
      shadow-radius={2}
      shadow-camera-left={-1.8}
      shadow-camera-right={1.8}
      shadow-camera-top={1.8}
      shadow-camera-bottom={-1.8}
      shadow-camera-near={1}
      shadow-camera-far={14}
      shadow-bias={-0.0001}
      shadow-normalBias={0.005}
    />
  );
};

// ---------------- Ombres de contact ----------------
const HALO = (() => {
  const n = 64;
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r =
      Math.hypot((i % n) / (n - 1) - 0.5, Math.floor(i / n) / (n - 1) - 0.5) *
      2;
    d[i * 4 + 3] = Math.round(255 * lisse(Math.max(0, 1 - r)));
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();

const Contact = ({
  p,
  taille,
  opacite,
}: {
  p: [number, number, number];
  taille: [number, number];
  opacite: number;
}) => (
  <mesh position={p} rotation-x={-Math.PI / 2}>
    <planeGeometry args={taille} />
    <meshBasicMaterial
      map={HALO}
      transparent
      opacity={opacite}
      depthWrite={false}
    />
  </mesh>
);

// ---------------- Décor ----------------
const Decor = () => (
  <>
    <mesh rotation-x={-Math.PI / 2} receiveShadow position={[0, -0.02, 0]}>
      <planeGeometry args={[200, 100]} />
      <Mat color="#8fa878" rough={1} />
    </mesh>
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[200, 2]} />
      <Mat color="#cfc6b8" rough={0.95} />
    </mesh>
    {/* joints du trottoir : repère visuel de l'avancée */}
    {Array.from({ length: 80 }, (_, i) => (
      <mesh
        key={i}
        rotation-x={-Math.PI / 2}
        position={[i * 0.8 - 16, 0.003, 0]}
        receiveShadow
      >
        <planeGeometry args={[0.015, 2]} />
        <Mat color="#a89f92" rough={1} />
      </mesh>
    ))}
    {Array.from({ length: 20 }, (_, i) => (
      <group
        key={i}
        position={[i * 2.6 - 14, 0, i % 2 ? -3.2 : -4.6]}
        scale={0.85 + (i % 3) * 0.15}
      >
        <Contact p={[0, -0.012, 0]} taille={[1.8, 1.8]} opacite={0.35} />
        <mesh position={[0, 0.6, 0]}>
          <cylinderGeometry args={[0.07, 0.11, 1.2, 10]} />
          <Mat color="#6d5039" />
        </mesh>
        <Boule
          p={[0, 1.6, 0]}
          s={[0.65, 0.75, 0.65]}
          color="#4f7d4a"
          rough={0.9}
          ombre={false}
        />
        <Boule
          p={[0.35, 1.35, 0.15]}
          s={[0.45, 0.45, 0.45]}
          color="#5d8c51"
          rough={0.9}
          ombre={false}
        />
      </group>
    ))}
  </>
);

const Scene = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <>
      <color attach="background" args={["#dce8ee"]} />
      <fog attach="fog" args={["#dce8ee", 8, 28]} />
      <hemisphereLight args={["#dbeaff", "#8b7762", 1.1]} />
      <directionalLight
        position={[-4, 3, -5]}
        color="#a9c6ff"
        intensity={1.1}
      />
      <Suivi frame={frame} fps={fps} />
      <Decor />
      <Marcheur frame={frame} />
    </>
  );
};

export const Marche3D2 = () => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      shadows="percentage"
      camera={{ fov: 34, near: 0.1, far: 100 }}
    >
      <Scene />
    </ThreeCanvas>
  );
};
