/**
 * Vérifie le site tel qu'il est en ligne, après un dépôt.
 *
 *   node outils/verifier-en-ligne.mjs                 (yunma.fr)
 *   node outils/verifier-en-ligne.mjs https://essai…  (ailleurs)
 *
 * Tout ce que le dépôt sait faire de travers tient en un mot : un dossier
 * déposé à moitié. Les contrôles du dépôt lisent le dossier construit, jamais
 * le serveur ; ils ne peuvent donc rien dire d'un site dont la moitié des
 * pages vient d'une construction et l'autre moitié d'une autre.
 *
 * C'est arrivé : les trois pages d'accueil et tout le journal — vingt-et-une
 * pages — ont été déposées depuis une construction faite sans les
 * identifiants de la boutique. Sur ces pages-là, le panier ne se croyait pas
 * relié à Shopify et montrait le panier de démonstration, vide. On mettait un
 * café dans son panier, on passait par l'accueil, et le panier semblait
 * s'être vidé — il était intact, mais l'accueil était aveugle.
 *
 * Ce contrôle relit donc chaque page du plan du site là où les visiteurs
 * arrivent, et vérifie que toutes portent la même boutique. Il regarde aussi
 * que les deux expériences répondent et que le carnet d'adresses est en place.
 *
 * Il ne lit que des pages publiques : aucun secret, rien à configurer.
 */
const BASE = (process.argv[2] ?? process.env.SITE_URL ?? 'https://yunma.fr').replace(/\/$/, '');

let ok = 0;
const echecs = [];
const check = (nom, vrai, detail = '') => {
  if (vrai) {
    ok++;
    console.log(`  ok    ${nom}${detail ? ' — ' + detail : ''}`);
  } else {
    echecs.push(nom);
    console.log(`  ÉCHEC ${nom}${detail ? '\n        ' + detail : ''}`);
  }
};
const titre = (t) => console.log(`\n— ${t}`);

/* Une requête qui n'aboutit pas n'est pas une page absente : sur une grande
   page, une coupure arrive. On redemande deux fois avant de conclure, sinon
   ce contrôle annoncerait des pages manquantes qui ne manquent pas. */
const prendre = async (chemin, options = {}) => {
  let dernier;
  for (let essai = 0; essai < 3; essai++) {
    if (essai) await new Promise((r) => setTimeout(r, 1500));
    try {
      return await fetch(BASE + chemin, { redirect: 'follow', ...options });
    } catch (e) {
      dernier = String(e);
    }
  }
  return { ok: false, status: 0, text: async () => '', erreur: dernier };
};

console.log(`Le site en ligne : ${BASE}`);

/* ------------------------------------------------------------------ le plan */
titre('Le plan du site répond');
const planIndex = await prendre('/sitemap-index.xml');
check('sitemap-index.xml est servi', planIndex.status === 200, `code ${planIndex.status}`);
const plans = [...(await planIndex.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check('il désigne au moins un plan', plans.length > 0, `${plans.length} plan(s)`);

const adresses = [];
for (const p of plans) {
  const r = await prendre(new URL(p).pathname);
  adresses.push(...[...(await r.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
}
check('le plan recense des pages', adresses.length > 0, `${adresses.length} adresses`);

/* ------------------------------------------------------------- les pages */
titre(`Chaque page est servie, et toutes portent la même boutique`);
const manquantes = [];
const vides = [];
const domaines = new Set();
for (const u of adresses) {
  const chemin = new URL(u).pathname;
  const r = await prendre(chemin);
  if (r.status !== 200) {
    manquantes.push(`${chemin} (code ${r.status})`);
    continue;
  }
  const html = await r.text();
  /* Le panier inscrit la boutique dans la page. Une page qui n'en porte pas
     n'a pas de panier du tout — une expérience autonome, par exemple — et
     n'a rien à déclarer ici. */
  const trouves = [...new Set([...html.matchAll(/"domain":"([^"]*)"/g)].map((m) => m[1]))];
  if (trouves.length === 0) continue;
  if (trouves.every((t) => t === '')) vides.push(chemin);
  else for (const t of trouves) if (t) domaines.add(t);
}
check('aucune page manquante', manquantes.length === 0, manquantes.slice(0, 10).join('\n        '));
check(
  'aucune page ne se croit sans boutique',
  vides.length === 0,
  vides.length
    ? `${vides.length} pages montrent un panier vide quoi qu'on y mette :\n        ` +
        vides.slice(0, 25).join('\n        ')
    : '',
);
check('une seule boutique pour tout le site', domaines.size === 1, [...domaines].join(', ') || 'aucune');

/* --------------------------------------------- ce qui ne figure pas au plan */
titre('Les expériences et le carnet d’adresses');
for (const [chemin, quoi] of [
  ['/wishes/', 'l’arbre à souhaits'],
  ['/arabica/', 'l’atlas des variétés'],
  ['/jeu/', 'le jeu'],
  ['/carte/', 'la carte'],
]) {
  const r = await prendre(chemin);
  check(`${quoi} répond`, r.status === 200, `${chemin} — code ${r.status}`);
}

/* Le carnet refuse une simple visite : c'est sa façon de dire qu'il est là et
   qu'il n'est pas une page. Une réponse 404 signifie qu'il n'a pas été
   déposé ; du HTML, que PHP ne s'exécute pas. */
const carnet = await prendre('/invitation.php');
check(
  'le carnet d’adresses du voyage est en place',
  carnet.status === 405,
  `/invitation.php — code ${carnet.status}` +
    (carnet.status === 404 ? ' : le fichier n’a pas été déposé' : '') +
    (carnet.status === 200 ? ' : PHP ne s’exécute pas sur cet hébergement' : ''),
);

console.log(`\n${ok} vérifications passées, ${echecs.length} en échec`);
for (const e of echecs) console.log(`  - ${e}`);
process.exit(echecs.length ? 1 : 0);
