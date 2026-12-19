import { combine, ellipsoid, linspace, mulberry32, recomputeNormals, ring, shifted, tube } from "./geometry";
import type { MeshData, ModelDef, Part, Vec3 } from "./types";

function mitochondrion(): MeshData {
  const folds = linspace(-0.23, 0.23, 5).map((x) =>
    tube([[x, -0.09, 0.13], [x + 0.035, 0, 0.175], [x, 0.09, 0.13]], 0.025, 8),
  );
  return combine(ellipsoid([0.35, 0.16, 0.15]), ...folds);
}

function builder() {
  const parts: Part[] = [];
  const add = (
    id: string, name: string, description: string, color: Vec3, center: Vec3, spread: Vec3, mesh: MeshData, shell = false,
  ) => parts.push({ id, name, description, color, center, spread, mesh, shell });
  return { parts, add };
}

function cell(plant: boolean): ModelDef {
  const { parts, add } = builder();
  if (plant)
    add("wall", "Cell wall", "A cellulose-rich layer that supports and protects the cell.", [0.25, 0.66, 0.43], [0, 0, 0], [0, 0, -0.35], ellipsoid([1.58, 1.2, 0.83], 0.34), true);
  add("membrane", "Cell membrane", "A selective boundary controlling movement into and out of the cell.", [0.28, 0.78, 0.7], [0, 0, 0], [0, 0, -0.16], ellipsoid([1.48, 1.1, 0.75], plant ? 0.4 : 1), true);
  add("cytoplasm", "Cytoplasm", "Contains the cytosol and organelles; many cellular reactions occur here.", [0.62, 0.9, 0.8], [0, 0, 0], [0, 0, -0.05], ellipsoid([1.39, 1.02, 0.67], plant ? 0.45 : 1), true);
  if (plant)
    add("vacuole", "Central vacuole", "Stores water and solutes and helps maintain turgor pressure.", [0.32, 0.63, 0.85], [0.45, -0.03, 0.1], [0.52, -0.14, 0.25], ellipsoid([0.69, 0.73, 0.48]));
  if (plant) parts[parts.length - 1].glass = true;
  const nucleus: Vec3 = plant ? [-0.65, 0.22, 0.18] : [-0.35, 0.17, 0.1];
  add("nucleus", "Nucleus", "Houses most of the cell's DNA inside a nuclear envelope.", [0.61, 0.43, 0.88], nucleus, [-0.46, 0.3, 0.35], ellipsoid([0.43, 0.43, 0.38]), true);
  add("nucleolus", "Nucleolus", "A region inside the nucleus where ribosomal subunits are assembled.", [0.92, 0.57, 0.85], [nucleus[0] + 0.08, nucleus[1] + 0.02, nucleus[2] + 0.1], [-0.45, 0.35, 0.7], ellipsoid([0.14, 0.14, 0.13]));
  add("mitochondria", "Mitochondria", "Produce much of the cell's ATP through aerobic respiration.", [0.99, 0.59, 0.27], [-0.55, -0.59, 0.25], [-0.55, -0.45, 0.3], combine(mitochondrion(), shifted(mitochondrion(), [0.35, 0.12, -0.15])));
  if (plant) {
    const chloros: MeshData[] = [];
    for (const c of [[-1.02, -0.2, 0.2], [0.86, 0.7, 0.15], [0.95, -0.75, 0.18]] as Vec3[]) {
      chloros.push(shifted(ellipsoid([0.25, 0.12, 0.13]), c));
      for (const dx of [-0.1, 0, 0.1]) chloros.push(shifted(ellipsoid([0.045, 0.08, 0.025]), [c[0] + dx, c[1], c[2] + 0.12]));
    }
    add("chloroplasts", "Chloroplasts", "Use light energy in photosynthesis. Both plant and animal cells have mitochondria.", [0.47, 0.84, 0.3], [0, 0, 0], [0.4, 0.4, 0.5], combine(...chloros));
  } else {
    add("lysosome", "Lysosome", "Breaks down macromolecules and worn-out cell components.", [0.96, 0.72, 0.3], [0.85, -0.27, 0.25], [0.5, -0.4, 0.35], ellipsoid([0.19, 0.19, 0.19]));
  }
  const stacks: MeshData[] = [];
  for (let i = 0; i < 4; i++) stacks.push(tube(linspace(-0.32, 0.32, 20).map((x): Vec3 => [x, 0.15 * Math.cos(x * 5) + i * 0.09, 0]), 0.035));
  add("golgi", "Golgi apparatus", "Modifies, sorts and packages proteins and lipids.", [0.96, 0.43, 0.48], plant ? [0.1, -0.73, 0.43] : [0.45, 0.55, 0.4], [0.4, 0.36, 0.6], combine(...stacks));
  const er: MeshData[] = [];
  for (let i = 0; i < 4; i++) er.push(tube(linspace(-0.33, 0.33, 26).map((x): Vec3 => [x, 0.07 * Math.sin(x * 17) + i * 0.1, 0]), 0.026));
  add("er", "Endoplasmic reticulum", "Rough ER supports protein processing; smooth ER participates in lipid synthesis.", [0.44, 0.67, 0.97], [-0.35, 0.65, 0.1], [-0.2, 0.55, 0.15], combine(...er));
  const rand = mulberry32(14), beads: MeshData[] = [];
  for (let i = 0; i < 22; i++) beads.push(shifted(ellipsoid([0.035, 0.035, 0.035], 1, 5, 8), [-1 + 2 * rand(), -0.7 + 1.4 * rand(), 0.4 + 0.15 * rand()]));
  add("ribosomes", "Ribosomes", "Build proteins by translating messenger RNA.", [0.98, 0.88, 0.58], [0, 0, 0], [0, 0.1, 0.8], combine(...beads));
  return {
    id: plant ? "plant" : "animal",
    name: plant ? "Plant cell" : "Animal cell",
    subtitle: "Organelles / structure & function",
    question: "Find the organelle that produces much of the cell's ATP.",
    answer: "mitochondria",
    parts,
    zoom: 1,
  };
}

function heart(): ModelDef {
  const { parts, add } = builder();
  const env = ellipsoid([1.02, 1.18, 0.66], 1, 30, 48);
  const p = Float32Array.from(env.positions);
  for (let i = 0; i < p.length; i += 3) {
    const y = p[i + 1];
    p[i] *= 0.74 + (0.26 * (y + 1.18)) / 2.36;
    p[i] += 0.18 * -y;
  }
  add("muscle", "Heart muscle", "The myocardium contracts to pump blood through the circulation.", [0.73, 0.22, 0.33], [0, -0.04, 0], [0, 0, -0.35], recomputeNormals({ positions: p, normals: env.normals, indices: env.indices }), true);
  add("ra", "Right atrium", "Receives blood returning from the body through the venae cavae.", [0.3, 0.57, 0.92], [-0.43, 0.43, 0.05], [-0.4, 0.38, 0.3], ellipsoid([0.35, 0.34, 0.38]));
  add("rv", "Right ventricle", "Pumps blood toward the lungs through the pulmonary trunk.", [0.35, 0.66, 0.91], [-0.35, -0.42, 0.04], [-0.44, -0.4, 0.35], ellipsoid([0.37, 0.48, 0.39]));
  add("la", "Left atrium", "Receives oxygenated blood returning from the lungs through pulmonary veins.", [0.97, 0.44, 0.49], [0.43, 0.43, -0.04], [0.4, 0.38, 0.3], ellipsoid([0.33, 0.31, 0.34]));
  add("lv", "Left ventricle", "Pumps blood into the aorta for distribution to the body.", [0.94, 0.3, 0.4], [0.38, -0.43, 0], [0.44, -0.4, 0.35], ellipsoid([0.4, 0.52, 0.39]));
  add("septum", "Septum", "Separates the right and left sides of the heart.", [0.96, 0.67, 0.55], [0, -0.12, 0.02], [0, -0.3, 0.55], ellipsoid([0.08, 0.76, 0.32]));
  add("tricuspid", "Tricuspid valve", "Helps prevent backflow from the right ventricle into the right atrium.", [0.95, 0.85, 0.65], [-0.39, 0.08, 0.15], [-0.55, 0, 0.6], ring(0.24));
  add("mitral", "Mitral valve", "Helps prevent backflow from the left ventricle into the left atrium.", [0.97, 0.79, 0.56], [0.4, 0.07, 0.12], [0.55, 0, 0.6], ring(0.23));
  add("aorta", "Aorta", "Carries blood from the left ventricle into systemic circulation.", [0.94, 0.35, 0.34], [0.2, 0.86, 0], [0.2, 0.5, 0.2], tube([[0, -0.3, 0], [0, 0.15, 0], [0.1, 0.5, 0], [0.4, 0.58, 0], [0.63, 0.4, -0.1], [0.63, 0, -0.2]], 0.14, 20));
  add("pulmonary", "Pulmonary trunk", "Carries blood from the right ventricle toward the lungs.", [0.39, 0.61, 0.97], [-0.18, 0.77, 0.25], [-0.3, 0.5, 0.45], combine(tube([[0, -0.3, 0], [0, 0.3, 0], [-0.4, 0.46, 0]], 0.12), tube([[0, 0.25, 0], [0.38, 0.45, 0]], 0.095)));
  add("vena", "Venae cavae", "Return systemic venous blood to the right atrium.", [0.41, 0.54, 0.87], [-0.78, 0.22, -0.14], [-0.55, 0.1, 0.05], tube([[0, -0.8, 0], [0, 0.15, 0], [0, 0.95, 0]], 0.12));
  add("pv", "Pulmonary veins", "Return blood from the lungs to the left atrium.", [0.93, 0.5, 0.57], [0.77, 0.43, -0.15], [0.65, 0.15, 0.05], combine(tube([[-0.2, 0, 0], [0.2, 0.18, 0]], 0.09), tube([[-0.2, 0, 0], [0.25, -0.15, 0]], 0.09)));
  return { id: "heart", name: "Human heart", subtitle: "Schematic / patient right is screen left", question: "Find the chamber that pumps blood to the body.", answer: "lv", parts, zoom: 0.82 };
}

function lungs(): ModelDef {
  const { parts, add } = builder();
  const right = combine(shifted(ellipsoid([0.47, 0.52, 0.44]), [0, 0.45, 0]), shifted(ellipsoid([0.49, 0.29, 0.44]), [0, -0.07, 0]), shifted(ellipsoid([0.52, 0.45, 0.46]), [0, -0.58, 0]));
  const left = combine(shifted(ellipsoid([0.41, 0.62, 0.42]), [0, 0.35, 0]), shifted(ellipsoid([0.46, 0.48, 0.43]), [0.03, -0.53, 0]));
  add("right_lung", "Right lung", "Has three lobes. Air travels through branching airways within it.", [0.92, 0.49, 0.55], [-0.72, -0.04, 0], [-0.65, 0, -0.12], right, true);
  add("left_lung", "Left lung", "Has two lobes and space for the heart on its medial side.", [0.94, 0.57, 0.61], [0.73, -0.05, 0], [0.65, 0, -0.12], left, true);
  add("trachea", "Trachea", "Conducts air toward the bronchi; cartilage supports its wall.", [0.65, 0.83, 0.81], [0, 0.83, 0.1], [0, 0.4, 0], tube([[0, -0.47, 0], [0, 0.55, 0]], 0.13, 20));
  add("bronchi", "Primary bronchi", "Carry air from the trachea into the right and left lungs.", [0.95, 0.78, 0.47], [0, 0.2, 0.08], [0, 0.08, 0.4], combine(tube([[0, 0.18, 0], [-0.35, -0.1, 0], [-0.66, -0.25, 0]], 0.105), tube([[0, 0.18, 0], [0.35, -0.12, 0], [0.66, -0.25, 0]], 0.105)));
  const branches: MeshData[] = [], tips: Vec3[] = [];
  for (const side of [-1, 1])
    for (const y of [0.48, 0.03, -0.5]) {
      const base: Vec3 = [side * 0.55, -0.02, 0], end: Vec3 = [side * 1.02, y, 0.17];
      branches.push(tube([base, [side * 0.78, y * 0.65, 0.1], end], 0.047));
      for (const dy of [-0.13, 0.13]) {
        const tip: Vec3 = [side * 1.08, y + dy, 0.19];
        branches.push(tube([end, tip], 0.023, 8));
        tips.push(tip);
      }
    }
  add("bronchioles", "Bronchioles", "Small branching airways that lead toward the gas-exchange regions.", [0.94, 0.82, 0.58], [0, 0, 0.06], [0, -0.1, 0.65], combine(...branches));
  const sacs: MeshData[] = [];
  for (const t of tips)
    for (const o of [[0, 0, 0], [0.06, 0.06, 0.03], [-0.06, 0.04, 0.03], [0, -0.06, 0.04]])
      sacs.push(shifted(ellipsoid([0.065, 0.065, 0.065], 1, 8, 12), [t[0] + o[0], t[1] + o[1], t[2] + o[2]]));
  add("alveoli", "Alveoli", "Tiny air sacs where oxygen and carbon dioxide diffuse between air and blood. Enlarged here.", [0.96, 0.67, 0.51], [0, 0, 0.06], [0, -0.15, 1], combine(...sacs));
  add("diaphragm", "Diaphragm", "A muscle below the lungs; contraction helps expand the chest during inhalation.", [0.55, 0.55, 0.86], [0, -1.22, -0.1], [0, -0.42, 0], ellipsoid([1.37, 0.17, 0.65]));
  return { id: "lungs", name: "Human lungs", subtitle: "Schematic / alveoli enlarged for visibility", question: "Find the structures where gases diffuse between air and blood.", answer: "alveoli", parts, zoom: 0.85 };
}

let cache: ModelDef[] | null = null;
export const builtinModels = () => (cache ??= [cell(true), cell(false), heart(), lungs()]);
