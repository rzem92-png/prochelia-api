export const HOME_SERVICES_CATALOG_VERSION = "2026-12-17.1";

const entries = [
  {
    code: "MENAGE",
    label: "Ménage et entretien du domicile",
    summary: "Entretien courant des pièces et surfaces, selon le périmètre défini avec le client.",
    risk_level: "STANDARD",
    requires_qualification_check: false,
    requires_human_review: false
  },
  {
    code: "REPASSAGE",
    label: "Repassage et entretien du linge",
    summary: "Repassage, pliage et organisation du linge au domicile.",
    risk_level: "STANDARD",
    requires_qualification_check: false,
    requires_human_review: false
  },
  {
    code: "JARDINAGE",
    label: "Jardinage courant",
    summary: "Entretien courant des espaces verts, hors travaux spécialisés non justifiés.",
    risk_level: "CONTROLLED",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "BRICOLAGE",
    label: "Petit bricolage",
    summary: "Petites réparations et montage ne relevant pas d'un métier réglementé.",
    risk_level: "CONTROLLED",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "TRAVAUX_SPECIALISES",
    label: "Travaux techniques spécialisés",
    summary: "Interventions techniques uniquement après vérification des qualifications, assurances et autorisations applicables.",
    risk_level: "HIGH",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "COURSES_LIVRAISON",
    label: "Courses et livraisons de proximité",
    summary: "Achats et livraisons non réglementés, avec consignes et justificatifs proportionnés.",
    risk_level: "CONTROLLED",
    requires_qualification_check: false,
    requires_human_review: true
  },
  {
    code: "AIDE_QUOTIDIENNE",
    label: "Aide à la vie quotidienne",
    summary: "Aide non médicale, dans les limites du service déclaré et des compétences vérifiées.",
    risk_level: "HIGH",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "ACCOMPAGNEMENT",
    label: "Accompagnement de proximité",
    summary: "Accompagnement non médical ; transport réglementé et actes de soins exclus de ce catalogue.",
    risk_level: "HIGH",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "GARDE_ENFANTS",
    label: "Garde et accompagnement d'enfants",
    summary: "Activité soumise à vérification préalable des conditions légales, qualifications et protections des mineurs.",
    risk_level: "HIGH",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "GARDE_ANIMAUX",
    label: "Garde et promenade d'animaux",
    summary: "Garde et promenade selon les capacités, consignes et conditions de sécurité convenues.",
    risk_level: "CONTROLLED",
    requires_qualification_check: false,
    requires_human_review: true
  },
  {
    code: "PREPARATION_REPAS",
    label: "Préparation de repas au domicile",
    summary: "Préparation courante selon les allergies, consignes alimentaires et règles d'hygiène communiquées.",
    risk_level: "CONTROLLED",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "ASSISTANCE_ADMIN",
    label: "Assistance administrative",
    summary: "Aide matérielle aux démarches ; pas de représentation juridique ni de conseil réglementé.",
    risk_level: "CONTROLLED",
    requires_qualification_check: false,
    requires_human_review: true
  },
  {
    code: "ASSISTANCE_NUMERIQUE",
    label: "Assistance numérique",
    summary: "Aide à l'utilisation d'équipements et services numériques sans collecte de mots de passe.",
    risk_level: "CONTROLLED",
    requires_qualification_check: false,
    requires_human_review: false
  },
  {
    code: "SOUTIEN_SCOLAIRE",
    label: "Soutien scolaire",
    summary: "Accompagnement pédagogique adapté à l'âge et au niveau, avec protections renforcées des mineurs.",
    risk_level: "HIGH",
    requires_qualification_check: true,
    requires_human_review: true
  },
  {
    code: "NETTOYAGE_AUTO",
    label: "Nettoyage de véhicules",
    summary: "Nettoyage courant, hors réparation ou intervention mécanique.",
    risk_level: "STANDARD",
    requires_qualification_check: false,
    requires_human_review: false
  },
  {
    code: "DEMENAGEMENT",
    label: "Aide au déménagement",
    summary: "Aide à la manutention légère, sous réserve de capacité, assurance et conditions de sécurité.",
    risk_level: "CONTROLLED",
    requires_qualification_check: true,
    requires_human_review: true
  }
];

export const HOME_SERVICES_CATALOG = Object.freeze(entries.map((entry) => Object.freeze(entry)));

export function getHomeServicesCatalog() {
  return {
    version: HOME_SERVICES_CATALOG_VERSION,
    mode: "CATALOG_ONLY",
    execution_enabled: false,
    availability_confirmed: false,
    human_validation_required: true,
    exclusions: [
      "Actes médicaux, soins et actes réservés à des professionnels autorisés",
      "Transport réglementé et prestations VTC, traités dans un parcours distinct",
      "Conseil juridique, représentation réglementée et conseil financier",
      "Travaux réglementés sans vérification préalable des qualifications et assurances"
    ],
    services: HOME_SERVICES_CATALOG
  };
}
