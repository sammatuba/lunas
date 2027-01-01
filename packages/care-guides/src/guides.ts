import { WHO_SNAKEBITE } from './emergency'
import type { CareGuide, Source } from './types'

/** When the sources below were last read. Shown on every guide. */
export const GUIDES_CHECKED = '2027-01-01'

const PHILHEALTH = 'https://www.philhealth.gov.ph'

const YAKAP_CIRCULAR: Source = {
  label: 'PhilHealth Circular 2026-0025 (YAKAP)',
  url: `${PHILHEALTH}/circulars/2026/PC2026-0025.pdf`,
}
const GAMOT_CIRCULAR: Source = {
  label: 'PhilHealth Circular 2026-0022 (GAMOT)',
  url: `${PHILHEALTH}/circulars/2026/PC2026-0022.pdf`,
}
const COVERAGE_CIRCULAR: Source = {
  label: 'PhilHealth Circular 2022-0013 (immediate eligibility)',
  url: `${PHILHEALTH}/circulars/2022/circ2022-0013.pdf`,
}
const BENEFITS_PAGE: Source = { label: 'PhilHealth benefits page', url: `${PHILHEALTH}/benefits/` }

/**
 * What patients can get, in plain words. Each fact comes from the sources
 * listed with it. Amounts and rules change: read the sources again before
 * changing a guide, and move GUIDES_CHECKED only when all were read.
 */
export const CARE_GUIDES: readonly CareGuide[] = [
  {
    slug: 'free-medicine',
    title: { en: 'Free medicine', fil: 'Libreng gamot' },
    hook: {
      en: 'Up to ₱20,000 of medicine a year for each person',
      fil: 'Hanggang ₱20,000 na gamot kada taon para sa bawat tao',
    },
    summary: {
      en: 'PhilHealth GAMOT gives each person up to ₱20,000 of listed medicines a year. You need a prescription from your YAKAP clinic.',
      fil: 'Sa PhilHealth GAMOT, may hanggang ₱20,000 na gamot ang bawat tao kada taon, basta nasa listahan ang gamot. Kailangan mo ng reseta galing sa YAKAP clinic mo.',
    },
    sign: 'medicine',
    hue: 'teal',
    need: 'gamot',
    get: [
      {
        en: 'Medicines for high blood pressure, heart disease, diabetes (with insulin), cholesterol and asthma',
        fil: 'Gamot sa high blood, sakit sa puso, diabetes (kasama ang insulin), cholesterol at hika',
      },
      {
        en: 'Antibiotics, pain relief, mental health medicines and more',
        fil: 'Antibiotic, pain reliever, gamot para sa mental health at iba pa',
      },
      {
        en: 'Up to 3 months of maintenance medicine on one prescription, given one month at a time',
        fil: 'Hanggang 3 buwang maintenance na gamot sa isang reseta. Pang-isang buwan ang ibibigay sa bawat kuha',
      },
    ],
    cost: {
      en: 'Nothing, until your ₱20,000 for the year is used up. A brand that costs more than PhilHealth’s price is not covered, so you pay for all of it.',
      fil: 'Wala, hangga’t may natitira pa sa ₱20,000 mo para sa taon. Hindi sagot ang brand na mas mahal sa presyo ng PhilHealth, kaya ikaw ang magbabayad ng buo.',
    },
    who: {
      en: 'Every Filipino with a YAKAP clinic. Children and other dependents have their own ₱20,000.',
      fil: 'Lahat ng Pilipinong may YAKAP clinic. May sariling ₱20,000 ang mga anak at iba pang dependent.',
    },
    steps: [
      {
        en: 'Go to your YAKAP clinic for a check-up. No clinic yet? Choose one first.',
        fil: 'Magpa-checkup sa YAKAP clinic mo. Wala ka pang clinic? Pumili muna ng isa.',
      },
      {
        en: 'Ask the doctor for a GAMOT prescription. It has a special code.',
        fil: 'Humingi sa doktor ng reseta para sa GAMOT. May espesyal na code ito.',
      },
      {
        en: 'Bring it to any GAMOT pharmacy. Call first to ask if they have your medicine.',
        fil: 'Dalhin ito sa kahit anong botikang kasali sa GAMOT. Tumawag muna para itanong kung may stock sila ng gamot mo.',
      },
    ],
    bring: [
      { en: 'Your GAMOT prescription', fil: 'Reseta mo para sa GAMOT' },
      { en: 'A valid government ID', fil: 'Valid na government ID' },
      {
        en: 'If you cannot go, someone who lives with you or takes care of you can. They need a signed authorization letter and both of your IDs',
        fil: 'Kung hindi mo kayang pumunta, puwede ang kasama mo sa bahay o ang nag-aalaga sa iyo. Dapat may dala silang pirmadong authorization letter at ID ninyong dalawa',
      },
    ],
    know: [
      {
        en: 'Be quick. Get antibiotics within 2 days of the prescription, and most other medicines within 2 weeks. If you are late, ask your YAKAP doctor for a new prescription.',
        fil: 'Huwag patagalin. Kunin ang antibiotic sa loob ng 2 araw mula nang ireseta ito, at ang karamihan sa ibang gamot sa loob ng 2 linggo. Kapag lumampas doon, humingi ng bagong reseta sa YAKAP doctor mo.',
      },
      {
        en: 'An ordinary prescription from another doctor does not work for GAMOT.',
        fil: 'Hindi puwede sa GAMOT ang karaniwang reseta galing sa ibang doktor.',
      },
      {
        en: 'The ₱20,000 is for medicine only. It is not cash, and it starts again every 1 January.',
        fil: 'Para sa gamot lang ang ₱20,000. Hindi ito cash, at nagsisimula ulit ito tuwing Enero 1.',
      },
    ],
    sources: [GAMOT_CIRCULAR],
  },
  {
    slug: 'free-checkup',
    title: { en: 'Check-ups and lab tests', fil: 'Checkup at lab test' },
    hook: {
      en: 'Doctor and lab tests, free in government clinics',
      fil: 'Doktor at lab test, libre sa clinic ng gobyerno',
    },
    summary: {
      en: 'With PhilHealth YAKAP you choose one clinic for check-ups, lab tests and medicines. Government YAKAP clinics are free. Private ones may charge up to ₱900 a year.',
      fil: 'Sa PhilHealth YAKAP, pipili ka ng isang clinic para sa checkup, lab test at gamot. Libre sa YAKAP clinic ng gobyerno. Hanggang ₱900 kada taon ang puwedeng singilin ng pribado.',
    },
    sign: 'checkup',
    hue: 'green',
    need: 'yakap',
    get: [
      { en: 'Check-ups with a doctor', fil: 'Checkup sa doktor' },
      {
        en: '15 kinds of tests the doctor may ask for, such as blood sugar, cholesterol, urine, chest X-ray and ECG',
        fil: '15 uri ng test na puwedeng ipagawa ng doktor, tulad ng blood sugar, cholesterol, ihi, chest X-ray at ECG',
      },
      {
        en: 'Cancer screening if the doctor refers you, such as mammogram, breast ultrasound and colonoscopy',
        fil: 'Cancer screening kung ire-refer ka ng doktor, tulad ng mammogram, breast ultrasound at colonoscopy',
      },
      {
        en: 'Prescriptions for free medicine (GAMOT)',
        fil: 'Reseta para sa libreng gamot (GAMOT)',
      },
    ],
    cost: {
      en: 'Government YAKAP clinic: nothing. Private YAKAP clinic: up to ₱900 for the whole year.',
      fil: 'YAKAP clinic ng gobyerno: walang bayad. Pribadong YAKAP clinic: hanggang ₱900 para sa buong taon.',
    },
    who: {
      en: 'All Filipinos, including children and other dependents. Each person needs their own PhilHealth number.',
      fil: 'Lahat ng Pilipino, pati mga anak at iba pang dependent. Kailangang may sariling PhilHealth number ang bawat isa.',
    },
    steps: [
      {
        en: 'Get a PhilHealth number (PIN) if you do not have one yet.',
        fil: 'Kumuha ng PhilHealth number (PIN) kung wala ka pa.',
      },
      {
        en: 'Choose a YAKAP clinic near you. You can sign up at the clinic, in the eGovPH app or at a PhilHealth office.',
        fil: 'Pumili ng YAKAP clinic na malapit sa iyo. Puwedeng magpalista sa clinic mismo, sa eGovPH app o sa opisina ng PhilHealth.',
      },
      {
        en: 'Go for your first check-up and sign the YAKAP slip.',
        fil: 'Pumunta sa unang checkup mo at pirmahan ang YAKAP slip.',
      },
    ],
    bring: [
      { en: 'Your PhilHealth number', fil: 'PhilHealth number mo' },
      { en: 'A valid ID', fil: 'Valid ID' },
    ],
    know: [
      {
        en: 'If a clinic says “ubos na ang allocation mo”, that is wrong. PhilHealth says there is no such limit on your check-ups and tests.',
        fil: 'Kapag sinabi ng clinic na “ubos na ang allocation mo”, mali iyon. Ayon sa PhilHealth, walang ganoong limit sa mga checkup at test mo.',
      },
      {
        en: 'Go to the clinic you signed up with. Other clinics may charge you.',
        fil: 'Pumunta sa clinic kung saan ka nakalista. Puwede kang singilin ng ibang clinic.',
      },
      {
        en: 'You can change clinics any time before you sign this year’s YAKAP slip. After that, usually only from October to December, for the next year.',
        fil: 'Puwede kang lumipat ng clinic anumang oras bago ka pumirma ng YAKAP slip ngayong taon. Pagkatapos noon, kadalasan Oktubre hanggang Disyembre lang, para sa susunod na taon.',
      },
    ],
    sources: [YAKAP_CIRCULAR],
  },
  {
    slug: 'animal-bite',
    title: { en: 'Bitten by a dog or cat', fil: 'Nakagat ng aso o pusa' },
    hook: {
      en: 'Wash it now, then get the shots today',
      fil: 'Hugasan agad, tapos magpabakuna ngayong araw',
    },
    summary: {
      en: 'Wash the wound now, then go to an animal bite center today. Rabies kills, but shots given in time prevent it.',
      fil: 'Hugasan agad ang sugat, tapos pumunta sa animal bite center ngayong araw. Nakakamatay ang rabies, pero naiiwasan ito kung mababakunahan ka agad.',
    },
    sign: 'dog',
    hue: 'orange',
    need: 'animal-bite',
    urgent: {
      en: 'Wash the bite or scratch with soap and running water for 15 minutes. Go for treatment right away, even if it is small or not bleeding. Go too if an animal licked your eyes, mouth or broken skin. Was it a snake? Go to a hospital emergency room now.',
      fil: 'Hugasan ng sabon at umaagos na tubig ang kagat o kalmot nang 15 minuto. Magpagamot agad, kahit maliit lang ito o hindi nagdurugo. Magpagamot din kung nadilaan ng hayop ang mata, bibig o sugat mo. Ahas ba ang kumagat? Pumunta agad sa emergency room ng ospital.',
    },
    get: [
      { en: 'Rabies vaccine', fil: 'Bakuna kontra rabies' },
      {
        en: 'Rabies immunoglobulin, an extra shot for a bite or scratch that broke the skin, or a lick on broken skin, eyes or mouth',
        fil: 'Rabies immunoglobulin, dagdag na turok para sa kagat o kalmot na tumagos sa balat, o dila ng hayop sa sugat, mata o bibig',
      },
      {
        en: 'Wound care, tetanus shot and antibiotics if needed',
        fil: 'Paggamot sa sugat, bakuna kontra tetano at antibiotic kung kailangan',
      },
    ],
    cost: {
      en: 'PhilHealth pays the center ₱5,850 for wounds that broke the skin or bled, and bites on the head or neck. Ask the center what is left for you to pay.',
      fil: '₱5,850 ang ibinabayad ng PhilHealth sa center para sa sugat na tumagos sa balat o nagdugo, at sa kagat sa ulo o leeg. Itanong sa center kung may babayaran ka pa, at magkano.',
    },
    who: {
      en: 'Anyone who was bitten or scratched should go, or was licked on broken skin, eyes or mouth. The PhilHealth payment is for members and their dependents.',
      fil: 'Dapat pumunta ang kahit sinong nakagat o nakalmot, o nadilaan sa sugat, mata o bibig. Ang bayad ng PhilHealth ay para sa mga miyembro at mga dependent nila.',
    },
    steps: [
      {
        en: 'Wash the wound with soap and running water for 15 minutes.',
        fil: 'Hugasan ng sabon at umaagos na tubig ang sugat nang 15 minuto.',
      },
      {
        en: 'Go to an animal bite center the same day. Call first to ask if they are open and have vaccine.',
        fil: 'Pumunta sa animal bite center sa araw ding iyon. Tumawag muna para itanong kung bukas sila at may bakuna.',
      },
      {
        en: 'Go back for every shot on your schedule, even if you feel well.',
        fil: 'Bumalik para sa bawat bakuna na nasa iskedyul mo, kahit maayos ang pakiramdam mo.',
      },
    ],
    bring: [
      {
        en: 'A valid ID and your PhilHealth number, if you have them',
        fil: 'Valid ID at PhilHealth number, kung mayroon ka',
      },
      {
        en: 'What you know about the animal: whose it is, and if it was vaccinated',
        fil: 'Ang alam mo tungkol sa hayop: kung kanino ito, at kung nabakunahan na',
      },
    ],
    know: [
      {
        en: 'Do not put garlic, chili, vinegar or plant juice on the wound.',
        fil: 'Huwag lagyan ng bawang, sili, suka o katas ng halaman ang sugat.',
      },
      {
        en: 'Do not wait to see if the animal gets sick.',
        fil: 'Huwag nang hintayin kung magkakasakit ang hayop.',
      },
      {
        en: 'If the center is closed or has no vaccine, go to a hospital emergency room.',
        fil: 'Kung sarado o walang bakuna ang center, pumunta sa emergency room ng ospital.',
      },
    ],
    sources: [
      {
        label: 'World Health Organization: Rabies (17 September 2026)',
        url: 'https://www.who.int/news-room/fact-sheets/detail/rabies',
      },
      WHO_SNAKEBITE,
      BENEFITS_PAGE,
    ],
  },
  {
    slug: 'hospital-bill',
    title: { en: 'Help with a hospital bill', fil: 'Tulong sa bayarin sa ospital' },
    hook: { en: 'Who to ask before you go home', fil: 'Kanino lalapit bago umuwi' },
    summary: {
      en: 'PhilHealth is taken off your bill first. If you still cannot pay, ask the hospital’s social worker or Malasakit Center before you go home.',
      fil: 'Ibinabawas muna ang PhilHealth sa bill mo. Kung hindi mo pa rin kayang magbayad, lumapit sa social worker o Malasakit Center ng ospital bago umuwi.',
    },
    sign: 'hospital',
    hue: 'blue',
    need: 'hospital',
    get: [
      {
        en: 'In a DOH hospital, ward patients can have zero balance: nothing left to pay for the room, doctors, medicines and tests',
        fil: 'Sa ospital ng DOH, puwedeng mag-zero balance ang mga pasyente sa ward: wala nang babayaran sa kuwarto, doktor, gamot at test',
      },
      {
        en: 'Malasakit Center: one free desk for DOH, DSWD, PCSO and PhilHealth help',
        fil: 'Malasakit Center: iisang libreng desk para sa tulong ng DOH, DSWD, PCSO at PhilHealth',
      },
      {
        en: 'Government medical assistance (MAIFIP), if the hospital has funds for it',
        fil: 'Medical assistance ng gobyerno (MAIFIP), kung may pondo nito ang ospital',
      },
    ],
    cost: {
      en: 'Asking for help is free. How much they can give depends on your case and on available funds.',
      fil: 'Walang bayad ang paghingi ng tulong. Depende sa kalagayan mo at sa pondong mayroon sila kung magkano ang maibibigay.',
    },
    who: {
      en: 'Patients who are poor or cannot afford the bill. You do not have to be a 4Ps member.',
      fil: 'Mahihirap na pasyente, o mga hindi kayang bayaran ang bill. Hindi mo kailangang maging miyembro ng 4Ps.',
    },
    steps: [
      {
        en: 'Tell the billing section you want to use PhilHealth. No number yet? The hospital must help you register.',
        fil: 'Sabihin sa billing na gagamit ka ng PhilHealth. Wala ka pang number? Dapat kang tulungan ng ospital na magparehistro.',
      },
      {
        en: 'Ask for the medical social worker or the Malasakit Center.',
        fil: 'Hanapin ang medical social worker o ang Malasakit Center.',
      },
      {
        en: 'Show your papers and explain what you can and cannot pay.',
        fil: 'Ipakita ang mga papeles mo at ipaliwanag kung ano ang kaya mo at hindi mo kayang bayaran.',
      },
    ],
    bring: [
      {
        en: 'The hospital bill (statement of account), or the prescription or test request',
        fil: 'Ang bill ng ospital (statement of account), o ang reseta o request para sa test',
      },
      {
        en: 'A valid ID of the patient or a close relative',
        fil: 'Valid ID ng pasyente o malapit na kamag-anak',
      },
      {
        en: 'Any one of these: social worker’s certificate, barangay Certificate of Indigency, or 4Ps ID',
        fil: 'Kahit isa lang dito: certificate galing sa social worker, Certificate of Indigency galing sa barangay, o 4Ps ID',
      },
    ],
    know: [
      {
        en: 'You do not need a letter from a politician.',
        fil: 'Hindi mo kailangan ng sulat galing sa politiko.',
      },
      {
        en: 'Zero balance is for ward beds in DOH hospitals. Private rooms are not included. Most city and provincial hospitals are not part of it yet, so ask first.',
        fil: 'Para sa mga nasa ward ng ospital ng DOH ang zero balance. Hindi kasama ang private room. Hindi pa kasali ang karamihan sa mga ospital ng lungsod at probinsya, kaya magtanong muna.',
      },
      {
        en: 'A hospital cannot keep a ward patient who is well enough to leave but cannot pay. You sign a promissory note with a co-maker or a mortgage. You still owe the money.',
        fil: 'Kapag puwede nang umuwi ang pasyente sa ward pero walang pambayad, hindi siya puwedeng pigilan ng ospital. Pipirma ka ng promissory note na may co-maker o sangla. Utang mo pa rin ang hindi nabayaran.',
      },
      {
        en: 'DSWD also helps with medical costs (AICS). Bring an ID, the medical certificate and the bill or prescription.',
        fil: 'Tumutulong din ang DSWD sa gastos sa pagpapagamot (AICS). Magdala ng ID, medical certificate at bill o reseta.',
      },
    ],
    sources: [
      {
        label: 'DBM: Zero Balance Billing funds (2026)',
        url: 'https://www.dbm.gov.ph/index.php/management-2/4192-dbm-approves-p10-377-b-for-zero-balance-billing-boosts-gov-t-push-to-free-patients-from-hospital-costs',
      },
      {
        label: 'DOH Administrative Order 2026-0031 (MAIFIP)',
        url: 'https://sites.google.com/view/doh-hfdb/2026-q1-updates/ao-2026-0031',
      },
      {
        label: 'Republic Act 11463 (Malasakit Centers)',
        url: 'https://lawphil.net/statutes/repacts/ra2019/ra_11463_2019.html',
      },
      {
        label: 'Republic Act 9439 (no hospital detention)',
        url: 'https://lawphil.net/statutes/repacts/ra2007/ra_9439_2007.html',
      },
      {
        label: 'Philstar: guarantee letters are not needed (January 2026)',
        url: 'https://www.philstar.com/headlines/2026/01/09/2499416/what-happens-guarantee-letters-under-zero-balance-billing-policy',
      },
      {
        label: 'GMA: how to apply for DSWD AICS (May 2026)',
        url: 'https://www.gmanetwork.com/news/balitambayan/talakayan/988666/middle-class-maaaring-tumanggap-ng-ayudang-aics-ng-dswd-alamin-ang-proseso/story/',
      },
    ],
  },
  {
    slug: 'no-contributions',
    title: { en: 'PhilHealth with no contributions', fil: 'PhilHealth kahit walang hulog' },
    hook: { en: 'You can still use it', fil: 'Magagamit mo pa rin' },
    summary: {
      en: 'Every Filipino can use PhilHealth, even with missed payments. A hospital may not ask you for proof of contributions.',
      fil: 'Puwedeng gumamit ng PhilHealth ang bawat Pilipino, kahit may mga buwang hindi nahulugan. Hindi ka puwedeng hingan ng ospital ng patunay ng hulog (proof of contribution).',
    },
    sign: 'card',
    hue: 'green',
    get: [
      {
        en: 'The same basic benefits, even if payments were missed',
        fil: 'Pareho pa rin ang basic na benepisyo, kahit may mga hulog na hindi nabayaran',
      },
      {
        en: 'Help from the hospital to register if you have no PhilHealth number',
        fil: 'Tulong ng ospital para makapagparehistro kung wala ka pang PhilHealth number',
      },
    ],
    cost: {
      en: 'Using your benefit is not blocked by missed payments. But if you are supposed to pay contributions, the unpaid months stay as a debt with interest.',
      fil: 'Magagamit mo ang benepisyo kahit may mga hulog na hindi nabayaran. Pero kung dapat kang naghuhulog, utang mo pa rin ang mga buwang hindi nabayaran, at may interes ito.',
    },
    who: {
      en: 'All Filipino citizens. If you truly cannot pay, a social worker can ask the government to pay for you.',
      fil: 'Lahat ng Pilipino. Kung talagang hindi mo kayang magbayad, puwedeng hilingin ng social worker sa gobyerno na sagutin ang hulog mo.',
    },
    steps: [
      {
        en: 'At the hospital or clinic, say you want to use PhilHealth.',
        fil: 'Sa ospital o clinic, sabihing gagamit ka ng PhilHealth.',
      },
      {
        en: 'No number? Ask them to register you there.',
        fil: 'Wala kang number? Magpatulong doon na magparehistro.',
      },
      {
        en: 'Cannot pay contributions? Ask a social worker at the hospital, DSWD or your city or municipal hall to assess you.',
        fil: 'Hindi mo kayang maghulog? Magpa-assess sa social worker ng ospital, DSWD o munisipyo.',
      },
    ],
    bring: [
      {
        en: 'Any valid ID. The PhilHealth card itself is not required.',
        fil: 'Kahit anong valid ID. Hindi kailangan ang mismong PhilHealth card.',
      },
    ],
    know: [
      {
        en: 'If you have a job or an income, keep paying. Members with 15 payments in the last 18 months get more help with hospital stays starting 2027.',
        fil: 'Kung may trabaho o kita ka, ituloy ang paghuhulog. Simula 2027, mas malaki ang tulong sa pagpapaospital ng mga miyembrong may 15 hulog sa huling 18 buwan.',
      },
      {
        en: 'Do you pay for yourself and missed months from November 2019 to December 2025? Ask a PhilHealth office to remove the interest and let you pay in parts. You must be paid up from 2026 on and signed up for YAKAP. Apply by 31 December 2027.',
        fil: 'Ikaw ba ang naghuhulog para sa sarili mo, at may hindi ka nabayaran mula Nobyembre 2019 hanggang Disyembre 2025? Hilingin sa opisina ng PhilHealth na alisin ang interes at payagan kang magbayad nang hulugan. Dapat bayad ang hulog mo mula 2026 at nakalista ka sa YAKAP. Mag-apply hanggang Disyembre 31, 2027.',
      },
      {
        en: 'PhilHealth warns about fake websites. The real one is philhealth.gov.ph.',
        fil: 'Nagbababala ang PhilHealth tungkol sa mga pekeng website. Ang totoo ay philhealth.gov.ph.',
      },
    ],
    sources: [
      COVERAGE_CIRCULAR,
      {
        label: 'PhilHealth Circular 2026-0010 (interest on missed payments)',
        url: `${PHILHEALTH}/circulars/2026/PC2026-0010.pdf`,
      },
      {
        label: 'PhilHealth questions and answers on Circular 2026-0023',
        url: `${PHILHEALTH}/circulars/2026/TS-PC-2026-0023-ENGLISH.pdf`,
      },
      {
        label: 'PhilHealth Advisory 2026-0024 (fake websites)',
        url: `${PHILHEALTH}/advisories/2026/PA2026-0024.pdf`,
      },
    ],
  },
  {
    slug: 'giving-birth',
    title: { en: 'Pregnancy and giving birth', fil: 'Pagbubuntis at panganganak' },
    hook: {
      en: 'Check-ups and birth covered in a ward bed',
      fil: 'Sagot ang checkup at panganganak sa ward',
    },
    summary: {
      en: 'PhilHealth covers 8 check-ups, tests and the birth. In a basic or ward bed at an accredited place, you pay nothing for covered care.',
      fil: 'Sagot ng PhilHealth ang 8 checkup, mga test at ang panganganak. Sa basic o ward na kama ng accredited na ospital o lying-in, wala kang babayaran sa mga serbisyong sagot ng PhilHealth.',
    },
    sign: 'pregnant',
    hue: 'pink',
    need: 'maternity',
    urgent: {
      en: 'Go to a hospital now, day or night, for bleeding, convulsions, bad headache with blurred sight, very bad belly pain, fever with weakness, or trouble breathing.',
      fil: 'Pumunta agad sa ospital, araw man o gabi, kung dinudugo ka, kinukumbulsyon, matindi ang sakit ng ulo at malabo ang paningin, matindi ang sakit ng tiyan, nilalagnat at nanghihina, o hirap huminga.',
    },
    get: [
      {
        en: '8 check-ups before birth, with the listed lab tests and ultrasound',
        fil: '8 checkup bago manganak, kasama ang mga lab test at ultrasound na nasa listahan',
      },
      {
        en: 'Normal birth in a birthing home or hospital, or a cesarean in a hospital if the doctor says you need it',
        fil: 'Normal na panganganak sa lying-in o ospital, o cesarean (CS) sa ospital kung sabi ng doktor ay kailangan',
      },
      {
        en: 'Check-ups for mother and care for the newborn after birth',
        fil: 'Checkup ng nanay at pag-aalaga sa bagong silang na sanggol pagkatapos manganak',
      },
    ],
    cost: {
      en: 'Nothing for covered care in a basic or ward bed, in government and private accredited places. Private rooms and extra requests cost more.',
      fil: 'Walang bayad ang mga serbisyong sagot ng PhilHealth sa basic o ward na kama, gobyerno man o pribado, basta accredited. May dagdag na bayad ang private room at mga ekstrang hiling.',
    },
    who: {
      en: 'Every pregnant PhilHealth member or dependent. First-time mothers with no complications may use birthing homes again.',
      fil: 'Bawat buntis na miyembro o dependent ng PhilHealth. Puwede na ulit sa lying-in ang unang panganganak kung walang komplikasyon.',
    },
    steps: [
      {
        en: 'Have your first check-up as soon as you know you are pregnant.',
        fil: 'Magpa-checkup agad kapag nalaman mong buntis ka.',
      },
      {
        en: 'Ask where you can safely give birth. If the pregnancy is high-risk, plan for a hospital.',
        fil: 'Itanong kung saan ka ligtas na manganganak. Kung high-risk ang pagbubuntis mo, planuhing sa ospital manganak.',
      },
      {
        en: 'Ask if the place is PhilHealth-accredited, and ask for a basic or ward bed.',
        fil: 'Itanong kung accredited ng PhilHealth ang lugar, at humingi ng basic o ward na kama.',
      },
    ],
    bring: [
      {
        en: 'A valid ID and your PhilHealth number, if you have one',
        fil: 'Valid ID at PhilHealth number, kung mayroon ka',
      },
      {
        en: 'Your Mother and Child Book or check-up records',
        fil: 'Mother and Child Book mo o record ng mga checkup',
      },
    ],
    know: [
      {
        en: 'If labor has started, a hospital may not turn you away or ask for a deposit first.',
        fil: 'Kung nagla-labor ka na, hindi ka puwedeng tanggihan o hingan muna ng deposito ng ospital.',
      },
    ],
    sources: [
      {
        label: 'PhilHealth questions and answers on Circular 2026-0005 (hospitals)',
        url: `${PHILHEALTH}/circulars/2026/TS-PC-2026-0005-English.pdf`,
      },
      {
        label: 'PhilHealth questions and answers on Circular 2026-0006 (birthing homes)',
        url: `${PHILHEALTH}/circulars/2026/TS-PC-2026-0006-English.pdf`,
      },
      {
        label: 'PhilHealth Advisory 2026-0064 (first births)',
        url: `${PHILHEALTH}/advisories/2026/PA2026-0064.pdf`,
      },
      {
        label: 'Pregnancy, Childbirth, Postpartum and Newborn Care, Philippine edition',
        url: 'https://www.jica.go.jp/project/philippines/0600894/04/pdf/pcpnc_philippines.pdf',
      },
    ],
  },
  {
    slug: 'dialysis',
    title: { en: 'Dialysis', fil: 'Dialysis' },
    hook: { en: '156 sessions a year', fil: '156 session kada taon' },
    summary: {
      en: 'PhilHealth pays for 156 hemodialysis sessions a year, enough for 3 a week. You should not be charged for what the package covers.',
      fil: 'Sagot ng PhilHealth ang 156 hemodialysis session kada taon, sapat para sa 3 beses sa isang linggo. Hindi ka dapat singilin sa mga kasama sa package.',
    },
    sign: 'dialysis',
    hue: 'violet',
    need: 'dialysis',
    get: [
      {
        en: '156 sessions a year. PhilHealth pays the center ₱6,350 for each one',
        fil: '156 session kada taon. ₱6,350 ang bayad ng PhilHealth sa center para sa bawat session',
      },
      {
        en: 'The medicines, supplies and lab tests in the package that your kidney doctor orders',
        fil: 'Mga gamot, gamit at lab test na kasama sa package at iniutos ng kidney doctor mo',
      },
    ],
    cost: {
      en: 'Nothing for what the package covers, in government and private centers. The kidney doctor may charge up to ₱450 for extra services, and a center may charge for things outside the package.',
      fil: 'Walang bayad ang mga kasama sa package, gobyerno man o pribado ang center. Puwedeng maningil ang kidney doctor ng hanggang ₱450 para sa dagdag na serbisyo, at ang center para sa mga wala sa package.',
    },
    who: {
      en: 'PhilHealth members and dependents with stage 5 chronic kidney disease.',
      fil: 'Mga miyembro at dependent ng PhilHealth na may stage 5 chronic kidney disease.',
    },
    steps: [
      {
        en: 'Ask your kidney doctor for a dialysis prescription and medical abstract.',
        fil: 'Humingi sa kidney doctor ng reseta para sa dialysis at medical abstract.',
      },
      {
        en: 'Call dialysis centers near you and ask which days have a free slot.',
        fil: 'Tumawag sa mga dialysis center na malapit sa iyo at itanong kung anong araw may bakante.',
      },
      {
        en: 'Ask the center to register you with PhilHealth for dialysis.',
        fil: 'Sabihin sa center na irehistro ka sa PhilHealth para sa dialysis.',
      },
    ],
    bring: [
      {
        en: 'Prescription, medical abstract and latest lab results',
        fil: 'Reseta, medical abstract at pinakahuling lab result',
      },
      { en: 'A valid ID and your PhilHealth number', fil: 'Valid ID at PhilHealth number mo' },
    ],
    know: [
      {
        en: 'If a center charges you, ask which item is outside the package.',
        fil: 'Kung sinisingil ka ng center, itanong kung alin ang wala sa package.',
      },
      {
        en: 'A hospital stay for another illness does not use up your 156 sessions.',
        fil: 'Hindi nababawasan ang 156 session mo kapag na-confine ka dahil sa ibang sakit.',
      },
    ],
    sources: [
      {
        label: 'PhilHealth Circular 2024-0023 (dialysis)',
        url: `${PHILHEALTH}/circulars/2024/PC2024-0023.pdf`,
      },
      {
        label: 'PhilHealth questions and answers on Circular 2024-0023 (dialysis)',
        url: `${PHILHEALTH}/circulars/2024/TS_PC2024-0023.pdf`,
      },
    ],
  },
  {
    slug: 'tb',
    title: { en: 'TB or a long cough', fil: 'TB o matagal na ubo' },
    hook: {
      en: 'Free testing and medicine at health centers',
      fil: 'Libreng test at gamot sa health center',
    },
    summary: {
      en: 'Coughing for 2 weeks or more? Get tested for TB. The DOH says testing and medicines are free at government health centers. TB can be cured.',
      fil: 'Dalawang linggo ka na bang inuubo, o higit pa? Magpa-test para sa TB. Ayon sa DOH, libre ang test at gamot sa mga health center ng gobyerno. Napapagaling ang TB.',
    },
    sign: 'cough',
    hue: 'brown',
    need: 'tb-dots',
    get: [
      { en: 'A test to find out if it is TB', fil: 'Test para malaman kung TB ito' },
      {
        en: 'TB medicines and check-ups until you are cured',
        fil: 'Gamot sa TB at checkup hanggang gumaling ka',
      },
    ],
    cost: {
      en: 'Free at government health centers. Private clinics may charge, so ask first.',
      fil: 'Libre sa mga health center ng gobyerno. Baka may bayad sa pribadong clinic, kaya magtanong muna.',
    },
    who: {
      en: 'Anyone with a long cough, or who lives with someone who has TB.',
      fil: 'Kahit sinong matagal nang inuubo, o may kasama sa bahay na may TB.',
    },
    steps: [
      {
        en: 'Go to the nearest health center or TB-DOTS center. Wear a mask.',
        fil: 'Pumunta sa pinakamalapit na health center o TB-DOTS center. Magsuot ng mask.',
      },
      {
        en: 'Take the test and wait for the result.',
        fil: 'Magpa-test at hintayin ang resulta.',
      },
      {
        en: 'If it is TB, take all the medicine until the health worker says you are done.',
        fil: 'Kung TB nga, inumin ang lahat ng gamot hanggang sabihin ng health worker na tapos ka na.',
      },
    ],
    bring: [
      { en: 'A valid ID, if you have one', fil: 'Valid ID, kung mayroon ka' },
      {
        en: 'Old X-rays or test results, if you have them',
        fil: 'Mga lumang X-ray o resulta ng test, kung mayroon ka',
      },
    ],
    know: [
      {
        en: 'Do not stop the medicine early, even if you feel better. TB can come back and be harder to treat.',
        fil: 'Huwag itigil ang gamot hangga’t hindi pa tapos, kahit bumuti na ang pakiramdam mo. Puwedeng bumalik ang TB at maging mas mahirap gamutin.',
      },
      {
        en: 'Your YAKAP doctor can also prescribe TB medicine through GAMOT. It does not use up your ₱20,000. Get it within 2 days.',
        fil: 'Puwede ka ring resetahan ng doktor mo sa YAKAP ng gamot sa TB na makukuha sa GAMOT. Hindi ito ibabawas sa ₱20,000 mo. Kunin ito sa loob ng 2 araw.',
      },
    ],
    sources: [
      {
        label: 'DZRH: DOH guarantees free TB medicines',
        url: 'https://www.dzrh.com.ph/post/doh-guarantees-free-tb-meds-prioritizes-2027-budget-allocation',
      },
      {
        label: 'PhilHealth questions and answers on Circular 2026-0018 (TB medicine)',
        url: `${PHILHEALTH}/circulars/2026/TS-PC-2026-0018-ENGLISH.pdf`,
      },
    ],
  },
  {
    slug: 'hiv',
    title: { en: 'HIV care', fil: 'Gamutan sa HIV' },
    hook: {
      en: 'Private, and no charge for covered care',
      fil: 'Confidential, at walang bayad ang sagot ng PhilHealth',
    },
    summary: {
      en: 'HIV medicine and tests covered by PhilHealth cost you nothing at accredited treatment hubs. They must keep your information private.',
      fil: 'Walang bayad ang gamot at test sa HIV na sagot ng PhilHealth sa mga accredited na treatment hub. Dapat nilang panatilihing confidential ang impormasyon mo.',
    },
    sign: 'hiv',
    hue: 'slate',
    need: 'hiv-treatment',
    get: [
      { en: 'HIV medicine (antiretrovirals)', fil: 'Gamot sa HIV (antiretroviral)' },
      { en: 'CD4, viral load and other lab tests', fil: 'CD4, viral load at iba pang lab test' },
      {
        en: 'Check-ups and counseling, also online',
        fil: 'Checkup at counseling, puwede ring online',
      },
    ],
    cost: {
      en: 'Nothing for covered services. PhilHealth pays the treatment hub.',
      fil: 'Walang bayad ang mga serbisyong sagot ng PhilHealth. Ang PhilHealth ang nagbabayad sa treatment hub.',
    },
    who: {
      en: 'PhilHealth members and dependents living with HIV.',
      fil: 'Mga miyembro at dependent ng PhilHealth na may HIV.',
    },
    steps: [
      {
        en: 'Call or visit an HIV treatment hub. You can ask questions first.',
        fil: 'Tumawag o pumunta sa HIV treatment hub. Puwede ka munang magtanong.',
      },
      {
        en: 'Ask to use PhilHealth for your HIV treatment.',
        fil: 'Sabihing gagamit ka ng PhilHealth para sa gamutan mo sa HIV.',
      },
      {
        en: 'Start treatment and go to your check-ups.',
        fil: 'Simulan ang gamutan at pumunta sa mga checkup mo.',
      },
    ],
    bring: [
      {
        en: 'A valid ID and your PhilHealth number, if you have one',
        fil: 'Valid ID at PhilHealth number, kung mayroon ka',
      },
    ],
    know: [
      {
        en: 'PhilHealth and the hub must not text, email or write to your family about this benefit.',
        fil: 'Bawal mag-text, mag-email o sumulat sa pamilya mo ang PhilHealth at ang hub tungkol sa benepisyong ito.',
      },
    ],
    sources: [
      {
        label: 'PhilHealth questions and answers on Circular 2026-0024 (HIV)',
        url: `${PHILHEALTH}/circulars/2026/PC-2026-0024-TS-English.pdf`,
      },
    ],
  },
  {
    slug: 'dental-care',
    title: { en: 'Dental care', fil: 'Alaga sa ngipin' },
    hook: {
      en: 'Check, cleaning and emergency extraction',
      fil: 'Checkup, linis at emergency na bunot',
    },
    summary: {
      en: 'PhilHealth covers a dental check, cleaning, fluoride and emergency tooth extraction, if your YAKAP clinic refers you.',
      fil: 'Sagot ng PhilHealth ang dental checkup, linis, fluoride at emergency na bunot ng ngipin, kung ire-refer ka ng YAKAP clinic mo.',
    },
    sign: 'tooth',
    hue: 'sky',
    need: 'dental',
    get: [
      { en: 'Dental check, cleaning and fluoride', fil: 'Dental checkup, linis at fluoride' },
      {
        en: 'Sealant for up to 2 teeth a year, if needed',
        fil: 'Sealant sa hanggang 2 ngipin kada taon, kung kailangan',
      },
      {
        en: 'Emergency extraction for bad toothache',
        fil: 'Emergency na bunot para sa matinding sakit ng ngipin',
      },
    ],
    cost: {
      en: 'Nothing at government dental clinics. Private clinics may charge extra, up to a limit set by PhilHealth.',
      fil: 'Walang bayad sa dental clinic ng gobyerno. Puwedeng may dagdag na singil ang pribadong clinic, hanggang sa limit na itinakda ng PhilHealth.',
    },
    who: {
      en: 'All PhilHealth members and dependents.',
      fil: 'Lahat ng miyembro at dependent ng PhilHealth.',
    },
    steps: [
      { en: 'Sign up with a YAKAP clinic.', fil: 'Magpalista sa isang YAKAP clinic.' },
      {
        en: 'Ask for a referral to a dental clinic.',
        fil: 'Humingi ng referral sa dental clinic.',
      },
      {
        en: 'Call the dental clinic for a schedule.',
        fil: 'Tumawag sa dental clinic para sa iskedyul.',
      },
    ],
    bring: [
      { en: 'The referral from your YAKAP clinic', fil: 'Ang referral galing sa YAKAP clinic mo' },
      { en: 'A valid ID and your PhilHealth number', fil: 'Valid ID at PhilHealth number mo' },
    ],
    know: [
      {
        en: 'Dentures and braces are not on the PhilHealth list.',
        fil: 'Wala sa listahan ng PhilHealth ang pustiso at braces.',
      },
    ],
    sources: [
      {
        label: 'PhilHealth questions and answers on Circular 2024-0034 (dental)',
        url: `${PHILHEALTH}/circulars/2024/TS_PC2024-0034.pdf`,
      },
    ],
  },
  {
    slug: 'senior-pwd-discount',
    title: { en: 'Senior and PWD discounts', fil: 'Diskuwento ng senior at PWD' },
    hook: {
      en: '20% off medicines and medical fees',
      fil: '20% bawas sa gamot at bayad sa pagpapagamot',
    },
    summary: {
      en: 'Seniors (60 and up) and persons with disability get 20% off medicines and many medical fees, with no VAT.',
      fil: 'May 20% na diskuwento at walang VAT ang mga senior (60 pataas) at PWD sa gamot at sa maraming bayarin sa pagpapagamot.',
    },
    sign: 'heart',
    hue: 'slate',
    get: [
      { en: '20% off medicines, and no VAT', fil: '20% diskuwento sa gamot, at walang VAT' },
      {
        en: '20% off doctors’ fees, dental care and lab tests in private clinics and hospitals',
        fil: '20% diskuwento sa bayad sa doktor, dentista at lab test sa pribadong clinic at ospital',
      },
      {
        en: 'PWDs: the same discount in government facilities too',
        fil: 'Para sa PWD: pareho rin ang diskuwento sa mga pagamutan ng gobyerno',
      },
    ],
    cost: { en: 'The discount is free to use.', fil: 'Walang bayad ang paggamit ng diskuwento.' },
    who: {
      en: 'Filipinos aged 60 and up who live in the country, and Filipinos with a PWD ID.',
      fil: 'Mga Pilipinong 60 pataas na nakatira sa bansa, at mga Pilipinong may PWD ID.',
    },
    steps: [
      {
        en: 'Get an ID from the senior citizens or PWD office at your city or municipal hall.',
        fil: 'Kumuha ng ID sa opisina ng senior citizens o PWD sa city hall o munisipyo ng lugar mo.',
      },
      {
        en: 'Show the ID before you pay.',
        fil: 'Ipakita ang ID bago magbayad.',
      },
    ],
    bring: [
      {
        en: 'Senior citizen ID, passport or other proof of age. For PWDs, the PWD ID',
        fil: 'Senior citizen ID, passport o ibang patunay ng edad. Para sa PWD, ang PWD ID',
      },
      { en: 'The prescription, when buying medicine', fil: 'Ang reseta, kapag bibili ng gamot' },
    ],
    know: [
      {
        en: 'If you are both a senior and a PWD, you can use only one of the two discounts.',
        fil: 'Kung senior ka at PWD rin, isa lang sa dalawang diskuwento ang puwede mong gamitin.',
      },
    ],
    sources: [
      {
        label: 'Republic Act 9994 (senior citizens)',
        url: 'https://lawphil.net/statutes/repacts/ra2010/ra_9994_2010.html',
      },
      {
        label: 'Republic Act 10754 (persons with disability)',
        url: 'https://lawphil.net/statutes/repacts/ra2016/ra_10754_2016.html',
      },
    ],
  },
]

const BY_SLUG = new Map(CARE_GUIDES.map((guide) => [guide.slug, guide]))

export function careGuide(slug: string | null | undefined): CareGuide | null {
  return (slug && BY_SLUG.get(slug)) || null
}
