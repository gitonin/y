/**
 * L'invitation — le panneau du voyage de janvier 2027.
 *
 *   npm run test:invitation
 *
 * Le panneau n'est plus une pile de cartes qu'on pousse du doigt : c'est un
 * bouton posé en bas de l'écran, qui s'ouvre en une feuille qu'on fait
 * défiler. L'épreuve suit donc le chemin du visiteur :
 *
 *   1. ce qui ne doit pas se voir — le dessin dort dans un `<template>`, et
 *      ni le visiteur ni les moteurs ne lisent le texte du voyage dans la
 *      page ;
 *   2. la première visite — la feuille s'ouvre d'elle-même, une fois, sur
 *      n'importe quelle page, et c'est le bouton qui prend le relais ;
 *   3. la feuille — ce qu'elle dit, dans quel ordre, et que la sortie reste
 *      sous le pouce quoi qu'on fasse défiler ;
 *   4. le bouton — il ouvre, il se range, et il revient la visite suivante ;
 *   5. avec un service d'enregistrement configuré — l'adresse part vraiment.
 */
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, statSync, rmSync } from 'node:fs';
import { join, extname, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 4413;
const CODE = 'yunnan2027';
const LANGUES = ['fr', 'en', 'zh'];
/* La chaîne WhatsApp existe : le bouton doit y mener, et non au leurre
   d'avant. Un lien de canal qui redevient une suite de zéros passerait
   inaperçu à l'œil, et personne ne suivrait le voyage. */
const CANAL = 'whatsapp.com/channel/0029VbAjkvW2f3EIddDYi81W';

let ok = 0;
const echecs = [];
const check = (nom, reel, attendu = true) => {
  if (reel === attendu) {
    ok++;
    console.log(`  ok    ${nom}`);
  } else {
    echecs.push(nom);
    console.log(`  ÉCHEC ${nom}\n        attendu : ${attendu}\n        obtenu  : ${reel}`);
  }
};
const titre = (t) => console.log(`\n— ${t}`);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.avif': 'image/avif',
};

const lire = (dist, ...parties) => {
  const p = join(RACINE, dist, ...parties, 'index.html');
  if (!existsSync(p)) throw new Error(`page absente : ${p}`);
  return readFileSync(p, 'utf8');
};

const textes = JSON.parse(readFileSync(join(RACINE, 'contenu', 'textes.json'), 'utf8')).site;
const contient = (html, texte) =>
  html.replace(/&#8217;|&rsquo;|&#39;/g, '’').includes(texte.replace(/'/g, '’'));

/** Le corps de la page, le `<template>` retiré : ce que le visiteur et les
    moteurs voient vraiment. */
const horsModele = (html) => html.replace(/<template[\s\S]*?<\/template>/g, '');

let serveur;
let dossierServi = 'dist';

try {
  /* ============ 1. Ce qui ne doit pas se voir ============ */
  titre('Sans ouvrir, le site est exactement celui d’avant');

  if (!existsSync(join(RACINE, 'dist'))) {
    console.error('dist/ est absent — lancez `npm run build` d’abord.');
    process.exit(1);
  }

  for (const lang of LANGUES) {
    const page = lire('dist', lang);
    const i = textes[lang].invitation;
    check(`${lang} — le panneau dort dans un template`, /<template[^>]*data-invitation/.test(page));
    check(
      `${lang} — le titre du voyage ne se lit pas dans la page`,
      contient(horsModele(page), i.titre),
      false
    );
    check(
      `${lang} — ni l’invitation à la dégustation, qui porte la demande`,
      contient(horsModele(page), i.degustation),
      false
    );
    /* Les photographies ne doivent pas non plus se charger chez un visiteur
       qui n'ouvre rien : dans un template, aucune image n'est demandée. */
    check(
      `${lang} — et aucune photographie de la feuille n’est chargée`,
      /<img[^>]*invit__photo/.test(horsModele(page)),
      false
    );
    /* Hors du template : c'est là qu'il ne doit rien y avoir. Le dessin est
       bien dans la page, mais dans le seul endroit qui ne compte pour
       personne — ni pour le visiteur, ni pour les moteurs. */
    check(
      `${lang} — aucune feuille n’est posée dans le corps`,
      /<div[^>]*class="invit"/.test(horsModele(page)),
      false
    );
    check(
      `${lang} — ni le bouton, que le script pose lui-même`,
      /class="invit-bouton"/.test(horsModele(page)),
      false
    );
    /* Le lien du canal, lui, se vérifie sur le texte livré : c'est la seule
       façon de voir qu'il n'est pas resté à son leurre. */
    check(`${lang} — le bouton WhatsApp mène à la vraie chaîne`, page.includes(CANAL));
  }

  /* Le panneau est sur toutes les pages : le bouton doit attendre partout, et
     un prospect qui arrive sur une fiche café doit le voir aussi. */
  check(
    'il est aussi sur les autres pages',
    /<template[^>]*data-invitation/.test(lire('dist', 'fr', 'origine'))
  );

  /* ============ 2. La première visite ============ */
  let chromium;
  try {
    ({ chromium } = await import('playwright'));
  } catch {
    console.log('\n(playwright absent : les essais au navigateur sont sautés)');
  }

  if (chromium) {
    const recues = [];
    serveur = createServer((req, res) => {
      if (req.url.startsWith('/stub-invitation')) {
        let corps = '';
        req.on('data', (c) => (corps += c));
        req.on('end', () => {
          try {
            recues.push(JSON.parse(corps));
          } catch {
            recues.push(corps);
          }
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('{"ok":true}');
        });
        return;
      }
      let p = join(RACINE, dossierServi, decodeURIComponent(req.url.split('?')[0]));
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
      if (!existsSync(p)) {
        res.writeHead(404);
        return res.end('404');
      }
      res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
      res.end(readFileSync(p));
    });
    await new Promise((r) => serveur.listen(PORT, r));

    const nav = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
    const base = `http://localhost:${PORT}`;
    /* L'écran d'un téléphone, puisque c'est là que presque tout le monde
       lira : une feuille qui ne défile pas sur un grand écran défile sur
       celui-là, et c'est le défilement qu'on éprouve ici. */
    const ECRAN = { width: 390, height: 664 };
    const ouvrir = async (ctx, chemin) => {
      const page = await ctx.newPage();
      const bruit = [];
      page.on('pageerror', (e) => bruit.push('' + e));
      page.on('console', (m) => {
        if (m.type() === 'error') bruit.push(m.text());
      });
      await page.goto(base + chemin, { waitUntil: 'networkidle' });
      return { page, bruit };
    };
    const contexte = (o = {}) => nav.newContext({ viewport: ECRAN, ...o });
    const visible = (page) => page.evaluate(() => !!document.querySelector('.invit'));
    const attendreBouton = (page) =>
      page.waitForSelector('.invit-bouton.is-open', { timeout: 8000 }).catch(() => {});
    /* La feuille ne disparaît pas au clic : elle se referme sur le bouton, et
       le navigateur a besoin de la demi-seconde du mouvement avant qu'on la
       retire de la page. On attend la fin du geste, pas son début. */
    const attendreFermeture = (page) =>
      page
        .waitForFunction(() => !document.querySelector('.invit'), null, { timeout: 3000 })
        .catch(() => {});

    /* L'invitation ne se mérite pas : elle s'ouvre pour tout le monde, une
       fois par appareil. Celui qui arrive par yunma.fr doit la voir comme
       celui qui vient du courriel — et comme il n'y a plus de marque à
       effacer dans l'adresse, le lien qu'on recopie reste entier. */
    titre('L’invitation s’ouvre pour tout le monde, une fois');
    {
      const ctx = await contexte();
      const { page, bruit } = await ouvrir(ctx, '/fr/');
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check('sans rien dans l’adresse, elle s’ouvre', await visible(page));
      check(
        'le corps est verrouillé derrière',
        await page.evaluate(() => document.body.classList.contains('is-locked'))
      );
      check(
        'l’adresse est restée entière',
        await page.evaluate(() => window.location.pathname + window.location.search),
        '/fr/'
      );

      /* Une fois vue, on ne la remontre pas : une invitation n'est pas un
         péage, et l'on revient sur un site pour y acheter du café. */
      await page.goto(`${base}/fr/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
      check('revenir ne la remontre pas', await visible(page), false);
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    /* Et sur n'importe quelle page, pas seulement l'accueil : celui qui
       arrive par un article du journal ou une fiche café est un visiteur
       comme un autre, et c'est le seul moment où l'on est sûr qu'il la
       voie. */
    titre('Sur n’importe quelle page, et une seule fois');
    for (const chemin of ['/fr/cafes/', '/fr/origine/', '/fr/journal/']) {
      const ctx = await contexte();
      const { page, bruit } = await ouvrir(ctx, chemin);
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check(`en arrivant sur ${chemin}, elle s’ouvre`, await visible(page));
      /* Une fois, et une seule : on revient, c'est le bouton qui attend. */
      await page.goto(`${base}${chemin}`, { waitUntil: 'networkidle' });
      await attendreBouton(page);
      check(`et ne se rouvre pas au retour sur ${chemin}`, await visible(page), false);
      check(
        'c’est le bouton qui prend le relais',
        await page.evaluate(() => !!document.querySelector('.invit-bouton.is-open'))
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    /* ============ 3. La feuille ============ */
    titre('Le lien du courriel ouvre la feuille');
    {
      const ctx = await contexte();
      const { page, bruit } = await ouvrir(ctx, `/fr/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      const i = textes.fr.invitation;
      check('la feuille est là', await visible(page));
      check(
        'elle porte le titre du voyage',
        await page.evaluate(() => document.querySelector('.invit__titre').textContent.trim()),
        i.titre
      );
      check(
        'et la phrase qui le résume',
        await page.evaluate(() => document.querySelector('.invit__texte').textContent.trim()),
        i.texte
      );

      /* L'ordre du dessin : on dit qui part, puis où et pourquoi, puis
         comment suivre, puis on montre une dégustation, puis on invite à y
         venir. Chaque pièce est à sa place, ou le propos se défait. */
      check(
        'le dessin suit l’ordre promis',
        await page.evaluate(() =>
          [...document.querySelector('.invit__corps').children]
            .map((e) => (e.classList.contains('invit__vue') ? 'photo' : 'bloc'))
            .join(' ')
        ),
        'photo bloc bloc photo bloc'
      );
      check(
        'deux photographies, pas une de plus',
        await page.evaluate(() => document.querySelectorAll('.invit__photo').length),
        2
      );
      /* La seconde est prise en hauteur : au format paysage, elle perdrait le
         visage et le filtre, c'est-à-dire tout son sujet. */
      check(
        'la seconde garde son cadre carré',
        await page.evaluate(() => {
          const p = document.querySelectorAll('.invit__photo')[1].getBoundingClientRect();
          return Math.abs(p.width / p.height - 1) < 0.03;
        })
      );
      /* Les deux titres pèsent autant : celui qui ouvre le voyage et celui
         qui invite à la dégustation. */
      check(
        'les deux titres ont le même corps',
        await page.evaluate(() => {
          const t = [...document.querySelectorAll('.invit__titre')].filter(
            (x) => x.offsetParent !== null
          );
          return t.length === 2 && getComputedStyle(t[0]).fontSize === getComputedStyle(t[1]).fontSize;
        })
      );
      /* Une photographie qui sort à deux mille pixels de haut pousse tout le
         propos hors de portée : la hauteur se règle sur le rapport d'image,
         et non sur l'attribut que pose Astro. */
      check(
        'et elles gardent leur rapport d’image',
        await page.evaluate(() => {
          const p = document.querySelector('.invit__photo');
          const r = p.getBoundingClientRect();
          return Math.abs(r.width / r.height - 4 / 3) < 0.05;
        })
      );

      /* La feuille défile : c'est tout l'objet du dessin. Et elle part du
         haut, sinon on ouvrirait sur le formulaire. */
      const feuille = () =>
        page.evaluate(() => {
          const f = document.querySelector('[data-invit-feuille]');
          return { haut: f.scrollTop, vue: f.clientHeight, total: f.scrollHeight };
        });
      const f0 = await feuille();
      check(`il y a de quoi défiler (${f0.total} pour ${f0.vue})`, f0.total > f0.vue + 100);
      check('et l’on commence par le début', f0.haut, 0);

      /* La sortie et le partage ne se perdent jamais : on descend tout en
         bas, ils sont encore sous le pouce. */
      await page.evaluate(() => {
        const f = document.querySelector('[data-invit-feuille]');
        f.scrollTop = f.scrollHeight;
      });
      await page.waitForTimeout(300);
      const f1 = await feuille();
      check(`on descend vraiment (${f1.haut})`, f1.haut > 100);
      /* La barre des deux ronds est pleine : le texte qui passe dessous
         s'arrête au bord au lieu de s'y dissoudre dans un dégradé. */
      check(
        'la coupure est nette sous les deux ronds',
        await page.evaluate(() => {
          const f = getComputedStyle(document.querySelector('.invit__outils'));
          return f.backgroundImage === 'none' && /rgb\(/.test(f.backgroundColor);
        })
      );
      check(
        'partage et sortie restent en haut de la feuille',
        await page.evaluate(() => {
          const f = document.querySelector('[data-invit-feuille]').getBoundingClientRect();
          const ronds = [...document.querySelectorAll('.invit__rond')];
          return (
            ronds.length === 2 &&
            ronds.every((r) => {
              const b = r.getBoundingClientRect();
              return b.width > 24 && b.top >= f.top - 1 && b.bottom <= f.top + 70;
            })
          );
        })
      );
      check(
        'et le formulaire est au bout, atteint',
        await page.evaluate(() => {
          const f = document.querySelector('[data-invit-feuille]').getBoundingClientRect();
          const c = document.querySelector('.invit__champ').getBoundingClientRect();
          return c.top > f.top && c.bottom < f.bottom + 1;
        })
      );

      /* La flèche dit qu'il y a la suite, et s'efface dès qu'on descend. */
      check(
        'une flèche annonce la suite, et s’efface quand on descend',
        await page.evaluate(() => Number(getComputedStyle(document.querySelector('.invit__suite')).opacity)),
        0
      );
      await page.evaluate(() => {
        const f = document.querySelector('[data-invit-feuille]');
        f.scrollTop = 0;
      });
      /* Elle revient avec le retard qu'elle a à l'ouverture : un quart de
         seconde de fondu, précédé d'un quart de seconde d'attente. */
      await page.waitForTimeout(900);
      check(
        'et elle revient quand on remonte',
        await page.evaluate(() => Number(getComputedStyle(document.querySelector('.invit__suite')).opacity)),
        1
      );

      /* Le lien qu'on partage ouvre le voyage chez celui qui le reçoit, et
         non la page d'accueil : c'est tout l'objet du partage. */
      check(
        'le lien de partage rouvre le voyage',
        await page.evaluate(() =>
          document.querySelector('template[data-invitation]').dataset.partageLien
        ),
        `https://yunma.fr/?invitation=${CODE}`
      );
      /* L'adresse est nettoyée : le prospect qui recopie le lien partage une
         adresse présentable, et un rechargement ne rouvre pas le panneau. */
      check(
        'la marque a quitté l’adresse',
        await page.evaluate(() => window.location.search),
        ''
      );
      check(
        'le passage est noté sur l’appareil',
        await page.evaluate(() => window.localStorage.getItem('yunma.invitation.yunnan2027')),
        '1'
      );
      check(
        'une seule adresse est demandée',
        await page.evaluate(() => document.querySelectorAll('.invit__champ').length),
        1
      );
      /* Le champ que seul un robot remplit : il ne doit croiser ni le doigt
         ni la tabulation. */
      check(
        'un piège attend les robots, hors du chemin',
        await page.evaluate(() => {
          const p = document.querySelector('.invit__form input[name="site"]');
          return !!p && p.tabIndex === -1 && p.getAttribute('aria-hidden') === 'true';
        })
      );
      /* Les deux canaux, côte à côte, au milieu de la feuille : c'est par là
         qu'on suit le voyage sans rien laisser de son adresse. */
      check(
        'les deux canaux sont là, côte à côte',
        await page.evaluate((canal) => {
          const a = [...document.querySelectorAll('.invit__canal')].filter(
            (x) => x.offsetParent !== null
          );
          if (a.length !== 2) return `${a.length} canal(aux)`;
          const [w, g] = a.map((x) => x.getBoundingClientRect());
          return (
            (a[0].getAttribute('href') || '').includes(canal) &&
            /instagram/.test(a[1].getAttribute('href') || '') &&
            Math.abs(w.top - g.top) < 2 &&
            w.right <= g.left + 1
          );
        }, CANAL)
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);

      titre('On en sort, et le bouton reprend la main');
      await page.keyboard.press('Escape');
      await attendreBouton(page);
      await attendreFermeture(page);
      check('échap la referme', await visible(page), false);
      check(
        'le corps est rendu',
        await page.evaluate(() => document.body.classList.contains('is-locked')),
        false
      );
      check(
        'et le bouton est revenu',
        await page.evaluate(() => !!document.querySelector('.invit-bouton.is-open'))
      );

      await page.goto(`${base}/fr/?invitation=${CODE}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      check('revenir par le même lien ne la remontre pas', await visible(page), false);

      /* « rejouer » existe pour l'essai : sans lui, on ne peut voir la
         feuille qu'une fois par appareil, ce qui rend toute vérification
         impossible. */
      await page.goto(`${base}/fr/?invitation=${CODE}&rejouer=1`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      check('« rejouer » la remontre pour l’essai', await visible(page));
      check(
        'et l’adresse est nettoyée là aussi',
        await page.evaluate(() => window.location.search),
        ''
      );

      const ferme = await page.evaluate(() => {
        const b = [...document.querySelectorAll('[data-invit-fermer]')].find(
          (x) => x.offsetParent !== null
        );
        if (b) b.click();
        return !!b;
      });
      check('le rond de sortie la referme', ferme);
      await attendreFermeture(page);
      check('et le site est là derrière', await visible(page), false);
      await ctx.close();
    }

    /* La racine du site renvoie vers la langue du visiteur. Ce renvoi
       mangeait la requête : yunma.fr/?invitation=… arrivait sur une page
       d'accueil nue, et le lien du courriel comme celui du partage — qui
       visent la racine — ne montraient rien du tout. */
    titre('Le lien qui vise la racine arrive à bon port');
    for (const [locale, attendu] of [
      ['fr-FR', '/fr/'],
      ['en-US', '/en/'],
    ]) {
      const ctx = await contexte({ locale });
      const { page, bruit } = await ouvrir(ctx, `/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check(`${locale} — le renvoi vers la langue garde la marque`, await visible(page));
      /* Et il envoie chacun dans sa langue : la feuille d'un visiteur
         anglophone doit s'ouvrir sur /en/, pas sur le français. */
      const chemin = await page.evaluate(() => window.location.pathname);
      check(`${locale} — on arrive sur ${attendu} (${chemin})`, chemin.endsWith(attendu));
      check(`${locale} — aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    /* ============ 4. Le bouton ============ */
    titre('Le bouton attend en bas, et c’est lui qui ouvre');
    {
      const ctx = await contexte();
      const { page, bruit } = await ouvrir(ctx, '/fr/');
      await page.waitForSelector('.invit.is-open', { timeout: 8000 });
      check(
        'tant que la feuille est ouverte, pas de bouton',
        await page.evaluate(() => !!document.querySelector('.invit-bouton')),
        false
      );
      await page.evaluate(() => document.querySelector('[data-invit-fermer]').click());
      await attendreBouton(page);
      await attendreFermeture(page);
      check(
        'refermée, le bouton paraît',
        await page.evaluate(() => !!document.querySelector('.invit-bouton.is-open'))
      );
      check(
        'il dit où il mène',
        await page.evaluate(() => document.querySelector('.invit-bouton__mot').textContent.trim()),
        textes.fr.invitation.bouton
      );
      /* Un bouton qu'on ne voit pas n'invite personne : il est en bas, à
         portée du pouce, et assez large pour qu'on le prenne pour un
         bouton. */
      check(
        'il est en bas de l’écran, à portée du pouce',
        await page.evaluate(() => {
          const b = document.querySelector('.invit-bouton').getBoundingClientRect();
          return b.height >= 40 && b.width >= 180 && window.innerHeight - b.bottom < 40;
        })
      );
      /* Les deux visages se reconnaissent à quarante points mieux qu'un
         paysage, et disent qui invite. */
      check(
        'et il montre qui invite',
        await page.evaluate(() => !!document.querySelector('.invit-bouton__vue'))
      );

      /* Et il rouvre le voyage, même si on l'a déjà vu. */
      await page.evaluate(() => document.querySelector('[data-invit-rouvrir]').click());
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check('il rouvre la feuille', await visible(page));
      /* La feuille sort du bouton : il s'efface le temps de la lecture, car
         c'est lui qu'on vient d'ouvrir. */
      await page.waitForTimeout(600);
      check(
        'et s’efface le temps de la lecture',
        await page.evaluate(() => !!document.querySelector('.invit-bouton')),
        false
      );
      await page.keyboard.press('Escape');
      await attendreBouton(page);
      await attendreFermeture(page);

      /* Sur une autre page, où la feuille ne s'ouvre pas d'elle-même, il est
         là d'emblée : c'est tout son objet. */
      await page.goto(`${base}/fr/cafes/`, { waitUntil: 'networkidle' });
      await attendreBouton(page);
      check(
        'sur les autres pages aussi',
        await page.evaluate(() => !!document.querySelector('.invit-bouton.is-open'))
      );

      /* Il n'a pas de croix, et c'est voulu : il est le seul chemin vers le
         voyage, et un chemin qui se referme sur un geste de trop n'en est pas
         un. Rien, dans le bouton, ne doit le faire disparaître. */
      check(
        'rien dans le bouton ne le fait disparaître',
        await page.evaluate(() => document.querySelectorAll('.invit-bouton button').length),
        1
      );
      await page.goto(`${base}/fr/origine/`, { waitUntil: 'networkidle' });
      await attendreBouton(page);
      check(
        'et il est encore là à la page suivante',
        await page.evaluate(() => !!document.querySelector('.invit-bouton.is-open'))
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    /* Le site navigue sans recharger : le routeur d'Astro remplace le corps
       de la page d'un lien à l'autre. Le bouton, que le script pose lui-même
       dans ce corps, part donc avec lui à chaque clic — et il doit revenir.
       Il n'en revenait pas : il suffisait de cliquer sur le logo pour perdre
       le voyage jusqu'au prochain vrai rechargement. C'est le seul essai qui
       le dit, parce que lui seul navigue comme un visiteur, en cliquant. */
    titre('On navigue en cliquant, le bouton suit partout');
    {
      const ctx = await contexte();
      const { page, bruit } = await ouvrir(ctx, '/fr/origine/');
      await page.waitForSelector('.invit.is-open', { timeout: 8000 });
      await page.evaluate(() => document.querySelector('[data-invit-fermer]').click());
      await attendreBouton(page);
      await attendreFermeture(page);

      const suivre = async (nom, selecteur) => {
        /* Le premier lien qu'on voit, et non le premier du code : le menu
           replié en porte les mêmes, hors de portée du doigt. */
        await page.locator(`${selecteur}:visible`).first().click();
        await page.waitForFunction(() => !document.querySelector('.invit-bouton'), null, {
          timeout: 4000,
        }).catch(() => {});
        await attendreBouton(page);
        check(
          `${nom} — le bouton est toujours là (${await page.evaluate(() => location.pathname)})`,
          await page.evaluate(() => !!document.querySelector('.invit-bouton.is-open'))
        );
      };

      /* Le logo, parce que c'est le lien que tout le monde prend pour
         revenir à l'accueil, et celui qui faisait disparaître le bouton. */
      await suivre('le logo du haut', '.hd__logo');
      await suivre('un lien vers les cafés', 'a[href$="/fr/cafes/"]');
      await suivre('un lien du pied de page', 'a[href$="/fr/journal/"]');

      /* Et il ouvre encore, après tout ce chemin : un bouton présent qui
         n'ouvre plus ne vaut pas mieux qu'un bouton absent. */
      await page.evaluate(() => document.querySelector('[data-invit-rouvrir]').click());
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check('et il ouvre encore la feuille', await visible(page));
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    titre('La feuille parle les trois langues');
    for (const lang of LANGUES) {
      const ctx = await contexte();
      const { page } = await ouvrir(ctx, `/${lang}/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      const i = textes[lang].invitation;
      check(
        `${lang} — le titre est dans la langue de la page`,
        await page.evaluate(() => document.querySelector('.invit__titre').textContent.trim()),
        i.titre
      );
      check(
        `${lang} — l’invitation à la dégustation aussi`,
        await page.evaluate(() =>
          document.querySelector('.invit__titre--demande').textContent.trim()
        ),
        i.degustation
      );
      check(
        `${lang} — et le bouton, derrière`,
        await page.evaluate(
          () =>
            document.querySelector('template[data-invitation]').content.querySelector(
              '.invit-bouton__mot'
            ).textContent.trim()
        ),
        i.bouton
      );
      await ctx.close();
    }

    /* ============ 5. Avec un service d'enregistrement ============ */
    titre('Le jour où le service existe, l’adresse part vraiment');
    rmSync(join(RACINE, 'dist-invitation'), { recursive: true, force: true });
    execFileSync('npx', ['astro', 'build', '--outDir', 'dist-invitation'], {
      cwd: RACINE,
      stdio: 'pipe',
      env: {
        ...process.env,
        PUBLIC_INVITATION_URL: `${base}/stub-invitation`,
      },
    });
    dossierServi = 'dist-invitation';

    {
      const ctx = await contexte();
      const { page, bruit } = await ouvrir(ctx, `/fr/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      check(
        'un champ demande l’adresse',
        await page.evaluate(() => !!document.querySelector('.invit__champ'))
      );

      await page.fill('.invit__champ', 'prospect@exemple.fr');
      await page.click('.invit__envoi');
      await page.waitForFunction(
        () => {
          const m = document.querySelector('[data-invit-vue="merci"]');
          return m && !m.hidden;
        },
        null,
        { timeout: 8000 }
      );
      check('l’adresse est partie au service', recues.length > 0);
      check(
        'elle est partie entière, avec la langue et le code',
        recues.length > 0 &&
          recues[0].email === 'prospect@exemple.fr' &&
          recues[0].langue === 'fr' &&
          recues[0].invitation === CODE
      );
      check(
        'et la feuille remercie',
        await page.evaluate(() =>
          document.querySelector('[data-invit-vue="merci"] .invit__titre').textContent.trim()
        ),
        textes.fr.invitation.confirmeTitre
      );
      /* La demande s'efface : on ne propose pas de s'inscrire à qui vient de
         le faire. */
      check(
        'la demande s’est effacée',
        await page.evaluate(() => document.querySelector('[data-invit-vue="demande"]').hidden)
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    await nav.close();
  }
} finally {
  if (serveur) serveur.close();
  rmSync(join(RACINE, 'dist-invitation'), { recursive: true, force: true });
}

console.log(`\n${ok} vérifications passées, ${echecs.length} en échec`);
if (echecs.length) {
  echecs.forEach((e) => console.log(`  - ${e}`));
  process.exit(1);
}
