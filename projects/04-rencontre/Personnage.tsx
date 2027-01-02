import React, { useEffect, useMemo } from "react";
import * as THREE from "three";

// ---------------- Cycle de marche (mètres) ----------------
const APPUI = 0.6;
const FOULEE = 0.6;
const CUISSE = 0.45;
const TIBIA = 0.43;
const CHEVILLE = 0.092; // hauteur cheville, pied à plat
export const CYCLE = 30; // images pour 2 pas
export const VITESSE = FOULEE / (APPUI * CYCLE); // m/image, sans glissement

export const COULEURS_BASE = {
  peau: "#c98a62",
  levre: "#9c5a4c",
  cheveux: "#1f1612",
  pull: "#c8553d",
  pantalon: "#2e3f5c",
  chaussure: "#e9e4da",
  semelle: "#3a3530",
};
export type Couleurs = typeof COULEURS_BASE;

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

const Jambe = ({
  p,
  hy,
  cote,
  gain,
  couleurs,
}: {
  p: number;
  hy: number;
  cote: number;
  gain: number;
  couleurs: Couleurs;
}) => {
  const f = pied(p % 1);
  // gain : 1 = marche complète, 0 = position debout (pieds à plat sous la hanche)
  const fx = f.x * gain;
  const fy = THREE.MathUtils.lerp(CHEVILLE, f.y, gain);
  const fa = f.a * gain;
  const H = v(0, hy, cote * 0.092);
  const A = v(fx, fy, cote * 0.085);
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
      <Forme pts={pts} r={R_JAMBE} color={couleurs.pantalon} />
      <group position={A} rotation={[0, 0, fa]}>
        <Forme
          pts={CHAUSSURE}
          r={R_CHAUSSURE}
          color={couleurs.chaussure}
          rough={0.5}
        />
        <Forme pts={SEMELLE} r={R_SEMELLE} color={couleurs.semelle} />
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

const Bras = ({
  E,
  K,
  P,
  cote,
  couleurs,
}: {
  E: THREE.Vector3;
  K: THREE.Vector3;
  P: THREE.Vector3;
  cote: number;
  couleurs: Couleurs;
}) => {
  const pts = [E, E.clone().lerp(K, 0.5), K, K.clone().lerp(P, 0.4), P];
  // main orientée en 3D : paume contre le dos (base orthonormée sur l'avant-bras)
  const dir = P.clone().sub(K).normalize();
  const y = dir.clone().negate();
  const t = lisse(Math.min(1, Math.abs(dir.z) * 1.5));
  const z = v(t, 0, 1 - t);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const q = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z),
  );
  return (
    <>
      <Forme pts={pts} r={R_BRAS} color={couleurs.pull} />
      <group position={P} quaternion={q}>
        <Boule p={[0, -0.042, 0]} s={[0.032, 0.048, 0.019]} color={couleurs.peau} />
        <Boule
          p={[0.004, -0.088, 0]}
          s={[0.026, 0.04, 0.016]}
          color={couleurs.peau}
          rz={0.15}
        />
        <Boule
          p={[0.03, -0.045, -cote * 0.008]}
          s={[0.011, 0.032, 0.011]}
          color={couleurs.peau}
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

const Tete = ({
  couleurs,
  penche = [0, 0, 0],
}: {
  couleurs: Couleurs;
  penche?: [number, number, number];
}) => {
  const visage = useMemo(() => crane(1, false), []);
  const chevelure = useMemo(() => crane(1.075, true), []);
  return (
    <group position={[0.045, 0.745, 0]} rotation={penche}>
      <mesh geometry={visage} castShadow>
        <Mat color={couleurs.peau} rough={0.6} />
      </mesh>
      <mesh geometry={chevelure} castShadow>
        <Mat color={couleurs.cheveux} rough={0.95} />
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
            color={couleurs.cheveux}
          />
          <Boule
            p={[-0.008, -0.005, s * 0.096]}
            s={[0.018, 0.03, 0.01]}
            color={couleurs.peau}
          />
        </group>
      ))}
      <Boule
        p={[0.109, -0.018, 0]}
        s={[0.018, 0.028, 0.013]}
        rz={0.3}
        color={couleurs.peau}
      />
      <Boule
        p={[0.102, -0.056, 0]}
        s={[0.006, 0.007, 0.026]}
        color={couleurs.levre}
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

// Bras en marche (balancier naturel)
const brasMarcher = (p: number, cote: number) => {
  const a = -0.36 * Math.cos(2 * Math.PI * p);
  const b = a + 0.25 + 0.3 * Math.max(a, 0);
  const E = v(0.02, 0.47, cote * 0.195);
  const K = v(E.x + Math.sin(a) * 0.3, E.y - Math.cos(a) * 0.3, cote * 0.235);
  const P = v(K.x + Math.sin(b) * 0.26, K.y - Math.cos(b) * 0.26, cote * 0.24);
  return { E, K, P };
};

// Bras d'étreinte : un bras par-dessus l'épaule, un bras à la taille,
// mains posées dans le dos de l'autre
const mainEtreinte = (cote: number) =>
  cote > 0 ? v(0.43, 0.4, -0.01) : v(0.41, 0.19, -0.13);

// Coude à longueurs d'os constantes, poussé vers le bas/extérieur
const coude = (E: THREE.Vector3, P: THREE.Vector3, cote: number) => {
  const n = P.clone().sub(E);
  const d = Math.min(n.length(), 0.558);
  n.normalize();
  const a = (0.3 ** 2 - 0.26 ** 2 + d ** 2) / (2 * d);
  const h = Math.sqrt(Math.max(0, 0.3 ** 2 - a ** 2));
  const pole = v(0, -0.25, cote);
  pole.addScaledVector(n, -pole.dot(n)).normalize();
  return E.clone().addScaledVector(n, a).addScaledVector(pole, h);
};

export type PersonnageProps = {
  p: number; // phase de marche (0..1)
  gain: number; // 1 = marche complète, 0 = immobile
  etreinte: number; // 0 = bras de marche, 1 = étreinte
  x: number; // position racine (m)
  z?: number;
  cap?: number; // yaw (0 face +x, π face −x)
  penche?: [number, number, number];
  couleurs: Couleurs;
};

export const Personnage = ({
  p,
  gain,
  etreinte,
  x,
  z = 0,
  cap = 0,
  penche = [0, 0, 0],
  couleurs,
}: PersonnageProps) => {
  const hy = 0.925 - 0.02 * Math.cos(4 * Math.PI * p) * gain;
  const c = Math.cos(2 * Math.PI * p);
  const cotes = [1, -1] as const;

  const bras = (cote: number) => {
    const m = brasMarcher(p, cote);
    if (etreinte === 0) return m;
    const ouverture = Math.sin(Math.PI * etreinte);
    const P = m.P.clone().lerp(mainEtreinte(cote), etreinte);
    P.y += 0.05 * ouverture;
    P.z += cote * 0.22 * ouverture;
    const K = m.K.clone().lerp(
      coude(m.E, P, cote),
      lisse(Math.min(1, etreinte * 3)),
    );
    return { E: m.E, K, P };
  };

  return (
    <group position={[x, 0, z]} rotation={[0, cap, 0]}>
      <Contact p={[0, 0.006, 0]} taille={[0.9, 0.55]} opacite={0.28} />
      <Jambe p={p} hy={hy} cote={1} gain={gain} couleurs={couleurs} />
      <Jambe p={p + 0.5} hy={hy} cote={-1} gain={gain} couleurs={couleurs} />
      <group position={[0, hy, 0]}>
        <group rotation={[0, 0.06 * c * gain, 0]}>
          <Forme pts={BASSIN} r={R_BASSIN} color={couleurs.pantalon} />
        </group>
        {/* les épaules tournent à l'opposé du bassin */}
        <group rotation={[0, -0.09 * c * gain, -0.02]}>
          <Forme pts={TORSE} r={R_TORSE} color={couleurs.pull} />
          <Forme pts={COU} r={R_COU} color={couleurs.peau} rough={0.6} />
          <group position={[0, 0, 0.04 * etreinte]}>
            <Tete couleurs={couleurs} penche={penche} />
          </group>
          {cotes.map((cote) => {
            const b = bras(cote);
            return (
              <Bras
                key={cote}
                E={b.E}
                K={b.K}
                P={b.P}
                cote={cote}
                couleurs={couleurs}
              />
            );
          })}
        </group>
      </group>
    </group>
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


