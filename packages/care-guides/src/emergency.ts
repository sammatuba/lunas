import type { Bilingual, DangerSigns, Hotline, Source } from './types'

const MEDLINEPLUS: Source = {
  label: 'MedlinePlus: when to go to the emergency room',
  url: 'https://medlineplus.gov/ency/article/001927.htm',
}
const WHO_STROKE: Source = {
  label: 'World Health Organization: Stroke',
  url: 'https://www.who.int/news-room/fact-sheets/detail/stroke',
}

export const WHO_SNAKEBITE: Source = {
  label: 'World Health Organization: treatment of snakebite',
  url: 'https://www.who.int/teams/control-of-neglected-tropical-diseases/snakebite-envenoming/treatment',
}

/** Shown first and biggest. Calls to 911 are free by Executive Order 56. */
export const EMERGENCY_NUMBER = '911'

export const HOTLINES: readonly Hotline[] = [
  {
    id: '911',
    name: { en: 'Emergency', fil: 'Emergency' },
    use: {
      en: 'Ambulance, police and fire. The call is free.',
      fil: 'Ambulansya, pulis at bumbero. Libre ang tawag.',
    },
    numbers: [{ label: '911', tel: '911' }],
    source: {
      label: 'DILG: 911 delivers help without cost (April 2026)',
      url: 'https://calabarzon.dilg.gov.ph/every-second-counts-911-delivers-help-without-cost/',
    },
  },
  {
    id: 'crisis',
    name: {
      en: 'Thoughts of suicide or deep distress',
      fil: 'Naiisip mong magpakamatay, o sobrang bigat ng loob mo',
    },
    use: {
      en: 'NCMH Crisis Hotline. Someone will listen, day or night.',
      fil: 'NCMH Crisis Hotline. May makikinig sa iyo, araw o gabi.',
    },
    numbers: [
      { label: '1553', tel: '1553' },
      { label: '0919-057-1553 (Smart/TNT)', tel: '09190571553' },
      { label: '0917-899-8727 (Globe/TM)', tel: '09178998727' },
    ],
    source: {
      label: 'Philippine News Agency (16 December 2026)',
      url: 'https://www.pna.gov.ph/article/christmas-isnt-merry-for-everyone-heres-how-to-help',
    },
  },
  {
    id: 'red-cross',
    name: { en: 'Philippine Red Cross', fil: 'Philippine Red Cross' },
    use: {
      en: 'Ambulance and blood. Ask about any fee.',
      fil: 'Ambulansya at dugo. Itanong kung may bayad.',
    },
    numbers: [
      { label: '143', tel: '143' },
      { label: '(02) 8790-2300', tel: '0287902300' },
    ],
    source: { label: 'Philippine Red Cross', url: 'https://redcross.org.ph/' },
  },
  {
    id: 'poison',
    name: { en: 'Swallowed poison', fil: 'Nakainom o nakalunok ng lason' },
    use: {
      en: 'UP-PGH Poison Center. Do not make the person vomit.',
      fil: 'UP-PGH Poison Center. Huwag siyang pasukahin.',
    },
    numbers: [{ label: '(02) 8524-1078', tel: '0285241078' }],
    source: { label: 'UP Manila (July 2024)', url: 'https://www.upm.edu.ph/?p=10808' },
  },
  {
    id: 'child',
    name: { en: 'A child is being hurt', fil: 'May batang sinasaktan' },
    use: { en: 'Makabata Helpline', fil: 'Makabata Helpline' },
    numbers: [{ label: '1383', tel: '1383' }],
    source: {
      label: 'Tribune: Makabata Helpline 1383 (October 2025)',
      url: 'https://tribune.net.ph/2025/10/26/dswd-cwc-urge-filipinos-to-report-child-abuse-via-makabata-helpline-1383',
    },
  },
  {
    id: 'doh',
    name: { en: 'Department of Health', fil: 'Department of Health' },
    use: {
      en: 'Health questions and complaints about a hospital.',
      fil: 'Mga tanong tungkol sa kalusugan at reklamo sa ospital.',
    },
    numbers: [{ label: '1555', tel: '1555' }],
    source: {
      label: 'Philippine News Agency (24 December 2026)',
      url: 'https://www.pna.gov.ph/article/doh-records-14-fireworks-injuries-urges-parents-to-keep-kids-safe',
    },
  },
  {
    id: 'philhealth',
    name: { en: 'PhilHealth', fil: 'PhilHealth' },
    use: {
      en: 'Questions about your benefits. Open 24 hours.',
      fil: 'Mga tanong tungkol sa benepisyo mo. Bukas 24 oras.',
    },
    numbers: [
      { label: '(02) 8662-2588', tel: '0286622588' },
      { label: '0998-857-2957 (Smart)', tel: '09988572957' },
      { label: '0917-127-5987 (Globe)', tel: '09171275987' },
    ],
    source: {
      label: 'PhilHealth questions and answers (December 2026)',
      url: 'https://www.philhealth.gov.ph/circulars/2026/PC-2026-0024-TS-English.pdf',
    },
  },
]

export const DANGER_SIGNS: readonly DangerSigns[] = [
  {
    id: 'anyone',
    title: { en: 'Anyone', fil: 'Kahit sino' },
    sign: 'emergency',
    signs: [
      { en: 'Trouble breathing or choking', fil: 'Hirap huminga o nabubulunan' },
      {
        en: 'Chest pain, or pain spreading to the arm or jaw',
        fil: 'Masakit ang dibdib, o umaabot ang sakit sa braso o panga',
      },
      {
        en: 'Any one of these: face droops, one arm is weak, or speech is slurred',
        fil: 'Kahit isa lang dito: tabingi ang mukha, nanghihina ang isang braso, o nabubulol magsalita',
      },
      {
        en: 'Fainted, confused or hard to wake',
        fil: 'Nawalan ng malay, nalilito o mahirap gisingin',
      },
      { en: 'Bleeding that will not stop', fil: 'Hindi tumitigil ang pagdurugo' },
      { en: 'Coughing or vomiting blood', fil: 'Umuubo o sumusuka ng dugo' },
      {
        en: 'Bad injury to the head or spine, or a big burn',
        fil: 'Malalang injury sa ulo o gulugod, o malaking paso',
      },
      { en: 'Swollen face or tongue', fil: 'Namamaga ang mukha o dila' },
      { en: 'Bitten by a snake', fil: 'Nakagat o natuklaw ng ahas' },
      {
        en: 'A seizure longer than 5 minutes, or a first seizure',
        fil: 'Kumbulsyon na lampas 5 minuto, o unang beses na kinumbulsyon',
      },
    ],
    sources: [
      MEDLINEPLUS,
      WHO_STROKE,
      {
        label: 'CDC: first aid for seizures',
        url: 'https://www.cdc.gov/epilepsy/first-aid-for-seizures/index.html',
      },
      WHO_SNAKEBITE,
    ],
  },
  {
    id: 'child',
    title: { en: 'Baby or small child', fil: 'Sanggol o maliit na bata' },
    sign: 'baby',
    signs: [
      { en: 'Cannot drink or breastfeed', fil: 'Hindi makainom o makasuso' },
      { en: 'Vomits everything', fil: 'Isinusuka ang lahat' },
      { en: 'Convulsions (seizure)', fil: 'Kinukumbulsyon' },
      { en: 'Very sleepy or will not wake up', fil: 'Sobrang antok o ayaw magising' },
      {
        en: 'Newborn with fever, feels cold, or is not feeding',
        fil: 'Bagong silang na may lagnat, nanlalamig o ayaw sumuso',
      },
    ],
    sources: [
      {
        label: 'WHO and UNICEF: childhood illness chart booklet',
        url: 'https://platform.who.int/docs/default-source/mca-documents/policy-documents/operational-guidance/eri-ch-14-01-operationalguidance-2015-imnci-chart-booklet.pdf',
      },
    ],
  },
  {
    id: 'pregnant',
    title: { en: 'Pregnant', fil: 'Buntis' },
    sign: 'pregnant',
    signs: [
      { en: 'Bleeding from the vagina', fil: 'Dinudugo ang puwerta' },
      { en: 'Convulsions (seizure)', fil: 'Kinukumbulsyon' },
      {
        en: 'Bad headache with blurred sight',
        fil: 'Matinding sakit ng ulo at malabo ang paningin',
      },
      { en: 'Very bad belly pain', fil: 'Matinding sakit ng tiyan' },
      { en: 'Fever and too weak to get up', fil: 'May lagnat at hindi makabangon sa sobrang hina' },
      { en: 'Fast or difficult breathing', fil: 'Mabilis o hirap ang paghinga' },
    ],
    sources: [
      {
        label: 'Pregnancy, Childbirth, Postpartum and Newborn Care, Philippine edition',
        url: 'https://www.jica.go.jp/project/philippines/0600894/04/pdf/pcpnc_philippines.pdf',
      },
    ],
  },
  {
    id: 'dengue',
    title: { en: 'Dengue fever', fil: 'Dengue' },
    sign: 'mosquito',
    signs: [
      {
        en: 'Feels worse when the fever goes down',
        fil: 'Lalong sumasama ang pakiramdam kapag bumaba ang lagnat',
      },
      {
        en: 'Bad belly pain or keeps vomiting',
        fil: 'Matinding sakit ng tiyan o suka nang suka',
      },
      {
        en: 'Bleeding gums or nose, black stool',
        fil: 'Dumudugo ang gilagid o ilong, itim ang dumi',
      },
      { en: 'Restless, confused or very weak', fil: 'Hindi mapakali, nalilito o hinang-hina' },
      { en: 'No urine for more than 6 hours', fil: 'Mahigit 6 na oras nang hindi umiihi' },
    ],
    sources: [
      {
        label: 'PhilHealth Circular 2026-0009 (dengue)',
        url: 'https://www.philhealth.gov.ph/circulars/2026/PC2026-0009.pdf',
      },
    ],
  },
]

/** What a hospital must do in an emergency: Republic Act 10932. */
export const EMERGENCY_RIGHTS: { points: readonly Bilingual[]; source: Source } = {
  points: [
    {
      en: 'No hospital or clinic, public or private, may ask for a deposit before giving emergency care.',
      fil: 'Bawal humingi ng deposito ang ospital o clinic, gobyerno man o pribado, bago magbigay ng emergency na gamutan.',
    },
    {
      en: 'They may not turn you away in an emergency or when you are in labor.',
      fil: 'Hindi ka nila puwedeng tanggihan kung emergency o kung nagla-labor ka.',
    },
    {
      en: 'They may move you to another hospital only if they cannot treat you, you are stable, and you or your family agree. If you are unconscious and alone, they can decide.',
      fil: 'Puwede ka lang ilipat sa ibang ospital kung hindi ka nila kayang gamutin, stable ka na, at pumayag ka o ang pamilya mo. Kung wala kang malay at walang kasama, sila ang puwedeng magpasya.',
    },
    {
      en: 'You may still get a bill later. Ask for the social worker if you cannot pay.',
      fil: 'Baka may bill ka pa rin pagkatapos. Hanapin ang social worker kung hindi mo kayang magbayad.',
    },
  ],
  source: {
    label: 'Republic Act 10932 (no deposit in emergencies)',
    url: 'https://lawphil.net/statutes/repacts/ra2017/ra_10932_2017.html',
  },
}
