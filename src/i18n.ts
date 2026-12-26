export type SupportedLanguage = "fr" | "en" | "mo" | "es" | "ar";

export interface LanguageOption {
  code: SupportedLanguage;
  label: string;
  nativeLabel: string;
  flag: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "fr", label: "Français", nativeLabel: "Français", flag: "🇧🇫" },
  { code: "en", label: "English", nativeLabel: "English", flag: "🌐" },
  { code: "mo", label: "Mooré", nativeLabel: "Mooré", flag: "🇧🇫" },
  { code: "es", label: "Español", nativeLabel: "Español", flag: "🇪🇸" },
  { code: "ar", label: "Arabe", nativeLabel: "العربية", flag: "🌍" },
];

export interface TranslationDictionary {
  appTitle: string;
  appSubtitle: string;
  brandTag: string;
  slogan: string;
  signature: string;
  modePublic: string;
  modeJournalist: string;
  modePublicTooltip: string;
  modeJournalistTooltip: string;
  tabs: {
    chat: string;
    factcheck: string;
    newsSummary: string;
    redaction: string;
    multiplatform: string;
    supervision: string;
    code: string;
    about: string;
  };
  filters: {
    all: string;
    geopolitics: string;
    economy: string;
    innovation: string;
    aes: string;
    factcheck: string;
  };
  actions: {
    send: string;
    clear: string;
    installApp: string;
    installed: string;
    downloadReport: string;
    copied: string;
    copy: string;
    listen: string;
    stopListen: string;
    verifyWithMedo: string;
    openFactCheck: string;
    close: string;
    filterByTopic: string;
  };
  chat: {
    inputPlaceholder: string;
    welcomeTitle: string;
    welcomeLead: string;
    freeAccessNotice: string;
    processingNotice: string;
    activeMode: string;
  };
  factcheck: {
    title: string;
    subtitle: string;
    textareaLabel: string;
    textareaPlaceholder: string;
    channelLabel: string;
    rule: string;
    officialReport: string;
    sendToRedaction: string;
    criteriaTitle: string;
    archivesTitle: string;
  };
  summaryModal: {
    title: string;
    subtitle: string;
    countryLabel: string;
    topicLabel: string;
    generateBtn: string;
    downloadBtn: string;
  };
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  fr: {
    appTitle: "Veenem",
    appSubtitle: "Veenem, votre assistant d'information et d'analyse géopolitique, propulsé par BlocMonde TV 26",
    brandTag: "BlocMonde TV 26 IA",
    slogan: "Patriotisme à vie 🇧🇫",
    signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
    modePublic: "Mode Grand Public",
    modeJournalist: "Mode Journaliste BMT26",
    modePublicTooltip: "Interface intuitive et accessible pour tout citoyen du monde",
    modeJournalistTooltip: "Outils de régie BMT26, rédaction d'articles, scripts TV et supervision",
    tabs: {
      chat: "Salon Veenem",
      factcheck: "Vérificateur d'Infox",
      newsSummary: "Actualités & Fiches Mondiales",
      redaction: "Atelier Rédaction BMT26",
      multiplatform: "Écosystème BMT26",
      supervision: "Supervision & Métriques",
      code: "Code & TWA Android",
      about: "Charte Déontologique",
    },
    filters: {
      all: "Toutes les thématiques",
      geopolitics: "Géopolitique & Sud Global",
      economy: "Économie globale & Matières",
      innovation: "Innovation, Tech & Climat",
      aes: "AES & Afrique Souveraine",
      factcheck: "Vérification & Fact-Check",
    },
    actions: {
      send: "Envoyer",
      clear: "Effacer",
      installApp: "Télécharger BlocMonde TV 26 IA",
      installed: "Application Installée",
      downloadReport: "Télécharger l'analyse",
      copied: "Copié !",
      copy: "Copier",
      listen: "Écouter",
      stopListen: "Arrêter",
      verifyWithMedo: "Vérifier avec Veenem",
      openFactCheck: "Ouvrir l'analyse approfondie",
      close: "Fermer",
      filterByTopic: "Filtrer par thématique :",
    },
    chat: {
      inputPlaceholder: "Posez votre question à Veenem sur le Burkina Faso, l'AES ou les enjeux géopolitiques mondiaux...",
      welcomeTitle: "Bienvenue sur Veenem",
      welcomeLead: "Bonjour. Je suis Veenem, votre assistant d'information et d'analyse géopolitique, propulsé par BlocMonde TV 26.\nJe suis à votre disposition pour toute analyse sur l'actualité du Burkina Faso, de la Confédération de l'AES, ou sur les enjeux géopolitiques mondiaux.\nComment puis-je vous éclairer aujourd'hui ?\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
      freeAccessNotice: "Accès universel et ouvert à tous : interrogez l'actualité mondiale, vérifiez des rumeurs ou demandez des analyses sans restriction.",
      processingNotice: "Veenem analyse votre demande…",
      activeMode: "Mode actif",
    },
    factcheck: {
      title: "Vérificateur Officiel d'Infox & Rumeurs",
      subtitle: "Soumettez une allégation, un message viral ou une publication. Veenem applique la méthode des 9 critères journalistiques et classe les sources du Niveau 1 au Niveau 4.",
      textareaLabel: "Affirmation, message ou rumeur mondiale à analyser :",
      textareaPlaceholder: "Collez ici un texte, une déclaration ou une rumeur à vérifier rigoureusement...",
      channelLabel: "Canal d'origine :",
      rule: "Règle d'or : Ne jamais inventer",
      officialReport: "Rapport de Vérification Officiel BMT26",
      sendToRedaction: "Rédiger un article / script",
      criteriaTitle: "Consulter le protocole déontologique des 9 questions d'analyse BMT26",
      archivesTitle: "Bulletins de vérification archivés",
    },
    summaryModal: {
      title: "Générateur de Synthèse Géopolitique Mondiale",
      subtitle: "Obtenez une fiche de synthèse claire, sourcée et objective sur n'importe quel pays, région ou thématique internationale.",
      countryLabel: "Pays ou Zone géographique :",
      topicLabel: "Angle d'analyse :",
      generateBtn: "Générer la fiche de synthèse",
      downloadBtn: "Télécharger la fiche (.txt)",
    },
  },
  en: {
    appTitle: "Veenem",
    appSubtitle: "Veenem, your global news and geopolitical analysis assistant, powered by BlocMonde TV 26",
    brandTag: "BlocMonde TV 26 AI",
    slogan: "Patriotisme à vie 🇧🇫",
    signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
    modePublic: "Global Public Mode",
    modeJournalist: "BMT26 Journalist Mode",
    modePublicTooltip: "Intuitive, seamless interface for citizens worldwide",
    modeJournalistTooltip: "BMT26 newsroom tools, articles, TV scripts & supervision metrics",
    tabs: {
      chat: "Veenem Live Chat",
      factcheck: "Global Fact-Checker",
      newsSummary: "Global News Briefings",
      redaction: "BMT26 Newsroom",
      multiplatform: "BMT26 Ecosystem",
      supervision: "Supervision & Metrics",
      code: "Code & Android TWA",
      about: "Editorial Charter",
    },
    filters: {
      all: "All Topics",
      geopolitics: "Geopolitics & Global South",
      economy: "Global Economy & Commodities",
      innovation: "Innovation, Tech & Climate",
      aes: "AES & Sovereign Africa",
      factcheck: "Fact-Checking & Media Literacy",
    },
    actions: {
      send: "Send",
      clear: "Clear",
      installApp: "Download BlocMonde TV 26 AI",
      installed: "App Installed",
      downloadReport: "Download Analysis",
      copied: "Copied!",
      copy: "Copy",
      listen: "Listen",
      stopListen: "Stop",
      verifyWithMedo: "Verify with Veenem",
      openFactCheck: "Open deep verification",
      close: "Close",
      filterByTopic: "Filter by topic:",
    },
    chat: {
      inputPlaceholder: "Ask Veenem any question about Burkina Faso, the AES, or global international news...",
      welcomeTitle: "Welcome to Veenem",
      welcomeLead: "Bonjour. Je suis Veenem, votre assistant d'information et d'analyse géopolitique, propulsé par BlocMonde TV 26.\nJe suis à votre disposition pour toute analyse sur l'actualité du Burkina Faso, de la Confédération de l'AES, ou sur les enjeux géopolitiques mondiaux.\nComment puis-je vous éclairer aujourd'hui ?\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
      freeAccessNotice: "Open access worldwide: query international events, check rumors, or request verified summaries with zero restrictions.",
      processingNotice: "Veenem is analyzing your request using the 9 journalistic criteria and Level 1-4 source hierarchy...",
      activeMode: "Active mode",
    },
    factcheck: {
      title: "Official Global Fact-Checker",
      subtitle: "Submit any rumor, viral claim or statement. Veenem applies 9 verification criteria and grades sources from Level 1 (official) to Level 4 (social media).",
      textareaLabel: "Claim, message or global rumor to analyze:",
      textareaPlaceholder: "Paste any text, viral quote or rumor here for thorough investigation...",
      channelLabel: "Source channel:",
      rule: "Golden rule: Never hallucinate",
      officialReport: "Official BMT26 Verification Report",
      sendToRedaction: "Turn into article / script",
      criteriaTitle: "Review the 9-question BMT26 journalistic ethics framework",
      archivesTitle: "Archived Fact-Check Bulletins",
    },
    summaryModal: {
      title: "Global Geopolitical Briefing Generator",
      subtitle: "Get a clear, sourced and balanced briefing on any country, region or international matter.",
      countryLabel: "Country or Geographic Region:",
      topicLabel: "Focus Angle:",
      generateBtn: "Generate Briefing",
      downloadBtn: "Download Briefing (.txt)",
    },
  },
  mo: {
    appTitle: "Veenem",
    appSubtitle: "Veenem, yãmb kibaya la dũniya yell-gesd bãngre tʋmtʋmda, BlocMonde TV 26 pãng pʋgẽ",
    brandTag: "BlocMonde TV 26 IA",
    slogan: "Patriotisme à vie 🇧🇫",
    signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
    modePublic: "Nebd Fãa Sore",
    modeJournalist: "Kiba-kibsdba Sore BMT26",
    modePublicTooltip: "Sore fãa ne neb nins fãa n dat n bãng dũniya kibaya",
    modeJournalistTooltip: "Tʋʋma zĩiga n kõ kiba-kibsdba, seb-gʋlsda la TV kiba-gʋlsdb",
    tabs: {
      chat: "Veenem Sõsg Zĩiga",
      factcheck: "Ziri Kibaya Gesg",
      newsSummary: "Dũniya Kibay Pʋre",
      redaction: "Kibay Gʋlsg Zĩiga",
      multiplatform: "BMT26 Zĩis Fãa",
      supervision: "Gesg la Bãngre",
      code: "Seb-Kõod la Android",
      about: "Sida la Bãngre Rula",
    },
    filters: {
      all: "Yelle Fãa",
      geopolitics: "Dũniya Goomne Yɛla",
      economy: "Laoog la Arzɛka Yɛla",
      innovation: "Bãngre Paalem la Tẽnga Gesg",
      aes: "AES la Afrika Zĩ-sõngo",
      factcheck: "Kiba-sikda Gesg",
    },
    actions: {
      send: "Tʋlme",
      clear: "Yiis",
      installApp: "Yiis BlocMonde TV 26 IA",
      installed: "App kẽe pʋge",
      downloadReport: "Yiis kibaya sebre",
      copied: "Gʋlsa !",
      copy: "Gʋlse",
      listen: "Kelge",
      stopListen: "Gãneg",
      verifyWithMedo: "Gese ne Veenem",
      openFactCheck: "Bãng yelle pʋre",
      close: "Pagsi",
      filterByTopic: "Yãk yelle :",
    },
    chat: {
      inputPlaceholder: "Sok Veenem Burkina, AES bɩ dũniya kibaya yelle...",
      welcomeTitle: "Ne y beogo la tẽng nonga 🇧🇫 !",
      welcomeLead: "Bonjour. Je suis Veenem, votre assistant d'information et d'analyse géopolitique, propulsé par BlocMonde TV 26.\nJe suis à votre disposition pour toute analyse sur l'actualité du Burkina Faso, de la Confédération de l'AES, ou sur les enjeux géopolitiques mondiaux.\nComment puis-je vous éclairer aujourd'hui ?\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
      freeAccessNotice: "Neda fãa tõe n soka, n gese ziri kibaya bɩ n bãng dũniya yɛla sɩd-sɩda.",
      processingNotice: "Veenem gese kiba-kãnga n tũus bãngr-rula 9 n baood sɩda...",
      activeMode: "Sore n tʋmd",
    },
    factcheck: {
      title: "Ziri Kibaya la Rumeur Gesda",
      subtitle: "Kõ-y yelle bɩ goama nins yãmb n wʋme. Veenem na n gese sɩda ne rula a 9 la kiba-vẽnegs 1 n tãag 4.",
      textareaLabel: "Goama bɩ kibaya nins n baood gesgo :",
      textareaPlaceholder: "Ning goama nins yãmb n dat n bãng sɩda ka...",
      channelLabel: "Zĩig ning kiba-kãnga n yite :",
      rule: "Rula kãsenga : Da yãb goam abada",
      officialReport: "BMT26 Kiba-sɩda Sebre",
      sendToRedaction: "Kiba-gʋlsg pʋge",
      criteriaTitle: "BMT26 kiba-gesg rula a 9 gesgo",
      archivesTitle: "Kibay nins b n gese pĩndã",
    },
    summaryModal: {
      title: "Dũniya Kibay Pʋrga",
      subtitle: "Paam tẽng bɩ zĩig kibaya n vẽneg sɩda.",
      countryLabel: "Tẽnga bɩ Zĩiga :",
      topicLabel: "Bãngr zĩiga :",
      generateBtn: "Maan kiba-pʋrga",
      downloadBtn: "Yiis sebre (.txt)",
    },
  },
  es: {
    appTitle: "Veenem",
    appSubtitle: "Veenem, su asistente de información y análisis geopolítico mundial, impulsado por BlocMonde TV 26",
    brandTag: "BlocMonde TV 26 IA",
    slogan: "Patriotisme à vie 🇧🇫",
    signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
    modePublic: "Modo Público General",
    modeJournalist: "Modo Periodista BMT26",
    modePublicTooltip: "Interfaz intuitiva y accesible para ciudadanos del mundo",
    modeJournalistTooltip: "Herramientas de redacción, artículos, guiones de TV y supervisión",
    tabs: {
      chat: "Sala Veenem en Directo",
      factcheck: "Verificador de Noticias Falsas",
      newsSummary: "Resúmenes Mundiales",
      redaction: "Taller de Redacción BMT26",
      multiplatform: "Ecosistema BMT26",
      supervision: "Supervisión y Métricas",
      code: "Código y Android TWA",
      about: "Carta Deontológica",
    },
    filters: {
      all: "Todos los temas",
      geopolitics: "Geopolítica y Sur Global",
      economy: "Economía global y Recursos",
      innovation: "Innovación, Tecnología y Clima",
      aes: "AES y África Soberana",
      factcheck: "Verificación y Fact-Checking",
    },
    actions: {
      send: "Enviar",
      clear: "Borrar",
      installApp: "Descargar BlocMonde TV 26 IA",
      installed: "Aplicación Instalada",
      downloadReport: "Descargar análisis",
      copied: "¡Copiado!",
      copy: "Copiar",
      listen: "Escuchar",
      stopListen: "Detener",
      verifyWithMedo: "Verificar con Veenem",
      openFactCheck: "Abrir análisis detallado",
      close: "Cerrar",
      filterByTopic: "Filtrar por tema:",
    },
    chat: {
      inputPlaceholder: "Pregunte a Veenem sobre Burkina Faso, la AES o verifique noticias mundiales...",
      welcomeTitle: "Bienvenido a Veenem 🇧🇫",
      welcomeLead: "Bonjour. Je suis Veenem, votre assistant d'information et d'analyse géopolitique, propulsé par BlocMonde TV 26.\nJe suis à votre disposition pour toute analyse sur l'actualité du Burkina Faso, de la Confédération de l'AES, ou sur les enjeux géopolitiques mondiaux.\nComment puis-je vous éclairer aujourd'hui ?\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
      freeAccessNotice: "Acceso universal y abierto: consulte noticias internacionales, compruebe rumores o pida resúmenes sin restricciones.",
      processingNotice: "Veenem procesa su consulta según los 9 criterios deontológicos y clasifica las fuentes del 1 al 4...",
      activeMode: "Modo activo",
    },
    factcheck: {
      title: "Verificador Oficial de Noticias Falsas y Rumores",
      subtitle: "Envíe una afirmación o publicación viral. Veenem aplica el método de los 9 criterios periodísticos y clasifica las fuentes de Nivel 1 a 4.",
      textareaLabel: "Afirmación, mensaje o rumor mundial para analizar:",
      textareaPlaceholder: "Pegue aquí un texto o rumor para su verificación rigurosa...",
      channelLabel: "Canal de origen:",
      rule: "Regla de oro: Nunca inventar",
      officialReport: "Informe de Verificación Oficial BMT26",
      sendToRedaction: "Redactar artículo / guion",
      criteriaTitle: "Consultar las 9 preguntas de análisis BMT26",
      archivesTitle: "Boletines de verificación archivados",
    },
    summaryModal: {
      title: "Generador de Síntesis Geopolítica Mundial",
      subtitle: "Obtenga un informe claro y verificado sobre cualquier país o tema internacional.",
      countryLabel: "País o Zona geográfica:",
      topicLabel: "Enfoque de análisis:",
      generateBtn: "Generar informe",
      downloadBtn: "Descargar informe (.txt)",
    },
  },
  ar: {
    appTitle: "Veenem",
    appSubtitle: "Veenem، مساعدكم الإخباري وتحليل الجيوسياسة، بدعم من BlocMonde TV 26",
    brandTag: "بلوك موند تي في 26 ذكاء اصطناعي",
    slogan: "Patriotisme à vie 🇧🇫",
    signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
    modePublic: "الوضع العام للجمهور",
    modeJournalist: "وضع الصحفي BMT26",
    modePublicTooltip: "واجهة سهلة ومتاحة لجميع مواطني العالم",
    modeJournalistTooltip: "أدوات التحرير الصحفي وإعداد تقارير التلفزيون والإشراف",
    tabs: {
      chat: "صالون Veenem المباشر",
      factcheck: "مدقق الأخبار الزائفة",
      newsSummary: "موجزات دولية",
      redaction: "غرفة التحرير BMT26",
      multiplatform: "منظومة BMT26",
      supervision: "الإشراف والمؤشرات",
      code: "الكود وتطبيق أندرويد",
      about: "ميثاق الشرف الصحفي",
    },
    filters: {
      all: "كافة المواضيع",
      geopolitics: "الجيوسياسة والجنوب العالمي",
      economy: "الاقتصاد العالمي والموارد",
      innovation: "الابتكار والتكنولوجيا والمناخ",
      aes: "دول الساحل وإفريقيا ذات السيادة",
      factcheck: "تدقيق الأخبار والتحقق",
    },
    actions: {
      send: "إرسال",
      clear: "مسح",
      installApp: "تحميل تطبيق BlocMonde TV 26 IA",
      installed: "التطبيق مثبت",
      downloadReport: "تحميل التحليل",
      copied: "تم النسخ!",
      copy: "نسخ",
      listen: "استماع",
      stopListen: "إيقاف",
      verifyWithMedo: "تحقق مع Veenem",
      openFactCheck: "فتح التحليل المعمق",
      close: "إغلاق",
      filterByTopic: "تصفية حسب الموضوع:",
    },
    chat: {
      inputPlaceholder: "اطرح سؤالك على Veenem حول بوركينا فاسو، دول الساحل، أو تحقق من الأخبار الدولية...",
      welcomeTitle: "مرحباً بكم في Veenem 🇧🇫",
      welcomeLead: "Bonjour. Je suis Veenem, votre assistant d'information et d'analyse géopolitique, propulsé par BlocMonde TV 26.\nJe suis à votre disposition pour toute analyse sur l'actualité du Burkina Faso, de la Confédération de l'AES, ou sur les enjeux géopolitiques mondiaux.\nComment puis-je vous éclairer aujourd'hui ?\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
      freeAccessNotice: "متاح ومفتوح للجميع حول العالم: استفسر عن الأحداث الدولية، تحقق من الشائعات بدون أي قيود.",
      processingNotice: "Veenem يعالج طلبك وفق المعايير الصحفية التسعة وتصنيف المصادر من 1 إلى 4...",
      activeMode: "الوضع النشط",
    },
    factcheck: {
      title: "المدقق الرسمي للأخبار والشائعات",
      subtitle: "أرسل أي ادعاء أو منشور متداول. يطبق Veenem منهجية المعايير التسعة ويصنف المصادر من المستوى 1 إلى المستوى 4.",
      textareaLabel: "الادعاء أو الخبر المراد تحليله:",
      textareaPlaceholder: "الصق هنا النص أو الإشاعة للتحقق منها بدقة...",
      channelLabel: "مصدر التداول:",
      rule: "القاعدة الذهبية: لا تختلق أبداً",
      officialReport: "تقرير التحقق الرسمي BMT26",
      sendToRedaction: "تحويل لمقال أو سيناريو تلفزيوني",
      criteriaTitle: "الاطلاع على أسئلة التحليل التسعة",
      archivesTitle: "أرشيف التحقيقات المنجزة",
    },
    summaryModal: {
      title: "مولد الموجزات الجيوسياسية الدولية",
      subtitle: "احصل على ورقة تحليلية دقيقة وموثقة حول أي دولة أو قضية دولية.",
      countryLabel: "الدولة أو المنطقة الجغرافية:",
      topicLabel: "زاوية التحليل:",
      generateBtn: "توليد الموجز",
      downloadBtn: "تحميل الملف (.txt)",
    },
  },
};
