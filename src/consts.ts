export const SITE = {
  name: 'Yunma',
  legalName: 'Yunma',
  domain: 'yunma.fr',
  url: import.meta.env.SITE || 'https://yunma.fr',
  email: 'hello@yunma.fr',
  proEmail: 'hello@yunma.fr',
  pressEmail: 'hello@yunma.fr',
  /* Le contact direct passe par WhatsApp : c'est lui qui remplace le numéro,
     sur le site comme dans les données envoyées aux moteurs. Le numéro n'est
     jamais écrit en toutes lettres — seul le mot « WhatsApp » est cliquable.

     `wa.me` n'accepte qu'un numéro au format international, sans « + » ni
     zéros de tête : 0033 7 56 97 75 82 s'écrit donc 33756977582. Un nom de
     compte à la place du numéro ne fonctionne pas, quoi qu'en laisse penser
     l'adresse — c'était le cas ici, et le lien ne menait nulle part. */
  whatsapp: 'https://wa.me/33756977582',
  address: {
    street: '1 rue Ordener',
    postalCode: '75018',
    city: 'Paris',
    country: 'FR',
  },
  /* Instagram seul : la page LinkedIn a été retirée. En ajouter une autre
     un jour se fait ici, et elle rejoindra d'elle-même le pied de page et les
     données envoyées aux moteurs. */
  social: {
    instagram: 'https://www.instagram.com/yunma.coffee/',
  },
  /* Places de marché où les professionnels commandent en gros. Elles tiennent
     le catalogue, les prix et la facturation : le site n'a qu'à y mener. */
  faire: 'https://yunma.faire.com',
  ankorstore: 'https://fr.ankorstore.com/r/yunma-ipWz',
  currency: 'EUR',
  freeShippingFrom: 50,
};

/** Shopify — renseigner les variables d'environnement (voir .env.example). */
export const SHOPIFY = {
  domain: import.meta.env.PUBLIC_SHOPIFY_DOMAIN || '',
  token: import.meta.env.PUBLIC_SHOPIFY_STOREFRONT_TOKEN || '',
  accountUrl: import.meta.env.PUBLIC_SHOPIFY_ACCOUNT_URL || '',
};

/**
 * Liste d'attente — l'adresse du service qui enregistre les demandes de
 * notification quand un café est épuisé.
 *
 * Tant qu'elle est vide, la fiche n'affiche pas de champ de saisie mais un
 * lien qui ouvre un courriel pré-rempli : un formulaire qui avale les adresses
 * sans les enregistrer nulle part serait pire que pas de formulaire du tout.
 * Le jour où le service existe (un petit script sur l'hébergement), renseigner
 * PUBLIC_LISTE_ATTENTE_URL suffit à faire apparaître le champ — le dessin et
 * les textes sont déjà en place.
 */
export const LISTE_ATTENTE = {
  url: import.meta.env.PUBLIC_LISTE_ATTENTE_URL || '',
};

/**
 * L'invitation — le panneau qui s'ouvre pour les seuls visiteurs venus du
 * courriel d'invitation au voyage de janvier 2027.
 *
 * Il ne paraît que si l'adresse porte la marque : yunma.fr/?invitation=<code>.
 * Sans elle, le site est exactement celui de tout le monde, et le panneau
 * n'existe même pas dans la page — son dessin dort dans un `<template>`, que
 * ni le visiteur ni les moteurs ne voient.
 *
 * `url` suit la même règle que la liste d'attente : tant qu'elle est vide, le
 * panneau n'affiche pas de champ mais un courriel pré-rempli, parce qu'un
 * formulaire qui avale les adresses sans les enregistrer nulle part serait
 * pire que pas de formulaire du tout. Le jour où le service existe — Brevo ou
 * un autre —, renseigner PUBLIC_INVITATION_URL suffit : le dessin et les
 * textes sont déjà là.
 *
 * `opaque` dit que l'adresse est celle d'un service tiers, qui ne répond pas
 * aux pages d'un autre domaine. On envoie alors sans pouvoir lire la réponse,
 * et c'est le courriel de confirmation du service qui fait foi — c'est le
 * fonctionnement normal d'un formulaire Brevo en double consentement.
 */
/**
 * La chaîne WhatsApp du voyage — celle qu'on suit d'un lien, sans donner son
 * numéro ni le nôtre. À ne pas confondre avec une liste de diffusion, qui
 * n'atteint que les gens ayant déjà notre numéro dans leur répertoire.
 *
 * La chaîne existe depuis le 11 décembre 2026 : son adresse est ci-dessous.
 * PUBLIC_WHATSAPP_URL permet d'en viser une autre sans toucher au code — un
 * essai, ou le jour où la chaîne serait refaite.
 */
export const WHATSAPP = {
  url:
    import.meta.env.PUBLIC_WHATSAPP_URL ||
    'https://whatsapp.com/channel/0029VbAjkvW2f3EIddDYi81W',
};

export const INVITATION = {
  code: import.meta.env.PUBLIC_INVITATION_CODE || 'yunnan2027',
  /* Par défaut, le petit script déposé à côté du site : il écrit les adresses
     dans un fichier texte, une par ligne, qu'on ouvre par FTP et qu'on
     recopie. Voir `public/invitation.php`. Un aperçu sur GitHub Pages ne sait
     pas exécuter PHP : l'envoi y échouera, et c'est normal. */
  url: import.meta.env.PUBLIC_INVITATION_URL || '/invitation.php',
  opaque: (import.meta.env.PUBLIC_INVITATION_OPAQUE || '') === '1',
};

/**
 * Rétractation — l'adresse du service qui enregistre les demandes.
 *
 * Même principe que la liste d'attente, et même repli : tant qu'elle est vide,
 * le formulaire ouvre un courriel déjà rédigé dans le logiciel de messagerie
 * du client. Ce repli n'est pas un pis-aller — une demande de rétractation
 * doit arriver à coup sûr, et un courriel part vraiment, là où un formulaire
 * sans service derrière avalerait la demande en silence. Le client garde en
 * prime une trace datée de son envoi, ce qui le protège autant que nous.
 */
export const RETRACTATION = {
  url: import.meta.env.PUBLIC_RETRACTATION_URL || '',
};
