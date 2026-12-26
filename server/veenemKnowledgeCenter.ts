/**
 * CENTRE DE CONNAISSANCES AFRICAINES, CULTURELLES, LINGUISTIQUES & SCIENTIFIQUES
 * VEENEM 10/10 — BlocMonde TV 26 (BMT26)
 *
 * Base documentaire structurée, vérifiable et actualisable couvrant :
 * - Burkina Faso, Mali, Niger, Confédération AES, Afrique de l'Ouest/Centrale/Nord
 * - Civilisations, royaumes, empires et personnalités historiques africaines
 * - Langues nationales prioritaires : Mooré, Dioula, Fulfuldé, Gulmancema, Bissa, Dagara, Lobiri, Lyélé
 * - Expressions, prénoms, patronymes et proverbes
 * - Économie, agriculture, ressources naturelles, industrie, éducation et technologies africaines
 * - Centre scientifique et technologique (IA, informatique, cybersécurité défensive, télécoms, énergie, santé, maths, physique, chimie, astronomie)
 */

export type KnowledgeDomainId =
  | "burkina_faso"
  | "mali"
  | "niger"
  | "aes_confederation"
  | "africa_regions"
  | "african_history"
  | "economy_resources"
  | "culture_languages"
  | "names_patronyms"
  | "science_tech";

export interface KnowledgeEntry {
  id: string;
  domain: KnowledgeDomainId;
  title: string;
  summary: string;
  facts: string[];
  keywords: string[];
  languageCode?: string;
  sourceLabel: string;
  verificationLevel: "officielle" | "academique" | "encyclopedique";
  updatedAt: string;
}

const UPDATED_AT = "2026-12-20";

export const VEENEM_KNOWLEDGE_BASE: KnowledgeEntry[] = [
  // ============ BURKINA FASO ============
  {
    id: "bf_profile",
    domain: "burkina_faso",
    title: "Burkina Faso — Repères institutionnels et géographiques",
    summary: "Pays d'Afrique de l'Ouest sans littoral, situé au cœur du Sahel, membre fondateur de la Confédération des États du Sahel (AES).",
    facts: [
      "Capitale : Ouagadougou ; capitale économique et deuxième ville : Bobo-Dioulasso.",
      "Le nom « Burkina Faso » signifie « Pays des hommes intègres » (en mooré « burkina » = intègre, en dioula « faso » = patrie/maison du père).",
      "Adopté le 4 août 1984 en remplacement de la Haute-Volta.",
      "Devise nationale : « La Patrie ou la Mort, nous vaincrons » (rétablie en 2024).",
      "Principales langues nationales parlées : mooré, dioula, fulfuldé, gulmancema, bissa, dagara, lobiri, lyélé, bamu/bobo, kasséna, etc.",
      "Langue de travail officielle (Constitution révisée 2023) : les langues nationales sont langues officielles ; le français et l'anglais sont langues de travail.",
    ],
    keywords: ["burkina", "faso", "ouagadougou", "bobo-dioulasso", "haute-volta", "langues officielles", "patrie", "capitale"],
    sourceLabel: "Constitution du Burkina Faso / Archives historiques publiques",
    verificationLevel: "officielle",
    updatedAt: UPDATED_AT,
  },
  {
    id: "bf_sankara",
    domain: "african_history",
    title: "Thomas Sankara (1949–1987)",
    summary: "Homme d'État burkinabè, président du Conseil national de la Révolution (1983–1987), figure majeure du panafricanisme et de l'intégrité publique.",
    facts: [
      "Né le 21 décembre 1949 à Yako, assassiné le 15 octobre 1987 à Ouagadougou.",
      "Promoteur de la souveraineté alimentaire (« Consommons burkinabè »), de la vaccination massive, de l'alphabétisation et du reboisement.",
      "Défenseur de l'émancipation des femmes et de l'annulation de la dette injuste en Afrique (discours d'Addis-Abeba, 29 juillet 1987).",
      "Il rebaptisa la Haute-Volta en Burkina Faso le 4 août 1984.",
    ],
    keywords: ["thomas sankara", "sankara", "yako", "révolution", "1983", "1987", "panafricanisme", "addis-abeba"],
    sourceLabel: "Archives publiques du Burkina Faso / Discours d'Addis-Abeba (1987)",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "bf_yennenga",
    domain: "african_history",
    title: "Princesse Yennenga et origine des royaumes mossi",
    summary: "Figure fondatrice légendaire de l'histoire du Burkina Faso, guerrière et mère d'Ouédraogo, fondateur de la lignée des royaumes moosé.",
    facts: [
      "Fille du Naba Nedega, roi de Gambaga (actuel Ghana), réputée pour son courage et sa maîtrise équestre.",
      "De son union avec le chasseur Rialé naquit Ouédraogo (« étalon » en mooré), ancêtre des Moogho Naba.",
      "Son héritage symbolise le courage, la noblesse et la dignité féminine ; l'Étalon de Yennenga est le grand prix du FESPACO à Ouagadougou.",
    ],
    keywords: ["yennenga", "ouédraogo", "rialé", "mossi", "moosé", "fespaco", "étalon", "gambaga", "moogho naba"],
    sourceLabel: "Tradition orale moaga / Historiographie ouest-africaine",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "bf_agriculture_mining",
    domain: "economy_resources",
    title: "Économie, agriculture et ressources naturelles du Burkina Faso",
    summary: "Économie reposant sur le secteur primaire (agriculture, élevage, coton) et les ressources extractives (or, manganèse, zinc).",
    facts: [
      "Cultures vivrières clés : sorgho, mil, maïs, riz, niébé et arachide.",
      "Cultures de rente : coton, sésame, karité et anacarde.",
      "Ressource minière principale : l'or, complétée par des gisements de manganèse (Tambao), zinc et calcaire.",
      "Défis structurels : souveraineté alimentaire, maîtrise de l'eau, transformation locale et accès à l'énergie solaire.",
    ],
    keywords: ["économie", "agriculture", "coton", "or", "karité", "sésame", "tambao", "ressources", "industrie"],
    sourceLabel: "Institutions économiques régionales / BCEAO / Données publiques",
    verificationLevel: "officielle",
    updatedAt: UPDATED_AT,
  },

  // ============ MALI ============
  {
    id: "mali_profile",
    domain: "mali",
    title: "Mali — Repères géographiques, culturels et historiques",
    summary: "Vaste pays sahélien d'Afrique de l'Ouest, héritier des grands empires du Ghana, du Mali et Songhaï, membre fondateur de l'AES.",
    facts: [
      "Capitale : Bamako, traversée par le fleuve Niger.",
      "Villes historiques majeures : Tombouctou (manuscrits anciens et université de Sankoré), Djenné (Grande Mosquée en banco), Gao.",
      "Langues nationales majeures : bambara, fulfuldé, songhaï, tamasheq, dogon, soninké, malinké, bobo, etc.",
      "Ressources principales : or, coton, élevage, agriculture irriguée (Office du Niger).",
    ],
    keywords: ["mali", "bamako", "tombouctou", "djenné", "gao", "sankoré", "fleuve niger", "office du niger", "bambara"],
    sourceLabel: "UNESCO / Archives historiques d'Afrique de l'Ouest",
    verificationLevel: "officielle",
    updatedAt: UPDATED_AT,
  },
  {
    id: "empire_mali_songhai",
    domain: "african_history",
    title: "Empires du Ghana, du Mali et Songhaï",
    summary: "Trois grands empires médiévaux ouest-africains ayant marqué l'histoire mondiale par leur organisation politique, le commerce transsaharien et le savoir.",
    facts: [
      "Empire du Ghana (Wagadou) : puissance soninké prospère grâce au commerce de l'or et du sel (VIIIe–XIe siècle).",
      "Empire du Mali : fondé par Soundiata Keïta au XIIIe siècle (Charte de Kouroukan Fouga) ; apogée sous Kankou Moussa (Mansa Moussa, XIVe siècle).",
      "Empire Songhaï : apogée sous Sonni Ali Ber puis Askia Mohamed (XVe–XVIe siècle), rayonnant de Gao à Tombouctou.",
    ],
    keywords: ["empire", "ghana", "wagadou", "mali", "songhaï", "soundiata", "kankou moussa", "mansa moussa", "askia", "kouroukan fouga"],
    sourceLabel: "Histoire générale de l'Afrique (UNESCO)",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },

  // ============ NIGER ============
  {
    id: "niger_profile",
    domain: "niger",
    title: "Niger — Repères géographiques et économiques",
    summary: "Pays sahélien stratégique d'Afrique de l'Ouest, membre fondateur de la Confédération des États du Sahel (AES).",
    facts: [
      "Capitale : Niamey, située sur les rives du fleuve Niger.",
      "Principales régions culturelles et historiques : Agadez (carrefour saharien, classé UNESCO), Zinder, Maradi, Tahoua, Tillabéri.",
      "Principales langues nationales : haoussa, zarma-songhaï, tamasheq, fulfuldé, kanouri, toubou, arabe, gourmantché.",
      "Ressources naturelles majeures : uranium, pétrole, or, charbon, élevage et agriculture (mil, niébé, oignon violet de Galmi).",
    ],
    keywords: ["niger", "niamey", "agadez", "zinder", "maradi", "uranium", "haoussa", "zarma", "galmi"],
    sourceLabel: "Données géographiques publiques / UNESCO",
    verificationLevel: "officielle",
    updatedAt: UPDATED_AT,
  },

  // ============ CONFÉDÉRATION AES ============
  {
    id: "aes_confederation",
    domain: "aes_confederation",
    title: "Confédération des États du Sahel (AES)",
    summary: "Alliance et confédération regroupant le Burkina Faso, le Mali et le Niger pour la coopération sécuritaire, économique et diplomatique.",
    facts: [
      "Charte du Liptako-Gourma signée le 16 septembre 2023 à Bamako instituant l'Alliance des États du Sahel (AES).",
      "Transformation en Confédération des États du Sahel actée lors du premier sommet des chefs d'État à Niamey le 6 juillet 2024.",
      "Objectifs stratégiques : défense collective, souveraineté économique et monétaire, libre circulation des personnes, infrastructures communes et coopération technologique.",
      "Les trois États membres ont notifié leur retrait de la CEDEAO en janvier 2024, effectif un an plus tard.",
    ],
    keywords: ["aes", "sahel", "liptako-gourma", "confédération", "niamey", "bamako", "ouagadougou", "cedeao", "souveraineté"],
    sourceLabel: "Charte du Liptako-Gourma (2023) / Communiqué officiel du Sommet de Niamey (2024)",
    verificationLevel: "officielle",
    updatedAt: UPDATED_AT,
  },

  // ============ AFRIQUE RÉGIONS & CIVILISATIONS ============
  {
    id: "africa_regions_overview",
    domain: "africa_regions",
    title: "Sous-régions africaines : Ouest, Centrale et Nord",
    summary: "Panorama géographique et économique des grandes régions du continent africain.",
    facts: [
      "Afrique de l'Ouest : espace sahélien et côtier riche en ressources agricoles (cacao, coton, riz) et minières (or, bauxite, uranium, pétrole).",
      "Afrique centrale : bassin du Congo, deuxième plus grand poumon forestier mondial, grand potentiel hydroélectrique et minier (cobalt, cuivre, manganèse).",
      "Afrique du Nord : carrefour méditerranéen et saharien, fort potentiel solaire, gazier, industriel et universitaire.",
      "Autres civilisations historiques majeures : Égypte pharaonique, Nubie/Koush, Royaume du Kongo, Empire du Kanem-Bornou, Royaume d'Aksoum, Grand Zimbabwe.",
    ],
    keywords: ["afrique de l'ouest", "afrique centrale", "afrique du nord", "kongo", "kanem-bornou", "koush", "aksoûm", "zimbabwe", "bassin du congo"],
    sourceLabel: "Histoire générale de l'Afrique (UNESCO) / Géographie africaine",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "africa_tech_education",
    domain: "economy_resources",
    title: "Éducation, énergie et technologies africaines",
    summary: "Dynamiques continentales en matière de numérique, de paiements mobiles, d'énergies renouvelables et d'innovation.",
    facts: [
      "L'Afrique de l'Ouest et l'Afrique de l'Est sont pionnières mondiales du mobile money et de l'inclusion financière numérique.",
      "Le Sahel dispose de l'un des potentiels d'ensoleillement les plus élevés au monde (souvent supérieur à 5,5 kWh/m²/jour), favorable au solaire photovoltaïque et aux mini-réseaux ruraux.",
      "Priorités technologiques souveraines : cybersécurité défensive, IA adaptée aux langues locales, agritech, télémédecine et centres de données régionaux.",
    ],
    keywords: ["technologie africaine", "innovation", "solaire", "mobile money", "éducation", "agritech", "numérique", "énergie"],
    sourceLabel: "Publications scientifiques / Rapports énergétiques publics",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },

  // ============ LANGUES NATIONALES (8 PRIORITAIRES) ============
  {
    id: "lang_moore",
    domain: "culture_languages",
    languageCode: "mo",
    title: "Langue nationale : Mooré (Mossi / Moosé)",
    summary: "Langue gur (voltaïque) la plus parlée au Burkina Faso, véhicule culturel des royaumes moosé.",
    facts: [
      "Salutations vérifiées : « Ne y yibeogo » (matin), « Ne y wĩndga » (midi/après-midi), « Ne y zaabre » (soir).",
      "Formules courantes : « Laafi beeme ? » (Ça va ? / Est-ce la paix ?), « Barka » (Merci), « Barka ne Wẽnde » (Merci à Dieu).",
      "Proverbe traditionnel : « Ka laafi ye, ka bũmb ye » (Sans la santé/paix, rien n'a de valeur).",
    ],
    keywords: ["mooré", "moore", "mossi", "ne y yibeogo", "laafi", "barka", "proverbe mooré", "salutation mooré"],
    sourceLabel: "Référentiel linguistique burkinabè / Usage courant vérifié",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_dioula",
    domain: "culture_languages",
    languageCode: "dyu",
    title: "Langue nationale : Dioula (Julakan)",
    summary: "Langue mandingue véhiculaire majeure au Burkina Faso (notamment à l'Ouest), en Côte d'Ivoire et au Mali (proche du bambara).",
    facts: [
      "Salutations vérifiées : « I ni sɔgɔma » (bonjour matin), « I ni tile » (midi), « I ni wula » (soir).",
      "Formules courantes : « I ka kɛnɛ wa ? » (Comment vas-tu ?), « I ni ce » (Merci), « Aw ni ce » (Merci à vous).",
      "Expression de paix : « Hɛrɛ bɛ wa ? » (Y a-t-il la paix ?).",
    ],
    keywords: ["dioula", "julakan", "jula", "i ni sogoma", "i ni ce", "kɛnɛ", "mandingue", "bambara"],
    sourceLabel: "Référentiel linguistique mandingue / Usage courant vérifié",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_fulfulde",
    domain: "culture_languages",
    languageCode: "ff",
    title: "Langue nationale : Fulfuldé (Peul / Pular)",
    summary: "Langue atlantique parlée à travers tout le Sahel (Burkina Faso, Mali, Niger, Sénégal, Guinée, Cameroun).",
    facts: [
      "Salutations vérifiées : « Jam waali » (bonjour matin — as-tu passé la nuit en paix ?), « Jam ñalli » (journée), « Jam hiiri » (soir).",
      "Formules courantes : « A jaaraama » (Merci), « No mbadda ? » / « A seli ? » (Comment vas-tu ? selon la variante régionale).",
      "La notion de « Jam » (la paix) est centrale dans toutes les salutations peules.",
    ],
    keywords: ["fulfuldé", "fulfulde", "peul", "pular", "jam waali", "jaaraama", "sahel"],
    sourceLabel: "Référentiel linguistique sahélien / Usage courant vérifié",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_gulmancema",
    domain: "culture_languages",
    languageCode: "gux",
    title: "Langue nationale : Gulmancema (Gourmantché)",
    summary: "Langue gur parlée principalement à l'Est du Burkina Faso (région du Gulmu / Fada N'Gourma), au Togo, au Bénin et au Niger.",
    facts: [
      "Salutation courante : « Fofo » / formules demandant la paix (« a laafi »).",
      "Centre historique culturel : Fada N'Gourma (royaume du Gulmu).",
      "Principe d'honnêteté : en cas d'incertitude sur une forme dialectale précise, VEENEM signale la nuance au lieu d'inventer.",
    ],
    keywords: ["gulmancema", "gourmantché", "gulmu", "fada", "est burkina", "gux"],
    sourceLabel: "Linguistique gur du Burkina Faso",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_bissa",
    domain: "culture_languages",
    languageCode: "bib",
    title: "Langue nationale : Bissa",
    summary: "Langue mandée parlée principalement dans le Centre-Est du Burkina Faso (Tenkodogo, Garango, Zabré) et au nord du Ghana.",
    facts: [
      "Zone culturelle principale : régions de Tenkodogo, Garango, Bittou et Zabré.",
      "Patronymes fréquents associés : Zampaligré, Lingani, Bancé, Minoungou, Bara (répartition non exclusive selon les familles).",
      "Principe d'honnêteté : préciser les variations dialectales (Barka / Lebir) lorsqu'elles s'appliquent.",
    ],
    keywords: ["bissa", "tenkodogo", "garango", "zabré", "bib", "patronyme bissa"],
    sourceLabel: "Ethnolinguistique du Burkina Faso",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_dagara",
    domain: "culture_languages",
    languageCode: "dga",
    title: "Langue nationale : Dagara (Dagaare)",
    summary: "Langue gur parlée dans le Sud-Ouest du Burkina Faso (Diébougou, Dano, Dissin, Gaoua) et dans le nord du Ghana.",
    facts: [
      "Communauté majeure du Sud-Ouest burkinabè, réputée pour sa tradition de balafon et ses rites de cohésion sociale.",
      "Patronymes courants : Somé, Dabiré, Hien, Kambiré, Meda, Poda (partagés selon les clans et parentés).",
      "Principe d'honnêteté : les expressions varient entre Dagara-Wulé, Dagara-Lobiri et Dagaare du Ghana.",
    ],
    keywords: ["dagara", "dagaare", "diébougou", "dano", "dissin", "somé", "dabiré", "hien", "kambiré", "dga"],
    sourceLabel: "Ethnolinguistique du Sud-Ouest burkinabè",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_lobiri",
    domain: "culture_languages",
    languageCode: "lob",
    title: "Langue nationale : Lobiri (Lobi)",
    summary: "Langue gur parlée dans le Sud-Ouest du Burkina Faso (Gaoua, Kampti, Loropéni), au nord de la Côte d'Ivoire et au Ghana.",
    facts: [
      "Associée au patrimoine culturel de Gaoua et aux ruines historiques de Loropéni (inscrites au patrimoine mondial de l'UNESCO).",
      "Patronymes courants : Kambou, Palé, Sansan, Hien, Noufé, Dah (avec variantes selon les localités).",
      "Principe d'honnêteté : vérifier les variantes locales et ne jamais inventer de traduction technique absente du lexique.",
    ],
    keywords: ["lobiri", "lobi", "gaoua", "loropéni", "kambou", "palé", "dah", "lob"],
    sourceLabel: "UNESCO (Loropéni) / Ethnolinguistique ouest-africaine",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "lang_lyele",
    domain: "culture_languages",
    languageCode: "lee",
    title: "Langue nationale : Lyélé (Lélé / Gourounsi)",
    summary: "Langue gur (sous-groupe gourounsi) parlée principalement dans la province du Sanguié (Réo, Ténado, Kyon) au Burkina Faso.",
    facts: [
      "Zone culturelle historique : Sanguié, autour de Réo et Ténado.",
      "Patronymes fréquents : Bado, Bazie/Bazié, Bayala, Bassolé, Bamouni, Bationo, Bakouan (tradition des noms commençant souvent par « Ba- »).",
      "Fait partie de la grande richesse culturelle des peuples gourounsi du Burkina Faso (avec les Nuni, Kasséna, Sissala, etc.).",
    ],
    keywords: ["lyélé", "lyele", "lélé", "gourounsi", "réo", "sanguié", "bado", "bazié", "bayala", "bassolé", "bamouni", "lee"],
    sourceLabel: "Ethnolinguistique du Centre-Ouest burkinabè",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },

  // ============ PRÉNOMS, PATRONYMES & PROVERBES ============
  {
    id: "patronyms_burkina",
    domain: "names_patronyms",
    title: "Origines de patronymes burkinabè et ouest-africains",
    summary: "Repères culturels et étymologiques attestés (toujours avec nuance, car plusieurs clans partagent un même nom).",
    facts: [
      "Ouédraogo (mooré) : « étalon », associé au fils fondateur de la Princesse Yennenga.",
      "Kaboré, Sawadogo, Compaoré, Zongo, Ilboudo, Tapsoba, Nacoulma, Oubda : grands patronymes historiquement ancrés en pays moaga.",
      "Traoré, Sanou, Ouattara, Coulibaly, Diallo, Ba/Bah, Barry, Sow : patronymes majeurs présents au Burkina Faso, au Mali, au Niger et en Afrique de l'Ouest.",
      "Bado, Bazié, Bayala, Bassolé, Bamouni, Bationo : patronymes fréquents en pays lyélé/gourounsi.",
      "Somé, Dabiré, Hien, Kambou, Palé, Dah : patronymes courants dans le Sud-Ouest (dagara, lobiri, birifor).",
      "Règle de prudence : une origine patronymique dépend toujours du lignage familial précis ; éviter toute généralisation abusive.",
    ],
    keywords: ["patronyme", "nom de famille", "ouédraogo", "sawadogo", "kaboré", "traoré", "ouattara", "diallo", "sanou", "prénom", "origine des noms"],
    sourceLabel: "Traditions familiales et études onomastiques ouest-africaines",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },

  // ============ CENTRE SCIENTIFIQUE & TECHNOLOGIQUE ============
  {
    id: "sci_ai_computing",
    domain: "science_tech",
    title: "Intelligence artificielle, informatique et cybersécurité défensive",
    summary: "Principes fondamentaux d'ingénierie logicielle, de modèles d'IA et de sécurité des systèmes.",
    facts: [
      "Architecture IA moderne : grands modèles de langage (LLM), recherche augmentée par sources vérifiées (RAG), évaluation par batteries de tests et garde-fous anti-hallucination.",
      "Cybersécurité défensive : principe du moindre privilège, authentification vérifiée côté serveur, chiffrement en transit (TLS/HTTPS) et au repos, limitation de débit et journalisation d'audit.",
      "Protection des clés : jamais de clé API privée dans le code navigateur ; tous les secrets restent dans des variables serveur.",
    ],
    keywords: ["intelligence artificielle", "ia", "informatique", "cybersécurité", "rag", "llm", "chiffrement", "programmation", "algorithme"],
    sourceLabel: "Normes NIST / OWASP / Littérature scientifique informatique",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "sci_telecom_robotics_energy",
    domain: "science_tech",
    title: "Télécommunications, robotique, électronique et énergies renouvelables",
    summary: "Socle technique pour l'ingénierie des réseaux, systèmes embarqués et transition énergétique africaine.",
    facts: [
      "Télécommunications : fibre optique, faisceaux hertziens, réseaux mobiles 3G/4G/5G, protocoles WebRTC/STUN/TURN pour la voix et la vidéo en direct.",
      "Énergies renouvelables : loi P = U × I, dimensionnement photovoltaïque (irradiation solaire, rendement onduleur, stockage batterie LiFePO4/plomb).",
      "Robotique & électronique : capteurs, microcontrôleurs (ESP32, Arduino, STM32), asservissement PID, sécurité électrique.",
    ],
    keywords: ["télécommunications", "robotique", "électronique", "solaire", "photovoltaïque", "webrtc", "5g", "batterie", "énergie renouvelable"],
    sourceLabel: "Standards IEEE / ITU / Littérature technique de référence",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
  {
    id: "sci_health_exact",
    domain: "science_tech",
    title: "Médecine, santé publique, mathématiques, physique, chimie et astronomie",
    summary: "Principes de rigueur scientifique : formules exactes, unités SI, prudence médicale et sources institutionnelles.",
    facts: [
      "Santé publique : privilégier les recommandations de l'OMS et des ministères de la Santé ; rappeler systématiquement qu'une IA ne remplace pas un diagnostic médical humain.",
      "Mathématiques & physique : vérifier chaque calcul étape par étape et afficher les unités du Système International (m, kg, s, A, K, mol, cd).",
      "Chimie & astronomie : citer les lois établies (conservation de la masse, gravitation universelle, mécanique céleste) et signaler les hypothèses non encore confirmées.",
    ],
    keywords: ["médecine", "santé publique", "oms", "mathématiques", "physique", "chimie", "astronomie", "science", "calcul", "formule"],
    sourceLabel: "OMS / Système International d'Unités (BIPM) / Publications scientifiques",
    verificationLevel: "academique",
    updatedAt: UPDATED_AT,
  },
];

function normalizeForSearch(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function getKnowledgeDomains(): Array<{ id: KnowledgeDomainId; label: string; count: number }> {
  const labels: Record<KnowledgeDomainId, string> = {
    burkina_faso: "Burkina Faso",
    mali: "Mali",
    niger: "Niger",
    aes_confederation: "Confédération AES",
    africa_regions: "Régions d'Afrique",
    african_history: "Histoire & Empires africains",
    economy_resources: "Économie, Agriculture & Tech",
    culture_languages: "Langues nationales & Culture",
    names_patronyms: "Prénoms & Patronymes",
    science_tech: "Centre Scientifique & Technologique",
  };
  const counts = new Map<KnowledgeDomainId, number>();
  for (const e of VEENEM_KNOWLEDGE_BASE) {
    counts.set(e.domain, (counts.get(e.domain) || 0) + 1);
  }
  return (Object.keys(labels) as KnowledgeDomainId[]).map((id) => ({
    id,
    label: labels[id],
    count: counts.get(id) || 0,
  }));
}

export function searchKnowledgeCenter(query: string, limit = 4): KnowledgeEntry[] {
  const qNorm = normalizeForSearch(query);
  if (!qNorm || qNorm.length < 2) return [];
  const tokens = qNorm.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  if (tokens.length === 0) return [];

  const scored = VEENEM_KNOWLEDGE_BASE.map((entry) => {
    const titleNorm = normalizeForSearch(entry.title);
    const summaryNorm = normalizeForSearch(entry.summary);
    const kwNorm = entry.keywords.map(normalizeForSearch);
    const factsNorm = normalizeForSearch(entry.facts.join(" "));

    let score = 0;
    for (const kw of kwNorm) {
      if (qNorm.includes(kw)) score += 6;
    }
    for (const tok of tokens) {
      if (titleNorm.includes(tok)) score += 4;
      if (kwNorm.some((k) => k === tok)) score += 5;
      else if (kwNorm.some((k) => k.includes(tok))) score += 2;
      if (summaryNorm.includes(tok)) score += 2;
      if (factsNorm.includes(tok)) score += 1;
    }
    return { entry, score };
  })
    .filter((s) => s.score >= 3)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((s) => s.entry);
}

/**
 * Construit un bloc de contexte documentaire concis à injecter dans les requêtes IA VEENEM
 * lorsque la question concerne l'Afrique, l'AES, une langue nationale, un patronyme ou la science.
 */
export function buildKnowledgeContextBlock(query: string): string {
  const hits = searchKnowledgeCenter(query, 3);
  if (hits.length === 0) return "";
  const lines = hits.map(
    (e) =>
      `• [${e.title}] (${e.sourceLabel})\n  ${e.facts.slice(0, 4).join(" ")}`
  );
  return `\n\n[REPÈRES DOCUMENTAIRES VÉRIFIÉS — CENTRE DE CONNAISSANCES VEENEM]\n${lines.join("\n")}\n(N'invente aucun fait au-delà des éléments vérifiés.)`;
}
