/**
 * Vérifie la vraie boutique, celle qui encaisse.
 *
 *   PUBLIC_SHOPIFY_DOMAIN=… PUBLIC_SHOPIFY_STOREFRONT_TOKEN=… \
 *     node tests/boutique-reelle.mjs
 *
 * `tests/boutique.mjs` juge l'interface du panier, sans réseau et sans secret.
 * Ce contrôle-ci juge l'autre moitié : que ce que le site annonce au client
 * existe bel et bien chez Shopify, au même prix, et qu'un panier mène jusqu'à
 * la page de paiement.
 *
 * Il interroge l'API Storefront exactement comme le site : même adresse, même
 * version, même jeton public — celui qui part dans le navigateur de chaque
 * visiteur et n'a donc rien d'un secret. Il ne passe aucune commande : il
 * s'arrête à l'adresse de paiement, qui est la page de Shopify.
 *
 * Ce qu'il attrape, et que rien d'autre n'attrape : un prix changé dans
 * l'administration Shopify mais pas sur le site (le client verrait un montant
 * et en paierait un autre), une référence retirée de la boutique alors que sa
 * fiche reste en ligne, une variante dont l'identifiant a bougé — le bouton
 * « ajouter au panier » devient alors un bouton qui échoue.
 *
 * Sans identifiants, il s'abstient au lieu d'échouer : les secrets ne sont pas
 * partout, et un contrôle qui exige un secret qu'il n'a pas ne dit rien.
 */
import { readFileSync } from 'node:fs';

const DOMAINE = process.env.PUBLIC_SHOPIFY_DOMAIN ?? '';
const JETON = process.env.PUBLIC_SHOPIFY_STOREFRONT_TOKEN ?? '';
/* La même version que `src/components/Cart.astro` : interroger une autre
   version serait vérifier une autre boutique que celle du site. */
const VERSION = '2024-10';

if (!DOMAINE || !JETON) {
  console.log(
    '\nNi domaine ni jeton de boutique dans l’environnement — contrôle ignoré.\n' +
      'Pour le passer : PUBLIC_SHOPIFY_DOMAIN et PUBLIC_SHOPIFY_STOREFRONT_TOKEN.',
  );
  process.exit(0);
}

let ok = 0;
const echecs = [];
const check = (nom, reel, attendu) => {
  if (String(reel) === String(attendu)) {
    ok++;
    console.log(`  ok    ${nom} = ${reel}`);
  } else {
    echecs.push(nom);
    console.log(`  ÉCHEC ${nom}\n        attendu : ${attendu}\n        obtenu  : ${reel}`);
  }
};
const titre = (t) => console.log(`\n— ${t}`);

const gql = async (query, variables) => {
  const r = await fetch(`https://${DOMAINE}/api/${VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': JETON },
    body: JSON.stringify({ query, variables }),
  });
  if (!r.ok) throw new Error(`la boutique répond ${r.status}`);
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
};

const PRODUITS = JSON.parse(readFileSync(new URL('../contenu/produits.json', import.meta.url), 'utf8')).produits;

titre('La boutique répond, et c’est la bonne');
const { shop } = await gql('{ shop { name paymentSettings { currencyCode } } }');
console.log(`  ${shop.name}`);
check('la monnaie est l’euro', shop.paymentSettings.currencyCode, 'EUR');

/* Un seul aller-retour pour tout le catalogue : on demande chaque référence
   par son identifiant de produit, celui que le site a noté. */
titre(`Chaque référence du site existe chez Shopify — ${PRODUITS.length} au catalogue`);
const data = await gql(
  `query($ids:[ID!]!){ nodes(ids:$ids){ ... on Product {
      id handle title availableForSale
      variants(first: 10){ nodes { id title availableForSale price { amount currencyCode } } }
   } } }`,
  { ids: PRODUITS.map((p) => p.shopifyProductId) },
);

let premiereEnVente = null;
for (const [i, p] of PRODUITS.entries()) {
  const chez = data.nodes[i];
  if (!chez) {
    echecs.push(`${p.slug} — introuvable chez Shopify`);
    console.log(`  ÉCHEC ${p.slug} — introuvable chez Shopify (${p.shopifyProductId})`);
    continue;
  }
  check(`${p.slug} — l’adresse Shopify concorde`, chez.handle, p.shopifyHandle);
  for (const v of p.variants) {
    const vchez = chez.variants.nodes.find((n) => n.id === v.shopifyVariantId);
    if (!vchez) {
      echecs.push(`${p.slug} — variante introuvable`);
      console.log(`  ÉCHEC ${p.slug} — variante introuvable (${v.shopifyVariantId})`);
      continue;
    }
    /* Le prix affiché au client est celui du site ; celui qu'il paiera est
       celui de Shopify. Les deux doivent être le même nombre. */
    check(`${p.slug} / ${v.label.fr} — prix`, Number(vchez.price.amount), v.price);
    check(`${p.slug} / ${v.label.fr} — monnaie`, vchez.price.currencyCode, 'EUR');
    check(`${p.slug} / ${v.label.fr} — en vente`, vchez.availableForSale, v.available !== false);
    if (!premiereEnVente && vchez.availableForSale) {
      premiereEnVente = { id: vchez.id, prix: Number(vchez.price.amount), nom: p.slug };
    }
  }
}

titre('Un panier se crée, et mène à la page de paiement');
if (!premiereEnVente) {
  echecs.push('aucune référence en vente');
  console.log('  ÉCHEC aucune référence en vente : impossible d’essayer un achat');
} else {
  const r = await gql(
    `mutation($lines:[CartLineInput!]!){ cartCreate(input:{lines:$lines}){
        cart { checkoutUrl totalQuantity cost { subtotalAmount { amount currencyCode } } }
        userErrors { field message } } }`,
    { lines: [{ merchandiseId: premiereEnVente.id, quantity: 2 }] },
  );
  check('aucune erreur de panier', JSON.stringify(r.cartCreate.userErrors), '[]');
  const panier = r.cartCreate.cart;
  check('quantité au panier', panier.totalQuantity, 2);
  check(
    `sous-total (2 × ${premiereEnVente.nom})`,
    Number(panier.cost.subtotalAmount.amount),
    premiereEnVente.prix * 2,
  );
  check('sous-total en euros', panier.cost.subtotalAmount.currencyCode, 'EUR');

  /* On ne suit pas la redirection : la suite est le tunnel de Shopify, et
     payer n'est pas l'affaire d'un contrôle. On vérifie seulement que
     l'adresse n'est pas morte. */
  const rep = await fetch(panier.checkoutUrl, { redirect: 'manual' });
  check('la page de paiement répond', rep.status < 400, true);
  console.log(`  → ${rep.status}${rep.headers.get('location') ? ' vers ' + new URL(rep.headers.get('location')).host : ''}`);
}

console.log(`\n${ok} vérifications passées, ${echecs.length} en échec`);
for (const e of echecs) console.log(`  - ${e}`);
process.exit(echecs.length ? 1 : 0);
