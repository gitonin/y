/**
 * L'invitation — le panneau du voyage de janvier 2027.
 *
 *   npm run test:invitation
 *
 * Ce panneau n'est pas une fonctionnalité de plus sur le site : c'est une
 * fonctionnalité qui ne doit se voir que pour une poignée de gens, et rester
 * invisible pour tous les autres. L'épreuve porte donc d'abord sur ce qui ne
 * doit pas arriver.
 *
 *   1. le site de tout le monde — sans la marque dans l'adresse, rien ne
 *      s'ouvre, rien n'apparaît dans la page, et le texte du panneau ne se lit
 *      nulle part : il dort dans un `<template>`, que les moteurs ne lisent
 *      pas ;
 *   2. le lien du courriel — la marque ouvre le panneau, l'adresse est
 *      nettoyée derrière, et le panneau ne se remontre pas au retour ;
 *   3. avec un service d'enregistrement configuré — le champ remplace le
 *      courriel pré-rempli, et l'adresse part vraiment.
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
  /* ============ 1. Le site de tout le monde ============ */
  titre('Sans la marque, le site est exactement celui d’avant');

  if (!existsSync(join(RACINE, 'dist'))) {
    console.error('dist/ est absent — lancez `npm run build` d’abord.');
    process.exit(1);
  }

  for (const lang of LANGUES) {
    const page = lire('dist', lang);
    const i = textes[lang].invitation;
    check(`${lang} — le panneau dort dans un template`, /<template[^>]*data-invitation/.test(page));
    check(
      `${lang} — le titre de la première carte ne se lit pas dans la page`,
      contient(horsModele(page), i.cartes[0].titre),
      false
    );
    check(
      `${lang} — ni celui de la dernière, qui porte la demande`,
      contient(horsModele(page), i.cartes[4].titre),
      false
    );
    /* Les photographies des cartes ne doivent pas non plus se charger chez un
       visiteur ordinaire : dans un template, aucune image n'est demandée. */
    check(
      `${lang} — et aucune image de carte n’est chargée`,
      /<img[^>]*invit__photo/.test(horsModele(page)),
      false
    );
    /* Hors du template : c'est là qu'il ne doit rien y avoir. Le dessin est
       bien dans la page, mais dans le seul endroit qui ne compte pour
       personne — ni pour le visiteur, ni pour les moteurs. */
    check(
      `${lang} — aucun panneau n’est posé dans le corps`,
      /<div[^>]*class="invit"/.test(horsModele(page)),
      false
    );
  }

  /* Le panneau est sur toutes les pages : le lien du courriel peut mener où
     il veut, et un prospect qui arrive sur une fiche café doit le voir aussi. */
  check(
    'il est aussi sur les autres pages',
    /<template[^>]*data-invitation/.test(lire('dist', 'fr', 'origine'))
  );

  /* ============ 2. Le lien du courriel ============ */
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
    const visible = (page) => page.evaluate(() => !!document.querySelector('.invit'));

    /* L'invitation ne se mérite plus : elle s'ouvre pour tout le monde, sur
       l'accueil, une fois par appareil. Celui qui arrive par yunma.fr doit la
       voir comme celui qui vient du courriel — et comme il n'y a plus de
       marque à effacer dans l'adresse, le lien qu'on recopie reste entier. */
    titre('L’invitation s’ouvre pour tout le monde, une fois');
    {
      const ctx = await nav.newContext();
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
      const ctx = await nav.newContext();
      const { page, bruit } = await ouvrir(ctx, chemin);
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check(`en arrivant sur ${chemin}, elle s’ouvre`, await visible(page));
      /* Une fois, et une seule : on revient, c'est la bulle qui attend. */
      await page.goto(`${base}${chemin}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      check(`et ne se rouvre pas au retour sur ${chemin}`, await visible(page), false);
      check(
        'c’est la bulle qui prend le relais',
        await page.evaluate(() => !!document.querySelector('.invit-bulle'))
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    titre('Le lien du courriel ouvre le panneau');
    {
      const ctx = await nav.newContext();
      const { page, bruit } = await ouvrir(ctx, `/fr/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      check('le panneau est là', await visible(page));
      check(
        'il porte le titre du voyage',
        await page.evaluate(() => document.querySelector('.invit__titre').textContent.trim()),
        textes.fr.invitation.cartes[0].titre
      );
      check(
        'la pile porte ses cinq cartes',
        await page.evaluate(() => document.querySelectorAll('[data-carte]').length),
        5
      );
      check(
        'et c’est la première qui est sur le dessus',
        await page.evaluate(() => document.querySelector('[data-carte][data-dessus]')?.dataset.carte),
        '0'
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
      check(
        'le corps est verrouillé derrière',
        await page.evaluate(() => document.body.classList.contains('is-locked'))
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
      /* L'adresse ne se demande qu'à la fin, une fois le voyage raconté :
         c'est une invitation à une dégustation, elle se mérite. Les cartes
         du récit, elles, ne portent qu'un sur-titre et un titre. */
      check(
        'une seule carte demande l’adresse',
        await page.evaluate(() => document.querySelectorAll('.invit__champ').length),
        1
      );
      check(
        'et c’est la dernière',
        await page.evaluate(() => !!document.querySelector('[data-carte="4"] .invit__champ'))
      );
      check(
        'les cartes du récit n’ont que leur titre',
        await page.evaluate(() => !!document.querySelector('[data-carte="2"] .invit__texte')),
        false
      );
      /* Le champ que seul un robot remplit : il ne doit croiser ni le doigt
         ni la tabulation. */
      check(
        'un piège attend les robots, hors du chemin',
        await page.evaluate(() => {
          const p = document.querySelector('[data-carte="4"] input[name="site"]');
          return !!p && p.tabIndex === -1 && p.getAttribute('aria-hidden') === 'true';
        })
      );
      /* Suivre le voyage ne dépend d'aucune carte : les deux canaux sont là
         du début à la fin. */
      check(
        'les deux canaux sont là à tout moment',
        await page.evaluate(() => {
          const a = [...document.querySelectorAll('.invit__canal')].filter((x) => x.offsetParent !== null);
          return (
            a.length === 2 &&
            /whatsapp/.test(a[0].getAttribute('href') || '') &&
            /instagram/.test(a[1].getAttribute('href') || '')
          );
        })
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);

      titre('On en sort, et il ne revient pas');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(700);
      check('échap le referme', await visible(page), false);
      check(
        'le corps est rendu',
        await page.evaluate(() => document.body.classList.contains('is-locked')),
        false
      );

      await page.goto(`${base}/fr/?invitation=${CODE}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      check('revenir par le même lien ne le remontre pas', await visible(page), false);

      /* « rejouer » existe pour l'essai : sans lui, on ne peut voir le panneau
         qu'une fois par appareil, ce qui rend toute vérification impossible. */
      await page.goto(`${base}/fr/?invitation=${CODE}&rejouer=1`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      check('« rejouer » le remontre pour l’essai', await visible(page));
      check(
        'et l’adresse est nettoyée là aussi',
        await page.evaluate(() => window.location.search),
        ''
      );

      const bouton = await page.evaluate(() => {
        const b = [...document.querySelectorAll('[data-invit-fermer]')].find(
          (x) => x.offsetParent !== null
        );
        if (b) b.click();
        return !!b;
      });
      check('la croix le referme', bouton);
      await page.waitForTimeout(700);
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
      const ctx = await nav.newContext({ locale });
      const { page, bruit } = await ouvrir(ctx, `/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check(`${locale} — le renvoi vers la langue garde la marque`, await visible(page));
      /* Et il envoie chacun dans sa langue : le panneau d'un visiteur
         anglophone doit s'ouvrir sur /en/, pas sur le français. */
      const chemin = await page.evaluate(() => window.location.pathname);
      check(`${locale} — on arrive sur ${attendu} (${chemin})`, chemin.endsWith(attendu));
      check(`${locale} — aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    titre('On avance dans le voyage, et l’on peut revenir');
    {
      const ctx = await nav.newContext();
      const { page, bruit } = await ouvrir(ctx, `/fr/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      const dessus = () =>
        page.evaluate(() => document.querySelector('[data-carte][data-dessus]')?.dataset.carte);

      /* Le clavier, parce que tout le monde n'a pas de doigt sur un écran —
         et parce qu'un essai au clavier ne dépend pas de la physique du
         glissé, qui elle se vérifie à l'œil. */
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(500);
      check('la flèche droite tourne la carte', await dessus(), '1');
      await page.keyboard.press('ArrowLeft');
      await page.waitForTimeout(500);
      check('la flèche gauche revient dessus', await dessus(), '0');

      /* Les points ne sont pas qu'un décor : ils mènent où ils montrent. */
      await page.evaluate(() => document.querySelector('[data-point="3"]').click());
      await page.waitForTimeout(500);
      check('un point mène à sa carte', await dessus(), '3');

      /* Le glissé lui-même : un doigt qui part vers la gauche avance. */
      const boite = await page.evaluate(() => {
        const c = document.querySelector('[data-carte][data-dessus]').getBoundingClientRect();
        return { x: Math.round(c.x + c.width / 2), y: Math.round(c.y + c.height * 0.35) };
      });
      await page.mouse.move(boite.x, boite.y);
      await page.mouse.down();
      await page.mouse.move(boite.x - 160, boite.y, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(700);
      check('un glissé vers la gauche avance', await dessus(), '4');

      /* Au bout, la carte revient d'elle-même : rien ne se perd, et l'on ne
         ferme pas le panneau par mégarde en glissant une fois de trop. */
      await page.mouse.move(boite.x, boite.y);
      await page.mouse.down();
      await page.mouse.move(boite.x - 160, boite.y, { steps: 12 });
      await page.mouse.up();
      await page.waitForTimeout(700);
      check('au bout, elle ne va pas plus loin', await dessus(), '4');
      check('et le panneau est toujours là', await visible(page));
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    /* Fermer n'est pas renoncer : une bulle prend le relais, sur toutes les
       pages, et le voyage rouvre d'un doigt. */
    titre('Une bulle garde le voyage à portée');
    {
      const ctx = await nav.newContext();
      const { page, bruit } = await ouvrir(ctx, '/fr/');
      await page.waitForSelector('.invit.is-open', { timeout: 8000 });
      check(
        'tant que le panneau est ouvert, pas de bulle',
        await page.evaluate(() => !!document.querySelector('.invit-bulle')),
        false
      );
      await page.evaluate(() => document.querySelector('[data-invit-fermer]').click());
      await page.waitForSelector('.invit-bulle.is-open', { timeout: 8000 }).catch(() => {});
      check('refermé, la bulle paraît', await page.evaluate(() => !!document.querySelector('.invit-bulle.is-open')));

      /* Et elle rouvre le voyage, même si on l'a déjà vu. */
      await page.evaluate(() => document.querySelector('[data-invit-rouvrir]').click());
      await page.waitForSelector('.invit.is-open', { timeout: 8000 }).catch(() => {});
      check('et elle le rouvre', await visible(page));

      /* Sur une autre page, où le panneau ne s'ouvre pas de lui-même, elle
         est là d'emblée : c'est tout son objet. */
      await page.goto(`${base}/fr/cafes/`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.invit-bulle.is-open', { timeout: 8000 }).catch(() => {});
      check(
        'sur les autres pages aussi',
        await page.evaluate(() => !!document.querySelector('.invit-bulle.is-open'))
      );

      /* Sa croix la range pour la visite — pas pour toujours. */
      await page.evaluate(() => document.querySelector('[data-invit-bulle-fermer]').click());
      await page.waitForTimeout(700);
      check('sa croix la range', await page.evaluate(() => !!document.querySelector('.invit-bulle')), false);
      await page.goto(`${base}/fr/origine/`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(900);
      check(
        'et elle reste rangée le temps de la visite',
        await page.evaluate(() => !!document.querySelector('.invit-bulle')),
        false
      );
      check(`aucune erreur (${bruit.length})`, bruit.length, 0);
      await ctx.close();
    }

    titre('Le panneau parle les trois langues');
    for (const lang of LANGUES) {
      const ctx = await nav.newContext();
      const { page } = await ouvrir(ctx, `/${lang}/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      check(
        `${lang} — le titre est dans la langue de la page`,
        await page.evaluate(() => document.querySelector('.invit__titre').textContent.trim()),
        textes[lang].invitation.cartes[0].titre
      );
      await ctx.close();
    }

    /* ============ 3. Avec un service d'enregistrement ============ */
    titre('Le jour où le service existe, le champ remplace le courriel');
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
      const ctx = await nav.newContext();
      const { page, bruit } = await ouvrir(ctx, `/fr/?invitation=${CODE}`);
      await page.waitForSelector('.invit.is-open', { timeout: 5000 });
      check('un champ demande l’adresse', await page.evaluate(() => !!document.querySelector('.invit__champ')));

      /* Le formulaire est sur la dernière carte : il faut faire le voyage. */
      await page.evaluate(() => document.querySelector('[data-point="4"]').click());
      await page.waitForTimeout(700);
      await page.fill('[data-carte="4"] .invit__champ', 'prospect@exemple.fr');
      await page.click('[data-carte="4"] .invit__envoi');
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
        'et le panneau remercie',
        await page.evaluate(() =>
          document.querySelector('[data-invit-vue="merci"] .invit__titre').textContent.trim()
        ),
        textes.fr.invitation.confirmeTitre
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
