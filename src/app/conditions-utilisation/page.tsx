import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import Link from "next/link"
import { LEGAL_IDENTITY, publisherLabel } from "@/lib/legal-identity"

// Conditions générales d'utilisation. Written 17 Dec 2026 (connector listing:
// the ChatGPT directory requires a terms page). Legal text: Xavier signs it
// off before it ships, and any later change moves LAST_UPDATE.
//
// Rendered text never names a third-party service or the AI provider behind
// the site (CLAUDE.md naming rule): « assistants d'intelligence artificielle
// tiers », never a product name.

export const LAST_UPDATE = "17 décembre 2026"

export const metadata = {
  title: "Conditions d'utilisation — Totem Avisé",
  description:
    "Conditions d'utilisation de Totem Avisé : accès au site, compte, avis et contributions, fonctions d'intelligence artificielle, connecteur pour assistants, responsabilité.",
  alternates: { canonical: "/conditions-utilisation" },
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="prose prose-gray max-w-none">{children}</CardContent>
    </Card>
  )
}

export default function ConditionsUtilisationPage() {
  const { contactEmail } = LEGAL_IDENTITY

  return (
    <div className="container mx-auto px-4 py-12 max-w-4xl">
      <div className="text-center mb-12">
        <h1 className="text-3xl font-bold text-gray-900 mb-4">Conditions d&apos;utilisation</h1>
        <p className="text-gray-600 max-w-2xl mx-auto">
          Les règles qui s&apos;appliquent quand vous utilisez Totem Avisé, avec ou sans compte.
        </p>
      </div>

      <div className="space-y-6">
        <Section title="1. Objet">
          <p>
            Totem Avisé (totemavise.com) est un guide qui aide les parents à choisir les films,
            séries et jeux vidéo de leurs enfants : âge conseillé, indicateurs de contenu, points
            de vigilance, sélections et outils pour la famille.
          </p>
          <p>
            Ces conditions s&apos;appliquent à toute personne qui consulte le site ou utilise ses
            services, y compris le connecteur pour assistants d&apos;intelligence artificielle
            (article 9). En utilisant le site, vous les acceptez. Si vous ne les acceptez pas,
            n&apos;utilisez pas le site.
          </p>
          <p>
            Le site est édité par {publisherLabel()}. Les informations sur l&apos;éditeur et
            l&apos;hébergeur figurent dans les{" "}
            <Link href="/mentions-legales">mentions légales</Link>.
          </p>
        </Section>

        <Section title="2. Accès au site">
          <p>
            Le site est gratuit et accessible sans compte. Certaines fonctions (profils de la
            famille, recommandations personnalisées, listes, avis) demandent un compte.
          </p>
          <p>
            Nous faisons notre possible pour que le site reste disponible, sans pouvoir le garantir.
            Nous pouvons suspendre, modifier ou arrêter tout ou partie du site, notamment pour la
            maintenance, la sécurité ou l&apos;évolution des services. Certaines fonctions peuvent
            être ouvertes d&apos;abord à une partie des utilisateurs.
          </p>
        </Section>

        <Section title="3. Votre compte">
          <ul>
            <li>La création d&apos;un compte est réservée aux personnes de 18 ans et plus.</li>
            <li>
              Les informations que vous donnez doivent être exactes. Vous êtes responsable de la
              confidentialité de votre mot de passe et de ce qui est fait depuis votre compte.
            </li>
            <li>
              Les profils des membres de la famille (prénom, année de naissance, préférences,
              réactions) sont saisis par le parent, qui en garde le contrôle : il peut les modifier
              ou les supprimer à tout moment.
            </li>
            <li>
              Vous pouvez supprimer votre compte depuis votre espace « Profil ». Ses données sont
              alors effacées dans les conditions de la{" "}
              <Link href="/confidentialite">politique de confidentialité</Link>.
            </li>
            <li>
              Nous pouvons suspendre ou supprimer un compte qui ne respecte pas ces conditions,
              après vous en avoir informé quand c&apos;est possible.
            </li>
          </ul>
        </Section>

        <Section title="4. Ce que valent nos âges et nos analyses">
          <p>
            L&apos;âge conseillé et les indicateurs de contenu sont des <strong>repères
            généraux</strong>. Ils ne tiennent pas compte de la sensibilité propre à chaque enfant
            et ne remplacent ni le jugement des parents ni les classifications officielles (CNC au
            cinéma, signalétique jeunesse sous le contrôle de l&apos;Arcom à la télévision, PEGI
            pour les jeux vidéo).
          </p>
          <p>
            Les analyses sont automatisées, selon les critères publiés dans{" "}
            <Link href="/notre-methode">notre méthode</Link>, puis ajustées par les retours des
            familles et les corrections signalées. Un âge marqué « provisoire » ou « à confirmer »
            est une estimation en attente d&apos;analyse.
            Malgré notre attention, une erreur reste possible : si vous en voyez une, signalez-la
            depuis la fiche ou par la page <Link href="/contact">contact</Link>.
          </p>
          <p>
            La décision de laisser un enfant regarder ou jouer appartient aux parents ou aux
            adultes qui en ont la responsabilité.
          </p>
        </Section>

        <Section title="5. Les fonctions d'intelligence artificielle">
          <p>
            L&apos;assistant Totem et la recherche en langage naturel produisent des réponses et des
            sélections composées automatiquement à partir de notre catalogue. Ces réponses peuvent
            contenir des erreurs ou des oublis : vérifiez les informations importantes sur la fiche
            du titre.
          </p>
          <ul>
            <li>
              N&apos;y saisissez pas d&apos;informations sensibles (santé, coordonnées, données
              d&apos;identification) sur vous ou sur vos enfants.
            </li>
            <li>
              Ces fonctions ne sont pas un service d&apos;écoute ou d&apos;urgence. Si vous ou un
              enfant êtes en danger, appelez le 3114 (prévention du suicide), le 119 (enfance en
              danger) ou le 112.
            </li>
            <li>
              Des limites d&apos;usage s&apos;appliquent (nombre de messages ou de recherches) pour
              garder le service disponible pour tous.
            </li>
          </ul>
        </Section>

        <Section title="6. Vos avis et contributions">
          <p>
            Vous pouvez publier des avis, voter sur un âge conseillé, réagir à un titre ou nous
            proposer une correction. Vous restez responsable de ce que vous publiez. Il est interdit
            de publier un contenu :
          </p>
          <ul>
            <li>illicite, injurieux, diffamatoire, haineux, violent ou à caractère sexuel ;</li>
            <li>
              qui révèle des informations personnelles sur un tiers, en particulier sur un enfant
              (nom complet, école, adresse, photo) ;
            </li>
            <li>
              qui dévoile l&apos;intrigue sans prévenir, fait de la publicité ou renvoie vers des
              copies illégales d&apos;une œuvre ;
            </li>
            <li>qui usurpe l&apos;identité d&apos;une autre personne.</li>
          </ul>
          <p>
            Chaque avis peut être signalé. Nous pouvons modérer, masquer ou supprimer un contenu qui
            ne respecte pas ces règles, avec ou sans signalement.
          </p>
          <p>
            En publiant un avis, vous autorisez Totem Avisé à l&apos;afficher sur le site, sans
            contrepartie, tant qu&apos;il y reste publié. Vous pouvez le supprimer à tout moment.
          </p>
        </Section>

        <Section title="7. Les tableaux partagés et les votes">
          <p>
            Une sélection peut être partagée par un lien. Toute personne qui reçoit ce lien peut la
            voir, tant qu&apos;il est valable ; un lien de partage expire après 30 jours. Les
            personnes qui ouvrent le lien voient la sélection, mais pas votre recherche, le nom
            privé du tableau ni les informations sur votre famille.
          </p>
          <p>
            Les personnes qui votent sur un tableau partagé indiquent un prénom, visible par les
            autres participants. N&apos;utilisez pas le nom complet d&apos;un enfant.
          </p>
        </Section>

        <Section title="8. Usages interdits">
          <p>Il est interdit :</p>
          <ul>
            <li>
              d&apos;extraire de façon systématique ou massive le contenu du site (aspiration,
              copie de la base de données), sauf par les accès prévus à cet effet et dans leurs
              limites ;
            </li>
            <li>
              de contourner les limites d&apos;usage, les contrôles d&apos;accès ou les mesures de
              sécurité, ou de perturber le fonctionnement du site ;
            </li>
            <li>
              d&apos;utiliser le site pour une activité illégale ou pour porter atteinte aux droits
              d&apos;autrui.
            </li>
          </ul>
        </Section>

        <Section title="9. Le connecteur pour assistants d'intelligence artificielle">
          <p>
            Totem Avisé propose un connecteur public, en lecture seule et sans compte, qui permet à
            des assistants d&apos;intelligence artificielle tiers de consulter notre catalogue :
            recherche d&apos;un titre, verdict d&apos;âge, sélection par âge.
          </p>
          <ul>
            <li>
              Les réponses du connecteur sont les mêmes repères que sur le site (article 4). Elles
              indiquent leur source et le lien vers la fiche, qu&apos;il convient de conserver
              quand l&apos;information est reprise.
            </li>
            <li>
              L&apos;assistant que vous utilisez est un service tiers, avec ses propres conditions
              et sa propre politique de confidentialité. Il peut reformuler, résumer ou mal
              interpréter nos réponses : la fiche sur totemavise.com fait foi.
            </li>
            <li>
              Le connecteur est soumis à des limites de débit. Il ne doit pas servir à copier le
              catalogue en masse.
            </li>
          </ul>
        </Section>

        <Section title="10. Propriété intellectuelle">
          <p>
            Les textes, analyses, indicateurs, sélections, la marque, le logo et la présentation du
            site appartiennent à Totem Avisé. Vous pouvez citer une analyse avec un lien vers la
            fiche ; toute autre reproduction demande notre accord.
          </p>
          <p>
            Les affiches, images et titres des œuvres appartiennent à leurs ayants droit. Ils sont
            reproduits à des fins d&apos;information sur les œuvres présentées.
          </p>
        </Section>

        <Section title="11. Responsabilité">
          <p>
            Les informations du site sont fournies à titre indicatif. Dans les limites permises par
            la loi, Totem Avisé ne peut être tenu responsable d&apos;une décision prise sur leur
            base, d&apos;une interruption du service ou du contenu des sites vers lesquels il
            renvoie. Rien dans ces conditions ne limite les droits que la loi vous accorde en tant
            que consommateur.
          </p>
        </Section>

        <Section title="12. Données personnelles">
          <p>
            La façon dont nous traitons vos données, les durées de conservation et vos droits sont
            décrits dans la <Link href="/confidentialite">politique de confidentialité</Link> et la{" "}
            <Link href="/cookies">politique de cookies</Link>.
          </p>
        </Section>

        <Section title="13. Modification des conditions">
          <p>
            Nous pouvons modifier ces conditions, notamment quand le site évolue. La date de mise à
            jour figure en bas de cette page. En cas de changement important, nous vous en
            informons sur le site ou par courriel si vous avez un compte, avant son entrée en
            vigueur.
          </p>
        </Section>

        <Section title="14. Droit applicable et contact">
          <p>
            Ces conditions sont soumises au droit français. En cas de litige, nous vous invitons à
            nous écrire d&apos;abord pour chercher une solution amiable. À défaut, les tribunaux
            compétents sont ceux désignés par la loi.
          </p>
          <p>
            Pour toute question : <a href={`mailto:${contactEmail}`}>{contactEmail}</a> ou la page{" "}
            <Link href="/contact">contact</Link>.
          </p>
        </Section>

        <p className="text-sm text-gray-500 text-center pt-4">
          <strong>Dernière mise à jour :</strong> {LAST_UPDATE}
        </p>
      </div>
    </div>
  )
}
