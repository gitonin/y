<?php
/**
 * Le carnet d'adresses du voyage.
 *
 * Il reçoit une adresse et l'ajoute à un fichier texte, une par ligne, prêt à
 * être ouvert et recopié. Rien d'autre : pas de base de données, pas de
 * compte, pas de dépendance. Il vit sur l'hébergement, à côté du site.
 *
 * Le fichier s'écrit hors du dossier public quand c'est possible — sur un
 * hébergement mutualisé, le dossier au-dessus de « web » n'est pas servi, et
 * personne ne peut donc télécharger la liste. Si ce dossier n'existe pas, on
 * se rabat sur un sous-dossier protégé par son propre .htaccess.
 *
 * Pour relire la liste : ouvrez le fichier par FTP. Une adresse par ligne,
 * avec la date et la langue, séparées par des tabulations — un tableur les
 * range tout seul en trois colonnes.
 */
header('Content-Type: application/json; charset=utf-8');

/* La page et ce script sont sur le même domaine : rien à ouvrir de plus. */
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
  http_response_code(405);
  echo json_encode(['ok' => false, 'erreur' => 'methode']);
  exit;
}

$brut = file_get_contents('php://input');
/* Deux façons d'envoyer : en JSON (le site) ou en formulaire (un essai à la
   main). On accepte les deux plutôt que d'imposer la nôtre. */
$donnees = json_decode($brut, true);
if (!is_array($donnees)) $donnees = $_POST;

$email  = trim((string)($donnees['email'] ?? ''));
$langue = preg_replace('/[^a-z-]/', '', strtolower((string)($donnees['langue'] ?? '')));
$piege  = trim((string)($donnees['site'] ?? ''));

/* Le champ caché que seul un robot remplit. Il repart avec un « merci » :
   lui dire qu'on l'a reconnu ne ferait que l'inviter à réessayer autrement. */
if ($piege !== '') {
  echo json_encode(['ok' => true]);
  exit;
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
  http_response_code(422);
  echo json_encode(['ok' => false, 'erreur' => 'adresse']);
  exit;
}

/* Où écrire.
 *
 * Hors du dossier public d'abord, et l'on essaie de le créer plutôt que
 * d'attendre qu'il existe : un dossier au-dessus de la racine web n'est servi
 * par aucune adresse, c'est la seule protection qui ne dépende pas d'un
 * réglage du serveur.
 *
 * Si l'hébergement le refuse, on se rabat sur un sous-dossier de la racine,
 * qui se refuse lui-même par son .htaccess. C'est une protection de second
 * rang : elle tient tant qu'Apache lit ce fichier. */
$dossier = __DIR__ . '/../prive';
if (!is_dir($dossier)) @mkdir($dossier, 0750, true);
if (!is_dir($dossier)) {
  $dossier = __DIR__ . '/prive';
  if (!is_dir($dossier)) @mkdir($dossier, 0750, true);
  $garde = $dossier . '/.htaccess';
  if (is_dir($dossier) && !file_exists($garde)) {
    @file_put_contents($garde, "Require all denied\nDeny from all\n");
  }
}
if (!is_dir($dossier)) {
  http_response_code(500);
  echo json_encode(['ok' => false, 'erreur' => 'dossier']);
  exit;
}

$fichier = $dossier . '/voyage-yunnan-2027.txt';

/* Une adresse ne s'inscrit qu'une fois : on relit avant d'écrire. Le verrou
   évite que deux inscriptions simultanées se marchent dessus. */
/* Un plafond, pour qu'un robot qui passerait les deux gardes précédents ne
   puisse pas remplir le disque : un mégaoctet, soit de l'ordre de vingt
   mille adresses — bien au-delà de ce qu'on attend, et très en deçà de ce
   qui gênerait l'hébergement. */
if (is_file($fichier) && filesize($fichier) > 1048576) {
  http_response_code(503);
  echo json_encode(['ok' => false, 'erreur' => 'plein']);
  exit;
}

$f = @fopen($fichier, 'c+');
if ($f === false) {
  http_response_code(500);
  echo json_encode(['ok' => false, 'erreur' => 'fichier']);
  exit;
}
flock($f, LOCK_EX);
$deja = false;
while (($ligne = fgets($f)) !== false) {
  $colonnes = explode("\t", trim($ligne));
  if (isset($colonnes[0]) && strcasecmp($colonnes[0], $email) === 0) { $deja = true; break; }
}
if (!$deja) {
  fseek($f, 0, SEEK_END);
  fwrite($f, $email . "\t" . date('c') . "\t" . ($langue ?: 'fr') . "\n");
}
flock($f, LOCK_UN);
fclose($f);
@chmod($fichier, 0640);

echo json_encode(['ok' => true, 'deja' => $deja]);
