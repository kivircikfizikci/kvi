export type BlackGoldBriefingLocale = 'en' | 'tr'

export type BlackGoldRoleKey = 'centerCrew' | 'captureBuilding' | 'supportBuilding' | 'holdRefinery'
export type BlackGoldPhaseKey = 'preStart' | 'start' | 'objectives' | 'centerPrep' | 'rareEarth' | 'control' | 'finalPrep' | 'finalPush'

export interface BlackGoldBriefingCopy {
  darkWar: string
  title: string
  serverTime: string
  commandBoard: string
  tacticalPlan: string
  battlefieldOverview: string
  rosterBoard: string
  starters: string
  reserves: string
  tacticalMap: string
  timeline: string
  teamRoster: string
  keyRules: string
  groupNote: string
  group: string
  roleKey: string
  leadershipNote: string
  holdRefineries: string
  ballOne: string
  ballTwo: string
  secureBall: string
  escortBall: string
  yourHq: string
  ourBase: string
  enemyBase: string
  goldenBall: string
  refinery: string
  locations: {
    west: string
    northWest: string
    northEast: string
    east: string
    southEast: string
    southWest: string
    center: string
    northCenter: string
    southCenter: string
    upperLeft: string
    lowerRight: string
  }
  rules: string[]
  note: string
  roles: Record<BlackGoldRoleKey, string>
  roleDefinitions: Record<BlackGoldRoleKey, string>
  phases: Record<BlackGoldPhaseKey, { name: string; instruction: string }>
  objectives: Record<string, string>
}

const en: BlackGoldBriefingCopy = {
  darkWar: 'DARK WAR: SURVIVAL',
  title: 'BLACK GOLD BATTLEFIELD',
  serverTime: 'SERVER TIME',
  commandBoard: 'COMMAND BRIEFING',
  tacticalPlan: 'TACTICAL PLAN',
  battlefieldOverview: 'BATTLEFIELD OVERVIEW',
  rosterBoard: 'WHO GOES WHERE?',
  starters: '20 STARTERS',
  reserves: 'RESERVES',
  tacticalMap: 'TACTICAL MAP',
  timeline: 'TIMELINE & ACTIONS',
  teamRoster: 'TEAM ROSTER',
  keyRules: 'KEY RULES',
  groupNote: 'GROUP NOTE',
  group: 'GROUP',
  roleKey: 'ROLE KEY',
  leadershipNote: 'Leadership may reassign during the match',
  holdRefineries: 'Groups A–F hold their assigned refineries.',
  ballOne: 'BALL 1',
  ballTwo: 'BALL 2',
  secureBall: 'SECURE THE BALL',
  escortBall: 'ESCORT IT',
  yourHq: 'YOUR HQ',
  ourBase: 'OUR HQ',
  enemyBase: 'ENEMY HQ',
  goldenBall: 'GOLDEN BALL',
  refinery: 'REFINERY',
  locations: {
    west: 'West',
    northWest: 'North-West',
    northEast: 'North-East',
    east: 'East',
    southEast: 'South-East',
    southWest: 'South-West',
    center: 'Center',
    northCenter: 'North-Center',
    southCenter: 'South-Center',
    upperLeft: 'Upper-Left Edge',
    lowerRight: 'Lower-Right Edge',
  },
  rules: ['Hold assigned objectives.', 'Call for help in alliance chat.', 'Escort the carrier to HQ.', 'Follow leadership calls.'],
  note: 'Groups A–F hold their refineries. Center crew rotates for both Golden Balls. Building crew captures on unlock. Reserves fill the replaced player’s slot.',
  roles: {
    centerCrew: 'Center crew',
    captureBuilding: 'Capture building',
    supportBuilding: 'Support building',
    holdRefinery: 'Hold refinery',
  },
  roleDefinitions: {
    centerCrew: 'Golden Ball runs',
    captureBuilding: 'Take assigned building when it unlocks',
    supportBuilding: 'Help at assigned building',
    holdRefinery: 'Protect refinery',
  },
  phases: {
    preStart: { name: 'PRE-START', instruction: 'Take your assigned HQ starting position and confirm your group.' },
    start: { name: 'START', instruction: 'Move with your group to its assigned Oil Refinery.' },
    objectives: { name: 'KEY BUILDINGS', instruction: 'Capture or support your assigned building when it unlocks.' },
    centerPrep: { name: 'FIRST BALL PREP', instruction: 'Center crew regroups near the Rare Earth Factory by {time}. Everyone else holds objectives.' },
    rareEarth: { name: 'FIRST GOLDEN BALL', instruction: 'Secure the Golden Ball and escort it to your HQ.' },
    control: { name: 'CONTROL & PRESSURE', instruction: 'Return to your objectives and reinforce contested buildings.' },
    finalPrep: { name: 'SECOND BALL PREP', instruction: 'Center crew regroups near the Rare Earth Factory by {time}. Everyone else holds objectives.' },
    finalPush: { name: 'SECOND GOLDEN BALL', instruction: 'Escort the Golden Ball to HQ and secure objectives through the finish.' },
  },
  objectives: {
    'oil-refinery-west': 'WEST OIL REFINERY',
    'oil-refinery-north-west': 'NORTH-WEST OIL REFINERY',
    'oil-refinery-north-east': 'NORTH-EAST OIL REFINERY',
    'oil-refinery-east': 'EAST OIL REFINERY',
    'oil-refinery-south-east': 'SOUTH-EAST OIL REFINERY',
    'oil-refinery-south-west': 'SOUTH-WEST OIL REFINERY',
    'military-base-north-west': 'MILITARY CENTER',
    'military-base-south-east': 'MILITARY CENTER',
    'field-hospital-north': 'FIELD HOSPITAL',
    'field-hospital-south': 'FIELD HOSPITAL',
    'rare-earth-factory': 'RARE EARTH FACTORY',
    'base-south-west': 'RED HQ',
    'base-north-east': 'BLUE HQ',
  },
}

const tr: BlackGoldBriefingCopy = {
  ...en,
  commandBoard: 'KOMUTA BRİFİNGİ',
  serverTime: 'SUNUCU SAATİ',
  tacticalPlan: 'TAKTİK PLANI',
  battlefieldOverview: 'SAVAŞ ALANI ÖZETİ',
  rosterBoard: 'KİM NEREYE GİDİYOR?',
  starters: '20 BAŞLANGIÇ OYUNCUSU',
  reserves: 'YEDEKLER',
  tacticalMap: 'TAKTİK HARİTASI',
  timeline: 'ZAMAN ÇİZELGESİ VE GÖREVLER',
  teamRoster: 'TAKIM KADROSU',
  keyRules: 'TEMEL KURALLAR',
  groupNote: 'GRUP NOTU',
  group: 'GRUP',
  roleKey: 'GÖREV ANAHTARI',
  leadershipNote: 'Yönetim maç sırasında yeniden görevlendirme yapabilir',
  holdRefineries: 'A–F grupları atanmış rafinerilerini tutar.',
  ballOne: 'TOP 1',
  ballTwo: 'TOP 2',
  secureBall: 'TOPU ELE GEÇİR',
  escortBall: 'ÜSSÜNE TAŞI',
  yourHq: 'KENDİ HQ’N',
  ourBase: 'BİZİM HQ',
  enemyBase: 'RAKİP HQ',
  goldenBall: 'GOLDEN BALL',
  refinery: 'RAFİNERİ',
  locations: {
    west: 'Batı',
    northWest: 'Kuzey-Batı',
    northEast: 'Kuzey-Doğu',
    east: 'Doğu',
    southEast: 'Güney-Doğu',
    southWest: 'Güney-Batı',
    center: 'Merkez',
    northCenter: 'Kuzey-Merkez',
    southCenter: 'Güney-Merkez',
    upperLeft: 'Sol Üst Kenar',
    lowerRight: 'Sağ Alt Kenar',
  },
  rules: ['Atanmış hedefini koru.', 'İttifak sohbetinden yardım iste.', 'Top taşıyıcısına HQ’ya kadar eşlik et.', 'Yönetimin çağrılarını takip et.'],
  note: 'A–F grupları rafinerilerini tutar. Merkez ekibi iki Golden Ball için döner. Bina ekibi kilit açılınca hedefini alır. Yedekler değiştirilen oyuncunun görevini devralır.',
  roles: {
    centerCrew: 'Merkez ekibi',
    captureBuilding: 'Binayı ele geçir',
    supportBuilding: 'Binaya destek ver',
    holdRefinery: 'Rafineriyi tut',
  },
  roleDefinitions: {
    centerCrew: 'Golden Ball görevleri',
    captureBuilding: 'Kilit açılınca atanmış binayı al',
    supportBuilding: 'Atanmış binaya destek ver',
    holdRefinery: 'Rafineriyi koru',
  },
  phases: {
    preStart: { name: 'BAŞLANGIÇ ÖNCESİ', instruction: 'HQ başlangıç konumuna geç ve grubunu doğrula.' },
    start: { name: 'BAŞLANGIÇ', instruction: 'Grubunla birlikte atanmış Oil Refinery noktasına ilerle.' },
    objectives: { name: 'ÖNEMLİ BİNALAR', instruction: 'Kilit açılınca atanmış binayı ele geçir veya destekle.' },
    centerPrep: { name: 'İLK TOP HAZIRLIĞI', instruction: 'Merkez ekibi {time} saatine kadar Rare Earth Factory yakınında toplanır. Diğerleri hedeflerini tutar.' },
    rareEarth: { name: 'İLK GOLDEN BALL', instruction: 'Golden Ball’u ele geçir ve kendi HQ’na taşı.' },
    control: { name: 'KONTROL VE BASKI', instruction: 'Hedeflerine dön ve çekişmeli binaları güçlendir.' },
    finalPrep: { name: 'İKİNCİ TOP HAZIRLIĞI', instruction: 'Merkez ekibi {time} saatine kadar Rare Earth Factory yakınında toplanır. Diğerleri hedeflerini tutar.' },
    finalPush: { name: 'İKİNCİ GOLDEN BALL', instruction: 'Golden Ball’u HQ’ya taşı ve bitişe kadar hedefleri koru.' },
  },
  objectives: {
    'oil-refinery-west': 'BATI OIL REFINERY',
    'oil-refinery-north-west': 'KUZEY-BATI OIL REFINERY',
    'oil-refinery-north-east': 'KUZEY-DOĞU OIL REFINERY',
    'oil-refinery-east': 'DOĞU OIL REFINERY',
    'oil-refinery-south-east': 'GÜNEY-DOĞU OIL REFINERY',
    'oil-refinery-south-west': 'GÜNEY-BATI OIL REFINERY',
    'military-base-north-west': 'ASKERÎ MERKEZ',
    'military-base-south-east': 'ASKERÎ MERKEZ',
    'field-hospital-north': 'SAHRA HASTANESİ',
    'field-hospital-south': 'SAHRA HASTANESİ',
    'rare-earth-factory': 'RARE EARTH FACTORY',
    'base-south-west': 'KIRMIZI HQ',
    'base-north-east': 'MAVİ HQ',
  },
}

export const blackGoldBriefingLocale = (value?: string): BlackGoldBriefingLocale => value?.toLowerCase().startsWith('tr') ? 'tr' : 'en'

export const blackGoldBriefingCopy = (value?: string) => ({ locale: blackGoldBriefingLocale(value), copy: blackGoldBriefingLocale(value) === 'tr' ? tr : en })
