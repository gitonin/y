/**
 * Le visiteur qui a déjà vu l'invitation.
 *
 * Le panneau des cartes du voyage s'ouvre à la première visite, sur n'importe
 * quelle page — c'est voulu. Il prend tout l'écran, et tant qu'il est là on ne
 * peut évidemment pas cliquer sur ce qu'il recouvre : un vrai visiteur le
 * ferme, puis achète. Les contrôles, eux, ne le fermaient pas, et trois
 * d'entre eux échouaient sur un clic que le panneau interceptait.
 *
 * Plutôt que d'apprendre à chaque contrôle à refermer le panneau — un geste
 * qui n'a rien à voir avec ce qu'il mesure —, on part du visiteur le plus
 * courant : celui qui l'a déjà vu. Il suffit de poser la trace que le panneau
 * laisse dans l'appareil, avant que la page ne s'exécute.
 *
 * La bulle, elle, reste : elle fait partie du site de tous les jours, et si
 * elle recouvrait un bouton il faut que cela se voie.
 *
 *   const nav = sansInvitation(await chromium.launch(…));
 *
 * Tous les onglets et tous les contextes ouverts ensuite sont ceux d'un
 * visiteur revenu. Les deux expériences autonomes (l'arbre, l'atlas, le jeu,
 * la carte) n'ont pas de panneau : elles n'ont rien à faire de ceci.
 */

/* La même clé que `src/components/Invitation.astro`, dérivée du code de
   l'invitation (`INVITATION.code`, « yunnan2027 » par défaut). */
export const CLE_INVITATION = 'yunma.invitation.yunnan2027';

const semer = (cible) =>
  cible.addInitScript((cle) => {
    try {
      window.localStorage.setItem(cle, '1');
    } catch {
      /* Stockage refusé : le panneau s'ouvrira, et le contrôle le dira. */
    }
  }, CLE_INVITATION);

/**
 * Enveloppe un navigateur Playwright pour que chaque page et chaque contexte
 * qu'il ouvrira porte déjà la trace de l'invitation. On enveloppe le
 * navigateur une seule fois, à l'ouverture, plutôt que de répéter le geste à
 * chaque onglet : un contrôle qui ouvre six pages n'a pas à y penser six fois.
 */
export const sansInvitation = (nav) => {
  const pageOrigine = nav.newPage.bind(nav);
  const contexteOrigine = nav.newContext.bind(nav);
  nav.newPage = async (...args) => {
    const page = await pageOrigine(...args);
    await semer(page);
    return page;
  };
  nav.newContext = async (...args) => {
    const ctx = await contexteOrigine(...args);
    await semer(ctx);
    return ctx;
  };
  return nav;
};
