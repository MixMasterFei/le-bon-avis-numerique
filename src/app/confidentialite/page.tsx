import Link from "next/link"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Shield, Mail, FileText, ExternalLink } from "lucide-react"
import { isAiConnectorsPagePublic } from "@/lib/ai-connectors-flag"
import { LEGAL_IDENTITY, legalIdentityDetails, publisherLabel } from "@/lib/legal-identity"

export const metadata = {
  title: "Politique de confidentialité — Totem Avisé",
  description:
    "Politique de confidentialité de Totem Avisé : données collectées, finalités, conservation, droits RGPD et contact.",
  alternates: { canonical: "/confidentialite" },
}

export default function ConfidentialitePage() {
  const lastUpdate = "1er janvier 2027"
  const { contactEmail } = LEGAL_IDENTITY

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      {/* Header */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-3 bg-green-100 rounded-xl">
            <Shield className="h-6 w-6 text-green-600" />
          </div>
          <h1 className="text-3xl font-bold text-gray-900">
            Politique de confidentialité
          </h1>
        </div>
        <p className="text-gray-600">
          Dernière mise à jour : {lastUpdate}
        </p>
      </div>

      <div className="space-y-6">
        {/* Introduction */}
        <Card>
          <CardHeader>
            <CardTitle>1. Introduction</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Totem Avisé, site édité par {LEGAL_IDENTITY.publisherName} (ci-après « nous », « notre » ou
              « le Site »), s&apos;engage à protéger la vie privée des utilisateurs de son site
              internet. Cette politique de confidentialité explique comment nous collectons,
              utilisons, stockons et protégeons vos données personnelles conformément au
              Règlement général sur la protection des données (RGPD — Règlement UE 2016/679) et
              à la loi française Informatique et Libertés du 6 janvier 1978 modifiée.
            </p>
            <p>
              Cette politique s&apos;applique à tous les utilisateurs du site, qu&apos;ils soient
              visiteurs, membres inscrits ou parents/tuteurs d&apos;enfants mineurs utilisant
              nos services.
            </p>
          </CardContent>
        </Card>

        {/* Data Controller */}
        <Card>
          <CardHeader>
            <CardTitle>2. Responsable du traitement</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>Le responsable du traitement des données personnelles est :</p>
            <div className="bg-gray-50 p-4 rounded-lg not-prose">
              <p className="font-semibold">{publisherLabel()}</p>
              <p className="text-sm text-gray-600">Éditeur du site Totem Avisé</p>
              {legalIdentityDetails().map((row) => (
                <p key={row.label} className="text-sm text-gray-600">
                  {row.label} : {row.value}
                </p>
              ))}
              <p className="text-sm text-gray-600 mt-2">
                <strong>E-mail :</strong> {contactEmail}
              </p>
            </div>
            <p>
              Le site est gratuit : il ne vend rien et ne collecte aucune donnée de paiement.
            </p>
          </CardContent>
        </Card>

        {/* Data Collected */}
        <Card>
          <CardHeader>
            <CardTitle>3. Données collectées</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>Nous collectons les catégories de données suivantes :</p>

            <h4 className="font-semibold mt-4">3.1 Données d&apos;identification</h4>
            <ul>
              <li>Nom et prénom (lors de la création de compte)</li>
              <li>Adresse e-mail</li>
              <li>Mot de passe (stocké de manière chiffrée)</li>
              <li>Photo de profil (optionnelle)</li>
            </ul>

            <h4 className="font-semibold mt-4">3.2 Données relatives aux membres de la famille</h4>
            <ul>
              <li>Prénoms des enfants (optionnel)</li>
              <li>Mois et année de naissance des enfants (pour les recommandations par âge)</li>
              <li>Réactions des enfants aux contenus (aimé, pas aimé, trop effrayant, etc.)</li>
            </ul>

            <h4 className="font-semibold mt-4">3.3 Données de contribution</h4>
            <ul>
              <li>Avis et commentaires publiés</li>
              <li>Notes attribuées aux contenus</li>
              <li>Listes de favoris et contenus à voir</li>
            </ul>

            <h4 className="font-semibold mt-4">3.4 Données techniques</h4>
            <ul>
              <li>Adresse IP</li>
              <li>Type et version du navigateur</li>
              <li>Système d&apos;exploitation</li>
              <li>Pages visitées et durée de visite</li>
              <li>Date et heure de connexion</li>
            </ul>

            <h4 className="font-semibold mt-4">3.5 Données de connexion tierce</h4>
            <p>
              Si vous utilisez la connexion via Google, nous recevons : votre nom,
              adresse e-mail et photo de profil associés à votre compte Google.
            </p>

            <h4 className="font-semibold mt-4">3.6 Connecteur pour assistants IA</h4>
            <p>
              Si vous consultez Totem Avisé depuis un assistant IA (connecteur MCP
              {isAiConnectorsPagePublic() && (
                <>
                  , voir <Link href="/assistants-ia" className="underline">Totem Avisé dans votre assistant</Link>
                </>
              )}
              ), l&apos;assistant transmet à notre serveur uniquement les paramètres de la question : le titre
              recherché, un âge, un type de média ou une année. Le connecteur ne demande ni compte, ni
              identification, ni cookie, et il fonctionne en lecture seule.
            </p>
            <p>
              Nous ne conservons pas ces recherches : nos journaux techniques enregistrent seulement le nom de
              l&apos;outil appelé, le résultat (trouvé, introuvable, erreur) et la durée de traitement, ainsi que
              le nom de l&apos;assistant à l&apos;origine de la requête. Nos statistiques d&apos;usage comptent, par
              jour et par assistant, les appels de chaque outil et les fiches consultées, sans jamais le texte de
              la question. Pour éviter les abus, l&apos;adresse IP d&apos;où arrive la requête sert aussi à
              compter les demandes sur une fenêtre d&apos;une minute. Ce compteur reste en mémoire vive : il
              n&apos;est jamais écrit dans une base de données ni dans nos journaux, et il est effacé à la
              demande suivante une fois la minute écoulée, ou à l&apos;arrêt du serveur. Les journaux de
              connexion de l&apos;hébergeur sont un traitement distinct : comme pour toute visite du site, notre
              hébergeur conserve des journaux de connexion (adresse IP, date). Votre conversation avec
              l&apos;assistant relève de la politique de confidentialité de son éditeur : Totem Avisé n&apos;y a
              pas accès.
            </p>

            <h4 className="font-semibold mt-4">3.7 Assistant Totem et recherche en langage naturel</h4>
            <p>
              Quand vous posez une question à l&apos;assistant Totem ou à la recherche en langage
              naturel, nous enregistrons le texte de votre question et la réponse, pour afficher
              l&apos;historique de la conversation et vérifier la qualité des réponses. Si vous êtes
              connecté, les informations de votre profil familial utiles à la réponse (prénoms, âges,
              préférences) sont utilisées pour la composer. Des membres habilités de l&apos;équipe
              peuvent relire ces conversations pour corriger une erreur ou améliorer le service.
              N&apos;y indiquez pas d&apos;informations que vous ne souhaitez pas partager (nom de famille,
              adresse, santé…).
            </p>

            <h4 className="font-semibold mt-4">3.8 Tableaux partagés et votes</h4>
            <p>
              Un tableau partagé enregistre votre recherche et la sélection de titres qui en découle.
              Une personne qui ouvre le lien ne voit que la sélection : ni le texte de votre recherche,
              ni le nom que vous avez donné au tableau, ni les données de votre famille (prénoms, âges,
              préférences). L&apos;aperçu du lien affiché par une messagerie reste lui aussi neutre. Pour voter sur un tableau, un participant indique un prénom, visible par
              toutes les personnes qui ont le lien, et reçoit un cookie technique (« totem_votant »,
              12 mois) qui l&apos;identifie de façon anonyme pour ne compter son vote qu&apos;une fois.
              Aucun compte n&apos;est nécessaire.
            </p>
          </CardContent>
        </Card>

        {/* Legal Basis */}
        <Card>
          <CardHeader>
            <CardTitle>4. Bases légales du traitement</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Conformément à l&apos;article 6 du RGPD, nous traitons vos données sur les
              bases légales suivantes :
            </p>

            <div className="overflow-x-auto -mx-2 sm:mx-0">
              <table className="min-w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 pr-4">Traitement</th>
                    <th className="text-left py-2">Base légale</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Gestion de votre compte</td>
                    <td className="py-2">Exécution du contrat</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Publication de vos avis</td>
                    <td className="py-2">Exécution du contrat</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Envoi de newsletters</td>
                    <td className="py-2">Consentement</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Cookies analytiques</td>
                    <td className="py-2">Consentement</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Sécurité du site</td>
                    <td className="py-2">Intérêt légitime</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Amélioration des services</td>
                    <td className="py-2">Intérêt légitime</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Assistant Totem, recherche en langage naturel, tableaux et votes</td>
                    <td className="py-2">Exécution du contrat (conditions d&apos;utilisation)</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Connecteur pour assistants IA</td>
                    <td className="py-2">Intérêt légitime</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Détection des erreurs (sans enregistrement de navigation)</td>
                    <td className="py-2">Intérêt légitime</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Enregistrement de la navigation en cas d&apos;erreur</td>
                    <td className="py-2">Consentement</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4">Réponse aux obligations légales</td>
                    <td className="py-2">Obligation légale</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <p className="mt-4">
              <strong>Intérêt légitime :</strong> notre intérêt légitime consiste à
              assurer le bon fonctionnement et la sécurité de notre site, ainsi qu&apos;à
              améliorer nos services pour mieux répondre aux attentes de nos utilisateurs.
            </p>
          </CardContent>
        </Card>

        {/* Data Usage */}
        <Card>
          <CardHeader>
            <CardTitle>5. Utilisation des données</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>Vos données personnelles sont utilisées pour :</p>
            <ul>
              <li>Créer et gérer votre compte utilisateur</li>
              <li>Personnaliser les recommandations en fonction de l&apos;âge de vos enfants</li>
              <li>Publier vos avis et contributions sur le site</li>
              <li>Sauvegarder vos favoris et listes personnelles</li>
              <li>Vous envoyer des communications (newsletters, mises à jour) si vous y avez consenti</li>
              <li>Répondre à vos demandes de support</li>
              <li>Améliorer nos services et notre site</li>
              <li>Assurer la sécurité et prévenir les fraudes</li>
              <li>Respecter nos obligations légales</li>
            </ul>
            <p>
              <strong>Nous ne vendons jamais vos données personnelles à des tiers.</strong>
            </p>
          </CardContent>
        </Card>

        {/* Data Sharing */}
        <Card>
          <CardHeader>
            <CardTitle>6. Partage des données</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <h4 className="font-semibold">6.1 Données rendues publiques</h4>
            <p>
              Les avis, notes et commentaires que vous publiez sont visibles par tous
              les utilisateurs du site. Votre nom d&apos;affichage (pseudonyme ou prénom)
              sera associé à vos contributions.
            </p>

            <h4 className="font-semibold mt-4">6.2 Sous-traitants</h4>
            <p>
              Nous faisons appel aux prestataires suivants, chacun pour un rôle précis et
              uniquement pour les données nécessaires à ce rôle :
            </p>
            <ul>
              <li>
                <strong>Vercel</strong> (États-Unis) : hébergement du site et journaux de
                connexion ; avec votre accord uniquement, mesure d&apos;audience et de
                performance (Vercel Analytics et Vercel Speed Insights).
              </li>
              <li>
                <strong>Supabase</strong> : base de données (PostgreSQL) qui conserve les
                comptes, les profils familiaux, les avis et les listes, et stockage de
                certaines images du site.
              </li>
              <li>
                <strong>Plausible Analytics</strong> (Union européenne) : mesure d&apos;audience,
                avec votre accord uniquement.
              </li>
              <li>
                <strong>Sentry</strong> : détection des erreurs techniques (message d&apos;erreur,
                navigateur, page concernée). Si vous avez accepté la mesure d&apos;audience, et
                uniquement lorsqu&apos;une erreur survient, un enregistrement de la dernière minute
                de navigation est aussi transmis, avec les textes et les champs de saisie masqués.
              </li>
              <li>
                <strong>Sanity</strong> : gestion des articles du blog ; les images des articles
                sont servies depuis ses serveurs.
              </li>
              <li>
                <strong>Resend</strong> : envoi des e-mails (vérification de votre adresse,
                réinitialisation du mot de passe, transmission des messages du formulaire de
                contact, lettre d&apos;information si vous y êtes inscrit).
              </li>
              <li>
                <strong>Google</strong> (si vous choisissez la connexion Google) : authentification.
              </li>
              <li>
                <strong>Un prestataire d&apos;intelligence artificielle</strong> : rédaction des
                réponses de l&apos;assistant Totem et interprétation de la recherche en langage
                naturel, lorsque vous utilisez ces fonctions. Il reçoit le texte de votre
                question et, si vous êtes connecté, les informations de votre profil familial
                utiles à la réponse (prénoms, âges, préférences).
              </li>
            </ul>
            <p>
              Ces prestataires sont contractuellement tenus de protéger vos données
              conformément au RGPD.
            </p>
            <p>
              Certaines images (affiches, visuels de jeux, illustrations d&apos;actualité) sont
              chargées directement depuis les serveurs d&apos;images de nos bases de données de
              films et de jeux, ou depuis les sites des médias cités : comme pour toute image
              affichée sur le web, ces serveurs reçoivent alors votre adresse IP.
            </p>

            <h4 className="font-semibold mt-4">6.3 Transferts hors UE</h4>
            <p>
              Certains de nos prestataires sont situés aux États-Unis. Ces transferts
              sont encadrés par des clauses contractuelles types (CCT) approuvées par
              la Commission européenne, garantissant un niveau de protection adéquat.
            </p>

            <h4 className="font-semibold mt-4">6.4 Autorités</h4>
            <p>
              Nous pouvons divulguer vos données aux autorités compétentes si la loi
              l&apos;exige ou en cas de décision judiciaire.
            </p>
          </CardContent>
        </Card>

        {/* Data Retention */}
        <Card>
          <CardHeader>
            <CardTitle>7. Durée de conservation</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>Nous conservons vos données selon les durées suivantes :</p>

            <div className="overflow-x-auto -mx-2 sm:mx-0">
              <table className="min-w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="text-left py-2 pr-4">Type de données</th>
                    <th className="text-left py-2">Durée de conservation</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Données de compte</td>
                    <td className="py-2">Jusqu&apos;à la suppression du compte, effacées immédiatement et en une seule fois</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Avis et contributions</td>
                    <td className="py-2">Jusqu&apos;à leur suppression par vous, ou avec votre compte</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Conversations avec l&apos;assistant Totem</td>
                    <td className="py-2">Jusqu&apos;à la suppression du compte ; 12 mois après le dernier message pour une conversation sans compte</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Recherches en langage naturel</td>
                    <td className="py-2">90 jours</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Tableaux partagés et votes</td>
                    <td className="py-2">Lien de partage : 30 jours, puis le tableau est supprimé ; tableau enregistré : jusqu&apos;à sa suppression ; les votes suivent le tableau</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Statistiques du connecteur pour assistants IA</td>
                    <td className="py-2">Comptages par jour, sans donnée personnelle</td>
                  </tr>
                  <tr className="border-b">
                    <td className="py-2 pr-4">Données de navigation (cookies)</td>
                    <td className="py-2">13 mois maximum</td>
                  </tr>
                  <tr>
                    <td className="py-2 pr-4">Journaux de sécurité</td>
                    <td className="py-2">1 an</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm">
              Les suppressions automatiques s&apos;exécutent chaque nuit : une donnée arrivée au terme de sa
              durée de conservation est effacée au plus tard le lendemain.
            </p>
          </CardContent>
        </Card>

        {/* Cookies */}
        <Card>
          <CardHeader>
            <CardTitle>8. Cookies</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>Notre site utilise des cookies. Pour plus de détails, consultez notre :</p>
            <Link
              href="/cookies"
              className="inline-flex items-center gap-2 text-green-600 hover:underline font-medium not-prose"
            >
              <FileText className="h-4 w-4" />
              Politique de gestion des cookies
            </Link>

            <h4 className="font-semibold mt-4">Résumé des cookies utilisés :</h4>
            <ul>
              <li>
                <strong>Cookies essentiels :</strong> nécessaires au fonctionnement
                (session, sécurité). Pas de consentement requis.
              </li>
              <li>
                <strong>Mesure d’audience et de performance :</strong> Plausible,
                Vercel Analytics et Vercel Speed Insights mesurent l’utilisation
                et les performances du site, uniquement avec votre accord.
                Ces outils fonctionnent sans cookies publicitaires.
              </li>
            </ul>
            <p>
              Vous pouvez modifier vos préférences de cookies à tout moment via notre
              page de gestion des cookies ou via le lien « Cookies » en bas de page.
            </p>
          </CardContent>
        </Card>

        {/* Minors */}
        <Card>
          <CardHeader>
            <CardTitle>9. Protection des mineurs</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              <strong>Notre site est destiné aux parents et adultes.</strong> La création
              d&apos;un compte est réservée aux personnes de 18 ans et plus.
            </p>
            <p>
              Conformément à l&apos;article 8 du RGPD et à l&apos;article 45 de la loi Informatique
              et Libertés, le traitement des données personnelles d&apos;un enfant de moins
              de 15 ans n&apos;est licite que si le consentement est donné par le titulaire
              de l&apos;autorité parentale.
            </p>
            <p>
              Les données relatives aux enfants (prénom, âge, réactions) sont saisies
              par les parents dans le cadre de la fonctionnalité « Ma famille » et restent
              sous leur contrôle total. Ces données ne sont jamais partagées publiquement ni
              affichées sur un tableau partagé ; elles ne sont transmises à notre prestataire
              d&apos;intelligence artificielle que lorsque vous utilisez l&apos;assistant Totem ou la
              recherche en langage naturel en étant connecté.
            </p>
            <p>
              Si vous êtes parent et souhaitez supprimer les données de vos enfants,
              vous pouvez le faire directement depuis votre espace « Profil » ou nous
              contacter.
            </p>
          </CardContent>
        </Card>

        {/* User Rights */}
        <Card>
          <CardHeader>
            <CardTitle>10. Vos droits</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Conformément au RGPD, vous disposez des droits suivants sur vos données
              personnelles :
            </p>
            <ul>
              <li>
                <strong>Droit d&apos;accès (art. 15) :</strong> obtenir la confirmation que
                vos données sont traitées et en recevoir une copie.
              </li>
              <li>
                <strong>Droit de rectification (art. 16) :</strong> corriger vos données
                inexactes ou incomplètes.
              </li>
              <li>
                <strong>Droit à l&apos;effacement (art. 17) :</strong> demander la suppression
                de vos données (« droit à l&apos;oubli »).
              </li>
              <li>
                <strong>Droit à la limitation (art. 18) :</strong> limiter le traitement
                de vos données dans certains cas.
              </li>
              <li>
                <strong>Droit à la portabilité (art. 20) :</strong> recevoir vos données
                dans un format structuré et lisible par machine.
              </li>
              <li>
                <strong>Droit d&apos;opposition (art. 21) :</strong> vous opposer au traitement
                de vos données, notamment pour le marketing.
              </li>
              <li>
                <strong>Droit de retirer votre consentement :</strong> à tout moment,
                sans affecter la licéité du traitement antérieur.
              </li>
            </ul>

            <h4 className="font-semibold mt-4">Comment exercer vos droits ?</h4>
            <ul>
              <li>
                <strong>En ligne :</strong> via votre espace « Profil » pour modifier
                ou supprimer vos données
              </li>
              <li>
                <strong>Par e-mail :</strong> {contactEmail}
              </li>
            </ul>
            <p>
              Nous répondrons à votre demande dans un délai d&apos;un mois. Ce délai peut
              être prolongé de deux mois en cas de demande complexe.
            </p>
          </CardContent>
        </Card>

        {/* CNIL */}
        <Card>
          <CardHeader>
            <CardTitle>11. Réclamation auprès de la CNIL</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Si vous estimez que le traitement de vos données personnelles constitue
              une violation du RGPD, vous avez le droit d&apos;introduire une réclamation
              auprès de la CNIL :
            </p>
            <div className="bg-gray-50 p-4 rounded-lg not-prose">
              <p className="font-semibold">Commission nationale de l&apos;informatique et des libertés (CNIL)</p>
              <p className="text-sm text-gray-600">3 place de Fontenoy</p>
              <p className="text-sm text-gray-600">TSA 80715</p>
              <p className="text-sm text-gray-600">75334 PARIS CEDEX 07</p>
              <a
                href="https://www.cnil.fr"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm text-green-600 hover:underline mt-2"
              >
                www.cnil.fr
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </CardContent>
        </Card>

        {/* Security */}
        <Card>
          <CardHeader>
            <CardTitle>12. Sécurité des données</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Nous mettons en œuvre des mesures techniques et organisationnelles
              appropriées pour protéger vos données :
            </p>
            <ul>
              <li>Chiffrement des données en transit (HTTPS/TLS)</li>
              <li>Chiffrement des mots de passe (bcrypt)</li>
              <li>Accès restreint aux données (principe du moindre privilège)</li>
              <li>Sauvegardes régulières</li>
              <li>Surveillance et détection des intrusions</li>
            </ul>
            <p>
              En cas de violation de données susceptible d&apos;engendrer un risque élevé
              pour vos droits et libertés, nous vous en informerons dans les meilleurs
              délais, conformément à l&apos;article 34 du RGPD.
            </p>
          </CardContent>
        </Card>

        {/* Updates */}
        <Card>
          <CardHeader>
            <CardTitle>13. Modifications de cette politique</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Nous pouvons modifier cette politique de confidentialité à tout moment.
              Les modifications importantes seront notifiées par e-mail ou via une
              notification sur le site.
            </p>
            <p>
              Nous vous encourageons à consulter régulièrement cette page. La date de
              dernière mise à jour est indiquée en haut de ce document.
            </p>
          </CardContent>
        </Card>

        {/* Contact */}
        <Card>
          <CardHeader>
            <CardTitle>14. Contact</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-gray max-w-none">
            <p>
              Pour toute question concernant cette politique de confidentialité ou
              vos données personnelles, contactez-nous :
            </p>
            <div className="not-prose mt-4">
              <a
                href={`mailto:${contactEmail}`}
                className="inline-flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 transition-colors"
              >
                <Mail className="h-4 w-4" />
                {contactEmail}
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
