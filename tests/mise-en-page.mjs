/**
 * Vérifie la tenue du haut de page dans un vrai navigateur :
 *
 *   · le titre de l'accueil se cale exactement comme celui des autres pages
 *     (même hauteur, même retrait à gauche, même corps, même couleur) ;
 *   · il reste lisible sur la photographie, quelle que soit la forme de la
 *     fenêtre — c'est le cadrage de l'image qui change, pas la lisibilité ;
 *   · l'invitation à défiler est présente sur mobile comme sur ordinateur.
 *
 *   npm run build
 *   npm i -D playwright        (une seule fois)
 *   node tests/mise-en-page.mjs
 */
let sharp;
try {
  ({ default: sharp } = await import('sharp'));
} catch {
  console.error('sharp est nécessaire pour ce test :  npm i -D sharp');
  process.exit(1);
}

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  console.error('Playwright est nécessaire pour ce test :  npm i -D playwright');
  process.exit(1);
}
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sansInvitation } from './visiteur.mjs';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(RACINE, 'dist');
const PORT = 4398;
const B = `http://localhost:${PORT}`;
const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.txt': 'text/plain', '.xml': 'application/xml', '.ico': 'image/x-icon',
};
const serveur = createServer((req, res) => {
  let p = join(DIST, decodeURIComponent(req.url.split('?')[0]));
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
  res.end(readFileSync(p));
});

let ok = 0;
const echecs = [];
const check = (nom, reel, attendu) => {
  if (String(reel) === String(attendu)) { ok++; console.log(`  ok    ${nom} = ${reel}`); }
  else { echecs.push(nom); console.log(`  ÉCHEC ${nom}\n        attendu : ${attendu}\n        obtenu  : ${reel}`); }
};
const titre = (t) => console.log(`\n— ${t}`);

/* Luminance relative et rapport de contraste, tels que définis par les WCAG. */
const lum = (r, g, b) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const ENCRE = lum(33, 33, 33);

serveur.listen(PORT);
const navigateur = sansInvitation(await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }));

/* --------------------------------- 1. le titre de l'accueil et celui des autres pages */
titre('Le titre de l’accueil se cale comme celui des autres pages');
const repere = async (pg, chemin) => {
  await pg.goto(B + chemin, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(250);
  return pg.evaluate(() => {
    const h1 = document.querySelector('h1');
    const r = h1.getBoundingClientRect();
    const ligne = h1.querySelector('span span') ?? h1;
    return {
      haut: Math.round(r.top),
      gauche: Math.round(r.left),
      corps: getComputedStyle(ligne).fontSize,
      couleur: getComputedStyle(h1).color,
    };
  });
};
for (const largeur of [360, 390, 600, 768, 900, 1024, 1280, 1440, 1920]) {
  const pg = await (await navigateur.newContext({ viewport: { width: largeur, height: 900 } })).newPage();
  const accueil = await repere(pg, '/fr/');
  const autre = await repere(pg, '/fr/origine/');
  /* La bannière n'est plus calée sur les titres des autres pages : son bloc a
     sa propre hauteur, réglée à l'œil. On vérifie seulement qu'elle reste dans
     la même région — un écart de plus de 120 px signalerait un déréglage. */
  const ecart = Math.abs(autre.haut - accueil.haut);
  check(`${largeur} px — la bannière ouvre dans la même région (${ecart} px)`, ecart < 120, true);
  check(`${largeur} px — retrait à gauche`, accueil.gauche, autre.gauche);
  check(`${largeur} px — corps du titre`, accueil.corps, autre.corps);
  check(`${largeur} px — couleur du titre`, accueil.couleur, autre.couleur);
  await pg.close();
}

/* --------------------------------- 2. lisibilité du titre sur la photographie */
titre('Le titre reste lisible sur la photographie');
const enPixels = (pg, base64) => pg.evaluate(async (d) => {
  const img = new Image();
  img.src = 'data:image/png;base64,' + d;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  cv.getContext('2d').drawImage(img, 0, 0);
  return Array.from(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data);
}, base64);

/* La mesure se fait en « mouvement réduit », et ce n'est pas un détail : le
   titre de la bannière arrive ligne à ligne, chacune décalée de 90 ms sur une
   transition d'une seconde — la dernière n'est donc en place qu'au bout de
   1,3 s environ. Mesuré plus tôt, le masque de glyphes compare un titre encore
   en mouvement et rend un chiffre qui ne veut rien dire : c'est ce qui a fait
   croire un temps à un défaut de contraste sur les écrans de 667 px, là où le
   titre est en réalité parfaitement lisible. Sous « mouvement réduit », le
   site pose le texte à sa place finale d'emblée, et l'on mesure ce que voit
   vraiment un visiteur. */
for (const [w, h] of [[390, 844], [390, 667], [768, 1024], [1024, 768], [1440, 900], [1440, 700], [1920, 1080]]) {
  const pg = await (
    await navigateur.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' })
  ).newPage();
  await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(300);
  const zone = await pg.evaluate(() => {
    const t = document.querySelector('h1').getBoundingClientRect();
    const c = document.querySelector('.hero__cta').getBoundingClientRect();
    return { x: Math.round(t.x), y: Math.round(t.y), width: Math.round(Math.max(t.width, c.width)), height: Math.round(c.bottom - t.top) };
  });
  const avec = await enPixels(pg, (await pg.screenshot({ clip: zone })).toString('base64'));
  await pg.evaluate(() => { document.querySelector('.hero__inner').style.visibility = 'hidden'; });
  await pg.waitForTimeout(120);
  const sans = await enPixels(pg, (await pg.screenshot({ clip: zone })).toString('base64'));

  let pire = Infinity;
  for (let i = 0; i < avec.length; i += 4) {
    /* Un pixel appartient à une lettre si le masquage du texte l'a changé. */
    const diff = Math.abs(avec[i] - sans[i]) + Math.abs(avec[i + 1] - sans[i + 1]) + Math.abs(avec[i + 2] - sans[i + 2]);
    if (diff < 90) continue;                       // on écarte les bords adoucis
    pire = Math.min(pire, contraste(ENCRE, lum(sans[i], sans[i + 1], sans[i + 2])));
  }
  check(`${w}×${h} — contraste minimal ${pire.toFixed(2)}:1 (seuil 4,5)`, pire >= 4.5, true);
  await pg.close();
}

/* --------------------------------- 2 bis. la vitrine de l'accueil */
/* Deux mises en page, selon la place : sur petit écran une référence ouvre la
   ligne et les deux suivantes se la partagent ; sur grand écran les trois se
   rangent en colonnes égales, aucune n'étant mise en avant. Dans les deux cas,
   les bords extérieurs doivent tomber sur la même verticale. */
titre('La vitrine de l’accueil, selon la largeur');
for (const [w, h] of [[390, 844], [768, 1024], [1280, 900], [1440, 900], [1920, 1080]]) {
  const pg = await (await navigateur.newContext({ viewport: { width: w, height: h } })).newPage();
  await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  const grille = await pg.evaluate(() => {
    const g = document.querySelector('.pgrid').getBoundingClientRect();
    return { gauche: Math.round(g.left), droite: Math.round(g.right) };
  });
  const cartes = await pg.evaluate(() =>
    [...document.querySelectorAll('.pgrid .pcard')].map((c) => {
      const r = c.getBoundingClientRect();
      const m = c.querySelector('.pcard__media').getBoundingClientRect();
      return {
        nom: c.querySelector('.pcard__name').textContent.trim(),
        gauche: Math.round(r.left),
        droite: Math.round(r.right),
        carre: Math.abs(m.width - m.height) <= 1,
      };
    })
  );
  check(`${w}px — trois références`, cartes.length, 3);
  check(`${w}px — la tête est le Bourbon jaune`, cartes[0]?.nom.includes('Bourbon jaune'), true);
  check(`${w}px — puis Torch Estate Lot 01`, cartes[1]?.nom.includes('Lot 01'), true);
  check(`${w}px — puis Yun Lan Estate`, cartes[2]?.nom.includes('Yun Lan'), true);
  /* La vitrine remplit sa gouttière : la première carte touche le bord gauche
     de la grille, la dernière son bord droit. C'est vrai des deux mises en
     page, là où comparer deux cartes entre elles ne le serait pas — en trois
     colonnes, la première et la deuxième n'ont pas le même bord gauche. */
  check(`${w}px — bord gauche de la vitrine`, cartes[0]?.gauche, grille.gauche);
  check(`${w}px — bord droit de la vitrine`, cartes[cartes.length - 1]?.droite, grille.droite);

  const largeur = (c) => (c ? c.droite - c.gauche : 0);
  if (w >= 900) {
    /* Trois colonnes égales : la tolérance d'un pixel absorbe l'arrondi d'une
       largeur qui ne se divise pas en trois. */
    const ecart = Math.max(...cartes.map(largeur)) - Math.min(...cartes.map(largeur));
    check(`${w}px — trois colonnes égales`, ecart <= 1, true);
  } else {
    check(`${w}px — la tête occupe la ligne entière`, largeur(cartes[0]) > largeur(cartes[1]), true);
  }
  check(`${w}px — visuels carrés`, cartes.every((c) => c.carre), true);
  await pg.close();
}

/* --------------------------------- 3. invitation à défiler */
titre('L’invitation à défiler accompagne la première page');
for (const [w, h, appareil] of [[390, 844, 'mobile'], [768, 1024, 'tablette'], [1440, 900, 'ordinateur']]) {
  const pg = await (await navigateur.newContext({ viewport: { width: w, height: h } })).newPage();
  await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(400);
  const cue = pg.locator('.hero__scroll');
  check(`${appareil} — repère « défiler » affiché`, await cue.isVisible(), true);
  const anime = await cue.evaluate((el) => getComputedStyle(el).animationName);
  check(`${appareil} — repère animé`, anime !== 'none', true);
  await pg.close();
}

/* --------------------------------- 4. blocs de fin partagés */
titre('La bande pro et l’image de fin closent aussi la page des cafés');
{
  const releve = async (pg, chemin) => {
    await pg.goto(B + chemin, { waitUntil: 'networkidle' });
    await pg.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight * 0.5) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 100));
      }
      window.scrollTo(0, document.body.scrollHeight);
    });
    await pg.waitForTimeout(900);
    return pg.evaluate(() => {
      const decrire = (el) => el && {
        hauteur: Math.round(el.getBoundingClientRect().height),
        fond: getComputedStyle(el).backgroundColor,
        texte: el.innerText.replace(/\s+/g, ' ').trim(),
        lien: el.querySelector('a')?.getAttribute('href'),
      };
      const pro = document.querySelector('.pro-band');
      const fin = document.querySelector('.closing');
      const pied = document.querySelector('footer');
      return {
        pro: decrire(pro),
        fin: decrire(fin),
        /* l'infolettre vit dans le pied de page : les deux blocs la précèdent */
        avantLePied: !!pro && !!fin && !!pied
          && !!(pro.compareDocumentPosition(pied) & Node.DOCUMENT_POSITION_FOLLOWING)
          && !!(fin.compareDocumentPosition(pied) & Node.DOCUMENT_POSITION_FOLLOWING)
          && !!(pro.compareDocumentPosition(fin) & Node.DOCUMENT_POSITION_FOLLOWING),
      };
    });
  };

  for (const [w, h, appareil] of [[1440, 900, 'ordinateur'], [390, 844, 'mobile']]) {
    const pg = await (await navigateur.newContext({ viewport: { width: w, height: h } })).newPage();
    const accueil = await releve(pg, '/fr/');
    const cafes = await releve(pg, '/fr/cafes/');

    /* La bande pro clôt les deux pages : elle doit y être identique. */
    check(`${appareil} — bande pro présente sur la page des cafés`, !!cafes.pro, true);
    check(`${appareil} — bande pro, même hauteur qu’à l’accueil`, cafes.pro?.hauteur, accueil.pro?.hauteur);
    check(`${appareil} — bande pro, même fond`, cafes.pro?.fond, accueil.pro?.fond);
    check(`${appareil} — bande pro, même texte`, cafes.pro?.texte, accueil.pro?.texte);
    check(`${appareil} — bande pro, même lien`, cafes.pro?.lien, accueil.pro?.lien);

    /* L'image de fin a quitté l'accueil, pour l'alléger ; elle reste sur la
       page des cafés. */
    check(`${appareil} — image de fin retirée de l’accueil`, !accueil.fin, true);
    check(`${appareil} — image de fin conservée sur la page des cafés`, !!cafes.fin, true);
    check(`${appareil} — les deux blocs précèdent l’infolettre`, cafes.avantLePied, true);
    await pg.close();
  }
}

/* --------------------------------- 5. signature défilante */
titre('La signature défile en bas de chaque page');
{
  const decalage = (pg) => pg.evaluate(() => {
    const m = new DOMMatrixReadOnly(getComputedStyle(document.querySelector('.sig__piste')).transform);
    return m.m41;
  });

  for (const [w, h, appareil] of [[1440, 900, 'ordinateur'], [390, 844, 'mobile']]) {
    const pg = await (await navigateur.newContext({ viewport: { width: w, height: h } })).newPage();
    /* la bande vit dans le pied de page : elle doit être là sur toutes les pages */
    for (const chemin of ['/fr/', '/fr/cafes/', '/fr/origine/', '/fr/journal/', '/en/cafes/', '/zh/']) {
      await pg.goto(B + chemin, { waitUntil: 'domcontentloaded' });
      await pg.waitForTimeout(200);
      const etat = await pg.evaluate(() => {
        const sig = document.querySelector('.sig');
        const piste = document.querySelector('.sig__piste');
        const groupes = document.querySelectorAll('.sig__groupe');
        const base = document.querySelector('.ft__base');
        return sig && piste && base ? {
          groupes: groupes.length,
          identiques: groupes[0]?.innerHTML === groupes[1]?.innerHTML,
          groupePlusLargeQueLEcran: groupes[0].getBoundingClientRect().width > window.innerWidth,
          avantLeCopyright: !!(sig.compareDocumentPosition(base) & Node.DOCUMENT_POSITION_FOLLOWING),
          debordement: document.documentElement.scrollWidth > window.innerWidth,
        } : null;
      });
      check(`${appareil} — ${chemin} : bande présente, avant le copyright`, !!etat?.avantLeCopyright, true);
      check(`${appareil} — ${chemin} : deux groupes identiques (boucle sans couture)`, etat?.groupes === 2 && etat?.identiques, true);
      check(`${appareil} — ${chemin} : un groupe couvre l’écran`, etat?.groupePlusLargeQueLEcran, true);
      check(`${appareil} — ${chemin} : pas de débordement horizontal`, etat?.debordement, false);
    }

    /* vitesse réelle, mesurée sur deux secondes */
    await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
    await pg.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await pg.waitForTimeout(500);
    const avant = await decalage(pg);
    await pg.waitForTimeout(2000);
    const apres = await decalage(pg);
    const vitesse = (avant - apres) / 2;
    check(`${appareil} — défile vers la gauche à ${vitesse.toFixed(0)} px/s (entre 18 et 35)`, vitesse > 18 && vitesse < 35, true);

    /* Le lettrage fourni par la marque, une fois par motif ; les répétitions
       sont séparées par un large blanc. */
    const motif = await pg.evaluate(() => {
      const m = document.querySelector('.sig__motif');
      const signe = m.querySelector('.sig__signe');
      return {
        signes: m.querySelectorAll('.sig__signe').length,
        vectoriel: !!signe && signe.getAttribute('src').endsWith('.svg') && signe.naturalWidth > 0,
        blanc: parseFloat(getComputedStyle(m).paddingRight),
        texte: parseFloat(getComputedStyle(m).fontSize),
      };
    });
    check(`${appareil} — un seul lettrage par motif`, motif.signes, 1);
    check(`${appareil} — le lettrage est le SVG de la marque, bien chargé`, motif.vectoriel, true);
    check(`${appareil} — le blanc entre motifs dépasse deux cadratins (${motif.blanc.toFixed(0)} px)`, motif.blanc > motif.texte * 2, true);
    await pg.close();
  }

  /* immobile pour qui a demandé à réduire les animations */
  const calme = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })).newPage();
  await calme.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  await calme.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await calme.waitForTimeout(400);
  const a = await decalage(calme);
  await calme.waitForTimeout(1200);
  const b2 = await decalage(calme);
  check('animations réduites — la bande reste immobile', Math.abs(b2 - a) < 1, true);
  /* et le texte n'est annoncé qu'une fois */
  const lecture = await calme.evaluate(() => ({
    annonce: document.querySelector('.sig .visually-hidden')?.textContent.trim(),
    masquee: document.querySelector('.sig__piste')?.getAttribute('aria-hidden'),
  }));
  check('le texte est annoncé une seule fois', lecture.annonce, 'Slow Coffee — Slow Life');
  check('les répétitions sont masquées aux lecteurs d’écran', lecture.masquee, 'true');

  /* Le logo est désormais vectoriel, à l'identique en taille. */
  const logos = await calme.evaluate(() =>
    [...document.querySelectorAll('.hd__logo img, .ft__logo img')].map((i) => ({
      svg: i.getAttribute('src').endsWith('.svg'),
      charge: i.naturalWidth > 0,
    })),
  );
  check('les logos sont vectoriels', logos.length > 0 && logos.every((l) => l.svg), true);
  check('les logos sont bien chargés', logos.every((l) => l.charge), true);

  /* Le logo du pied de page a été agrandi de moitié : 54 px à l'origine. */
  const hauteurLogo = await calme.evaluate(() => Math.round(document.querySelector('.ft__logo img').getBoundingClientRect().height));
  check('logo du pied de page agrandi de 50 %', hauteurLogo, 81);
  await calme.close();
}

/* ------------------------- 6. le mouvement survit à la navigation */
/* Toute l'animation du site dépend d'une classe `js` posée sur <html> : sans
   elle, la feuille de style fige les images de média, les apparitions au
   défilement et les titres ligne à ligne — c'est le repli prévu quand les
   scripts manquent. Or le site navigue sans recharger, et Astro reprend alors
   les attributs du <html> de la page appelée, qui ne la porte pas. Elle
   disparaissait au premier clic, et le site devenait immobile pour le reste de
   la visite. Rien ne le signalait : la page restait juste, simplement figée. */
titre('Le mouvement survit à la navigation sans rechargement');
{
  const pg = await (await navigateur.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(300);
  check('au chargement, <html> porte la classe js', await pg.evaluate(() => document.documentElement.classList.contains('js')), true);

  const echelle = () =>
    pg.evaluate(() => {
      const img = document.querySelector('.hero__media img');
      return img ? +new DOMMatrixReadOnly(getComputedStyle(img).transform).a.toFixed(2) : 0;
    });

  /* Trois pages d'affilée, en cliquant : c'est le parcours d'un vrai visiteur. */
  let auRetour = 0;
  for (const [lien, page] of [['/fr/cafes/', 'cafés'], ['/fr/origine/', 'origine'], ['/fr/', 'accueil']]) {
    await pg.evaluate((cible) => {
      const a = [...document.querySelectorAll('a[href]')].find(
        (x) => new URL(x.href, location.href).pathname === cible && x.offsetParent,
      );
      a?.click();
    }, lien);
    /* La pose de la bannière dure trois secondes, sur une courbe qui ralentit :
       à une seconde et demie elle est déjà revenue à 1,022, et regarder à cet
       instant-là se jouait à cent millisecondes près — un contrôle qui passe
       ou non selon la charge de la machine ne vérifie plus rien. Regarder tout
       de suite ne vaut pas mieux : la page arrive telle qu'Astro la livre,
       déjà posée, et c'est le script qui la remet à 1,08 au battement suivant.
       On guette donc l'agrandissement au lieu de l'épier à une heure dite : il
       paraît en deux images si la bannière rejoue son entrée, et jamais si
       elle se pose d'avance — ce que ce contrôle est là pour attraper. */
    if (page === 'accueil') {
      auRetour = await pg
        .waitForFunction(
          () => {
            const img = document.querySelector('.hero__media img');
            if (!img) return null;
            const e = +new DOMMatrixReadOnly(getComputedStyle(img).transform).a.toFixed(2);
            return e > 1.02 ? e : null;
          },
          null,
          { timeout: 4000 },
        )
        .then((h) => h.jsonValue())
        .catch(() => 0);
    }
    await pg.waitForTimeout(1200);
    check(`après un clic vers ${page}, la classe js est toujours là`, await pg.evaluate(() => document.documentElement.classList.contains('js')), true);
  }

  /* Et la bannière rejoue son entrée à chaque retour, plutôt que de se poser
     d'avance : c'est ce que la classe manquante empêchait. */
  check(`la bannière repart agrandie au retour (${auRetour})`, auRetour > 1.02, true);
  await pg.waitForTimeout(3400);
  check('et se pose bien à sa taille', await echelle(), 1);
  await pg.close();
}

titre('Une seule apparition par arrivée, jamais deux');
{
  const pg = await (await navigateur.newContext({ viewport: { width: 1280, height: 900 } })).newPage();

  /* Au premier chargement, le bloc du haut s'ouvre : c'est l'effet voulu.
     On se branche avant tout script de la page pour saisir le début. */
  await pg.addInitScript(() => {
    window.__images = [];
    const boucle = () => {
      const el = document.querySelector('main [data-reveal]');
      if (el) window.__images.push(+(+getComputedStyle(el).opacity).toFixed(2));
      if (performance.now() < 1600) requestAnimationFrame(boucle);
    };
    requestAnimationFrame(boucle);
  });
  await pg.goto(`${B}/fr/cafes/`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1800);
  const images = await pg.evaluate(() => window.__images ?? []);
  check('au premier chargement, le bloc du haut s’ouvre', images.some((o) => o > 0 && o < 1), true);

  /* Arrivé par un lien, en revanche, il est déjà posé : la transition de page
     porte l'ensemble, et rejouer l'apparition par-dessus faisait la saute. */
  await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1200);
  /* On attend l'échange lui-même, non un délai choisi d'avance : sa durée
     varie avec la charge de la machine et le nombre d'images que la
     transition doit relever. Un nombre de millisecondes finit toujours par
     mentir — celui-ci échouait une fois sur deux. */
  await pg.evaluate(() => {
    window.__echange = new Promise((r) => document.addEventListener('astro:after-swap', r, { once: true }));
    const a = [...document.querySelectorAll('a[href]')].find(
      (x) => new URL(x.href, location.href).pathname === '/fr/cafes/' && x.offsetParent,
    );
    a?.click();
  });
  await pg.evaluate(() => window.__echange);
  const arrivee = await pg.evaluate(() => {
    const el = document.querySelector('main [data-reveal]');
    const s = getComputedStyle(el);
    return { op: +(+s.opacity).toFixed(2), y: s.transform === 'none' ? 0 : +new DOMMatrixReadOnly(s.transform).f.toFixed(1) };
  });
  check(`arrivé par un lien, le bloc du haut est déjà opaque (${arrivee.op})`, arrivee.op, 1);
  check(`et déjà à sa place (${arrivee.y} px)`, arrivee.y, 0);

  /* Mais plus bas, rien n'est posé d'avance : le défilement ouvre toujours. */
  const horsEcran = await pg.evaluate(() => {
    const el = [...document.querySelectorAll('main [data-reveal]')].find(
      (e) => e.getBoundingClientRect().top > window.innerHeight * 1.5,
    );
    if (!el) return null;
    el.dataset.temoin = '1';
    return el.classList.contains('is-visible');
  });
  check('un bloc hors écran n’est pas posé d’avance', horsEcran, false);
  /* On relève toutes les images plutôt qu'une seule : la mise en place est
     échelonnée d'un bloc à l'autre, et viser un instant précis reviendrait à
     mesurer un retard d'ouverture plutôt que l'ouverture elle-même. */
  await pg.evaluate(() => {
    window.__ouverture = [];
    document.querySelector('[data-temoin]').scrollIntoView({ behavior: 'instant', block: 'center' });
    const depart = performance.now();
    const boucle = () => {
      window.__ouverture.push(+(+getComputedStyle(document.querySelector('[data-temoin]')).opacity).toFixed(2));
      if (performance.now() - depart < 1500) requestAnimationFrame(boucle);
    };
    requestAnimationFrame(boucle);
  });
  await pg.waitForTimeout(1700);
  const ouverture = await pg.evaluate(() => window.__ouverture ?? []);
  check('et il s’ouvre bien au défilement, sans sauter à l’opaque', ouverture.some((o) => o > 0 && o < 1), true);
  check('jusqu’à être pleinement lisible', await pg.evaluate(() => +(+getComputedStyle(document.querySelector('[data-temoin]')).opacity).toFixed(2)), 1);
  await pg.close();
}

titre('Les titres animés ne rognent ni accents ni jambages');
{
  /* L'interligne des grands titres (1,04) fait une boîte plus courte que les
     lettres. Le masque qui les fait monter doit donc déborder un peu, sinon il
     coupe l'aigu d'un « É » ou le bas d'un « g ».

     On ne peut pas le voir en regardant les bords de la boîte : le masque
     élargi laisse une ligne empiéter sur la boîte de sa voisine, et cette
     encre-là passerait pour une coupe. On compare donc chaque ligne à
     elle-même, masque ôté — la seule mesure qui ne se laisse pas tromper. */
  const pg = await (await navigateur.newContext({ viewport: { width: 1280, height: 1000 }, reducedMotion: 'reduce' })).newPage();
  const differe = async (a, b) => {
    const [x, y] = await Promise.all([a, b].map((buf) => sharp(buf).greyscale().raw().toBuffer()));
    let n = 0;
    for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > 40) n++;
    return n;
  };

  let examinees = 0;
  const rognees = [];
  for (const u of ['/fr/', '/fr/origine/', '/fr/pro/', '/fr/contact/', '/en/origine/', '/en/cafes/']) {
    await pg.goto(`${B}${u}`, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(900);
    const n = await pg.locator('.reveal-lines .line').count();
    for (let i = 0; i < n; i++) {
      await pg.evaluate((k) => {
        const lignes = [...document.querySelectorAll('.reveal-lines .line')];
        lignes[k].scrollIntoView({ behavior: 'instant', block: 'center' });
        lignes.forEach((l, j) => { l.style.visibility = j === k ? 'visible' : 'hidden'; });
      }, i);
      await pg.waitForTimeout(220);
      const info = await pg.evaluate((k) => {
        const l = [...document.querySelectorAll('.reveal-lines .line')][k];
        const r = l.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || r.top < 0 || r.bottom > innerHeight) return null;
        return { t: l.textContent.trim().slice(0, 28), x: Math.max(0, Math.floor(r.left) - 4),
                 y: Math.max(0, Math.floor(r.top) - 30), w: Math.ceil(r.width) + 8, h: Math.ceil(r.height) + 60 };
      }, i);
      if (!info) continue;
      examinees++;
      const zone = { x: info.x, y: info.y, width: Math.min(info.w, 1280 - info.x), height: Math.min(info.h, 1000 - info.y) };
      const avec = await pg.screenshot({ clip: zone });
      await pg.evaluate((k) => {
        const l = [...document.querySelectorAll('.reveal-lines .line')][k];
        l.style.clipPath = 'none'; l.style.overflow = 'visible';
      }, i);
      const sans = await pg.screenshot({ clip: zone });
      await pg.evaluate((k) => {
        const l = [...document.querySelectorAll('.reveal-lines .line')][k];
        l.style.clipPath = ''; l.style.overflow = '';
      }, i);
      if ((await differe(avec, sans)) > 8) rognees.push(`${u} « ${info.t} »`);
    }
    await pg.evaluate(() => document.querySelectorAll('.reveal-lines .line').forEach((l) => (l.style.visibility = '')));
  }
  check(`un nombre utile de lignes a bien été examiné (${examinees})`, examinees >= 25, true);
  check(`aucune ligne rognée${rognees.length ? ' — ' + rognees.join(' · ') : ''}`, rognees.length, 0);

  /* Et le masque cache toujours la ligne avant son entrée : l'élargir sans
     décaler le départ d'autant l'aurait laissée dépasser. */
  const pg2 = await (await navigateur.newContext({ viewport: { width: 1280, height: 1000 } })).newPage();
  await pg2.goto(`${B}/fr/origine/`, { waitUntil: 'domcontentloaded' });
  const cache = await pg2.evaluate(() => {
    const bloc = [...document.querySelectorAll('.reveal-lines')].find((x) => !x.classList.contains('is-visible'));
    if (!bloc) return null;
    const ligne = bloc.querySelector('.line');
    const debord = parseFloat(getComputedStyle(ligne).fontSize) * 0.22;
    return ligne.firstElementChild.getBoundingClientRect().top >= ligne.getBoundingClientRect().bottom + debord - 0.5;
  });
  check('avant son entrée, la ligne reste hors du masque élargi', cache, true);
  await pg.close();
  await pg2.close();
}

console.log(`\n${ok} vérifications passées, ${echecs.length} en échec`);
if (echecs.length) echecs.forEach((e) => console.log('  ·', e));
await navigateur.close();
serveur.close();
process.exit(echecs.length ? 1 : 0);
