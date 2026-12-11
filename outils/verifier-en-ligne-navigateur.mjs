/**
 * Le site en ligne, vu par un navigateur.
 *
 *   npm run verifier-en-ligne-navigateur            (yunma.fr)
 *   npm run verifier-en-ligne-navigateur -- https://…  (une autre adresse)
 *   npm run verifier-en-ligne-navigateur -- --poster adresse@exemple.fr
 *
 * `verifier-en-ligne` demande chaque page au serveur et lit ce qu'il répond :
 * il voit un fichier manquant, une boutique absente du code de la page. Il ne
 * voit pas ce qui se passe une fois la page ouverte — et c'est là que vivent
 * les pannes qui comptent : un panier qui se vide en changeant de page, un
 * bouton qui disparaît au clic sur le logo. Celui-ci ouvre donc un vrai
 * navigateur et fait ce qu'un visiteur fait : il lit, il clique, il ajoute un
 * paquet au panier.
 *
 * Il ne poste rien dans le carnet d'adresses du voyage, sauf si on lui passe
 * « --poster <adresse> » : le formulaire est alors rempli pour de bon. Donnez
 * une adresse déjà enregistrée, le carnet répond « déjà » et rien ne s'ajoute
 * à la liste.
 *
 * Il crée en revanche un panier chez Shopify — un panier, jamais une
 * commande : on s'arrête avant la caisse.
 */
import { chromium } from 'playwright';


const args = process.argv.slice(2);
const B = (args.find((a) => a.startsWith('http')) || 'https://yunma.fr').replace(/\/$/, '');
const CANAL = 'whatsapp.com/channel/0029VbAjkvW2f3EIddDYi81W';
/* L'adresse à poster, si on en veut une : sans elle, le formulaire est
   rempli puis laissé là, et le carnet ne reçoit rien. */
const i = args.indexOf('--poster');
const ESSAI = i >= 0 ? args[i + 1] : null;
let ok = 0;
const ko = [];
const check = (nom, reel, attendu = true) => {
  if (reel === attendu) { ok++; console.log(`  ok    ${nom}`); }
  else { ko.push(nom); console.log(`  ÉCHEC ${nom}\n        attendu : ${attendu}\n        obtenu  : ${reel}`); }
};
const titre = (t) => console.log(`\n— ${t}`);

/* Le chemin du navigateur et le mandataire ne servent qu'à l'atelier : sur un
   poste ordinaire, « npx playwright install chromium » suffit et les deux
   variables restent vides. */
const nav = await chromium.launch({
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}),
  ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}),
});
const bruit = [];
const ctxNeuf = async (opts = {}) => {
  const c = await nav.newContext({ viewport: { width: 390, height: 664 }, ...opts });
  c.on('page', (p) => {
    p.on('pageerror', (e) => bruit.push('' + e));
    p.on('console', (m) => { if (m.type() === 'error') bruit.push(m.text()); });
  });
  return c;
};

console.log(`Le site en ligne : ${B}`);

try {
  /* ---------- 1. L'invitation, en vrai ---------- */
  titre('L’invitation s’ouvre à la première visite');
  const ctx = await ctxNeuf();
  const pg = await ctx.newPage();
  await pg.goto(`${B}/fr/`, { waitUntil: 'networkidle' });
  await pg.waitForSelector('.invit.is-open', { timeout: 15000 });
  check('la feuille est là', await pg.evaluate(() => !!document.querySelector('.invit')));
  check('elle porte le titre du voyage',
    await pg.evaluate(() => document.querySelector('.invit__titre').textContent.trim()),
    'On repart au Yunnan');
  const f = await pg.evaluate(() => {
    const x = document.querySelector('[data-invit-feuille]');
    return { vue: x.clientHeight, total: x.scrollHeight };
  });
  check(`il y a de quoi défiler (${f.total} pour ${f.vue})`, f.total > f.vue + 100);
  check('deux photographies', await pg.evaluate(() => document.querySelectorAll('.invit__photo').length), 2);
  check('partage et sortie, en haut', await pg.evaluate(() => document.querySelectorAll('.invit__rond').length), 2);
  check('le bouton WhatsApp mène à la vraie chaîne',
    await pg.evaluate((c) => (document.querySelector('.invit__canal')?.href || '').includes(c), CANAL));
  check('et l’autre à Instagram',
    await pg.evaluate(() => /instagram/.test(document.querySelectorAll('.invit__canal')[1]?.href || '')));

  titre('On la referme, le bouton prend le relais');
  await pg.evaluate(() => document.querySelector('[data-invit-fermer]').click());
  await pg.waitForSelector('.invit-bouton.is-open', { timeout: 10000 });
  check('le bouton est en bas', await pg.evaluate(() => {
    const b = document.querySelector('.invit-bouton').getBoundingClientRect();
    return b.height >= 40 && window.innerHeight - b.bottom < 40;
  }));
  check('il dit où il mène',
    await pg.evaluate(() => document.querySelector('.invit-bouton__mot').textContent.trim()),
    'Suivez notre voyage au Yunnan');

  titre('On navigue en cliquant : le bouton suit');
  const suivre = async (nom, sel, attendu) => {
    const avant = await pg.evaluate(() => location.pathname);
    await pg.locator(`${sel}:visible`).first().click();
    /* Le routeur d'Astro ne recharge pas la page : il n'y a pas d'événement
       de chargement à attendre, seulement l'adresse qui change. */
    await pg.waitForFunction((d) => location.pathname !== d, avant, { timeout: 15000 }).catch(() => {});
    await pg.waitForLoadState('networkidle').catch(() => {});
    await pg.waitForSelector('.invit-bouton.is-open', { timeout: 10000 }).catch(() => {});
    const ou = await pg.evaluate(() => location.pathname);
    check(`${nom} — on arrive sur ${attendu} (${ou})`, ou, attendu);
    check(`${nom} — le bouton est toujours là`,
      await pg.evaluate(() => !!document.querySelector('.invit-bouton.is-open')));
  };
  await suivre('un lien vers les cafés', 'a[href$="/fr/cafes/"]', '/fr/cafes/');
  await suivre('le logo du haut', '.hd__logo', '/fr/');
  await suivre('un lien du journal', 'a[href$="/fr/journal/"]', '/fr/journal/');

  titre('Le bouton rouvre la feuille, et le champ est prêt');
  await pg.evaluate(() => document.querySelector('[data-invit-rouvrir]').click());
  await pg.waitForSelector('.invit.is-open', { timeout: 10000 });
  check('elle se rouvre', await pg.evaluate(() => !!document.querySelector('.invit')));
  /* La feuille vient d'être recopiée dans la page : on laisse le mouvement
     d'ouverture finir avant d'écrire dedans. */
  await pg.waitForTimeout(900);
  await pg.fill('.invit__champ', ESSAI || 'personne@exemple.invalid');
  check('le champ accepte une adresse',
    await pg.evaluate(() => document.querySelector('.invit__champ').value.length > 0));
  if (!ESSAI) {
    console.log('  (pas de « --poster » : le formulaire n’est pas envoyé)');
  } else {
    await pg.click('.invit__envoi');
    const merci = await pg
      .waitForFunction(() => {
        const m = document.querySelector('[data-invit-vue="merci"]');
        return m && !m.hidden;
      }, null, { timeout: 20000 })
      .then(() => true)
      .catch(() => false);
    check('le carnet d’adresses répond, et la feuille remercie', merci);
    check('la demande s’est effacée',
      await pg.evaluate(() => document.querySelector('[data-invit-vue="demande"]')?.hidden ?? '(feuille absente)'));
  }

  titre('Les autres langues');
  for (const [lang, attendu] of [['en', 'We’re going back to Yunnan'], ['zh', null]]) {
    await pg.goto(`${B}/${lang}/`, { waitUntil: 'networkidle' });
    await pg.waitForSelector('.invit-bouton.is-open', { timeout: 10000 }).catch(() => {});
    check(`${lang} — le bouton est là`, await pg.evaluate(() => !!document.querySelector('.invit-bouton.is-open')));
    await pg.evaluate(() => document.querySelector('[data-invit-rouvrir]').click());
    await pg.waitForSelector('.invit.is-open', { timeout: 10000 }).catch(() => {});
    const t = await pg.evaluate(() => document.querySelector('.invit__titre')?.textContent.trim());
    if (attendu) check(`${lang} — le titre est traduit`, t, attendu);
    else check(`${lang} — le titre est en chinois (${t})`, /[一-鿿]/.test(t || ''));
    await pg.evaluate(() => document.querySelector('[data-invit-fermer]').click());
    await pg.waitForTimeout(700);
  }
  await ctx.close();

  /* ---------- 2. Le panier, qui était la panne d'avant ---------- */
  titre('Le panier suit d’une page à l’autre');
  const ctx2 = await ctxNeuf();
  await ctx2.addInitScript(() => {
    try { window.localStorage.setItem('yunma.invitation.yunnan2027', '1'); } catch {}
  });
  const p2 = await ctx2.newPage();
  const compteur = () => p2.evaluate(() => Number(document.querySelector('[data-cart-count]')?.textContent.trim() || 0));
  const domaine = () => p2.evaluate(() => {
    const s = [...document.querySelectorAll('script')].map((x) => x.textContent).join('');
    const m = s.match(/"domain":"([^"]*)"/);
    return m ? m[1] : '(absent)';
  });
  await p2.goto(`${B}/fr/cafes/torch-estate-lot-01/`, { waitUntil: 'networkidle' });
  check('la fiche connaît la boutique', await domaine(), 'yunma-2.myshopify.com');
  await p2.fill('[data-qty-input]', '1');
  await p2.dispatchEvent('[data-qty-input]', 'change');
  await p2.click('[data-add-to-cart]');
  await p2.waitForFunction(() => Number(document.querySelector('[data-cart-count]')?.textContent.trim() || 0) >= 1,
    null, { timeout: 25000 });
  check(`le paquet est au panier (${await compteur()})`, (await compteur()) >= 1);
  await p2.keyboard.press('Escape');
  await p2.waitForTimeout(500);
  await p2.locator('.hd__logo:visible').first().click();
  await p2.waitForLoadState('networkidle').catch(() => {});
  await p2.waitForTimeout(1500);
  check(`sur l’accueil, la boutique est là aussi`, await domaine(), 'yunma-2.myshopify.com');
  check(`et le panier n’a rien perdu (${await compteur()})`, (await compteur()) >= 1);
  await p2.goto(`${B}/en/`, { waitUntil: 'networkidle' });
  await p2.waitForTimeout(1500);
  check(`en anglais non plus (${await compteur()})`, (await compteur()) >= 1);
  await ctx2.close();

  titre('Aucune erreur dans la console');
  check(`silence (${bruit.length})`, bruit.length, 0);
  if (bruit.length) bruit.slice(0, 5).forEach((b) => console.log('        ' + b));
} finally {
  await nav.close();
}

console.log(`\n${ok} vérifications passées, ${ko.length} en échec`);
if (ko.length) { ko.forEach((e) => console.log(`  - ${e}`)); process.exit(1); }
