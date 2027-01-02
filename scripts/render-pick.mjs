import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { spawnSync } from "node:child_process";

// Liste des rendus disponibles. Ajoute une entrée ici pour chaque nouveau projet.
const RENDUS = [
  { nom: "marche", id: "Marche", sortie: "out/marche.mp4" },
  { nom: "marche3d", id: "Marche3D", sortie: "out/marche3d.mp4" },
  { nom: "marche3d2", id: "Marche3D2", sortie: "out/marche3d2.mp4" },
  { nom: "rencontre", id: "Rencontre", sortie: "out/rencontre.mp4" },
];

const rl = createInterface({ input, output });

console.log("\nRendus disponibles :");
RENDUS.forEach((r, i) => {
  console.log(`  ${i + 1}) ${r.nom}   (composition « ${r.id} »)`);
});

const reponse = (await rl.question("\nNom du rendu (ou numéro) : ")).trim().toLowerCase();
rl.close();

const choix = RENDUS.find(
  (r) =>
    r.nom.toLowerCase() === reponse ||
    String(RENDUS.indexOf(r) + 1) === reponse,
);

if (!choix) {
  console.error(`Rendu inconnu : « ${reponse} »`);
  process.exit(1);
}

console.log(`\n▶ Lancement du rendu « ${choix.id} » → ${choix.sortie} ...\n`);
const res = spawnSync(
  "npx",
  ["remotion", "render", "src/index.ts", choix.id, choix.sortie, "--gl=angle"],
  { stdio: "inherit", shell: true },
);

process.exit(res.status ?? 1);