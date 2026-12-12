// Each branch's printed Cash Memo (from the stores' own bill books), redrawn for bill PDFs.
// Keyed by branch code. Texts are copied from the printed memos; keep them in sync with them.

// Second page of every bill PDF: the memo's printed back (offers, in Gujarati as printed, and
// the title) with each branch's details where the printed back has the WhatsApp number: name, big phone number and clickable location, call and WhatsApp buttons.
// The PDF is for saving and sending, not for printing. `tel` is the dialling form of `phone`;
// `wa` opens a WhatsApp chat with the branch. *…* marks red bold words.
const BRANCH_PAGE = {
  title: 'મોટા બીલ પર મોટું ડિસ્કાઉન્ટ',
  badge: ':: અમારી સુવિધાઓ ::',
  points: [
    'રૂ. ૩૦૦ કે તેથી વધુ કિંમત પર હોમ ડિલિવરી *ફ્રી*',
    '*ફ્રી* હોમ ડિલિવરીનો સમય સવારે ૯ થી રાત્રે ૧૦ વાગ્યા સુધી.',
    'એલોપેથીક, આર્યુવેદિક દવાઓ તથા સર્જીકલ વસ્તુઓ પર મહતમ ડિસ્કાઉન્ટ.',
    'કેન્સરની દવાઓ પર પણ મહતમ ડિસ્કાઉન્ટ.',
    'જેનેરીક દવાઓ પર પણ મહતમ ડિસ્કાઉન્ટ.',
  ],
  red: '#e2231a',
  branches: [
    {
      name: 'શિવમ મેડીકલ સેન્ટર',
      nameEn: 'Shivam Medical Centre',
      label: 'Indira Branch',
      phone: '72020 00955',
      tel: '+917202000955',
      wa: 'https://wa.me/917202000955',
      mapUrl: 'https://maps.app.goo.gl/8UKdM1XW6igudCYU6',
    },
    {
      name: 'શિવમ્ મેડીકલ સ્ટોર',
      nameEn: 'Shivam Medical Store',
      label: 'Speedwell Branch',
      phone: '90905 25208',
      tel: '+919090525208',
      wa: 'https://wa.me/919090525208',
      mapUrl: 'https://maps.app.goo.gl/dj2gSpU3MZysgVxf7',
    },
  ],
};

const CENTRAL = {
  // Shivam Medical Centre: orange and maroon on cream paper.
  paper: '#fffaf4',
  // Back page in the same orange and maroon: a light orange sheet, cream inside, and the
  // branch boxes in light orange with an orange border.
  backPaper: '#fbe3cc',
  backFill: '#fffaf4',
  backBox: { fill: '#fbe3cc', border: '#ec7a1c' },
  accent: '#ec7a1c',
  dark: '#9a4652',
  bar: '#9a4652',
  rule: '#c79aa0',
  label: '#b0737b',
  cashMemo: true,
  logo: 'central-logo.png',
  deity: 'central-deity.png',
  nameBox: 'શિવમ',
  nameRest: 'મેડીકલ સેન્ટર',
  address: 'પારીતોષ બિલ્ડીંગ, શોપ નં. ૮, ઇન્દીરા સર્કલ, યુનિવર્સીટી રોડ, રાજકોટ.',
  phone: '૭૨૦૨૦ ૦૦૯૫૫',
  legal: [
    'GSTIN : 24ABGFS3038K1Z3   •   FSSAI No.: 20720030000045',
    'D.L. No.: 20 RR 2440 / 20 B RR 2412',
    '              21 RR 2441 / 21 B RR 2334 Dt. 12-10-2006',
    'Subject to Rajkot Jurisdiction Only.   •   E. & O. E.',
  ],
  notes: [
    ['દવા ડોક્ટરને બતાવીને વાપરવી.', 'દવા પરત આપતી વખતે બીલ લાવવું જરૂરી છે.'],
    ['એક મહિનાની અંદર દવા પરત કરવાની રહેશે.', 'કટીંગ કરેલ દવા પરત રાખવામાં આવશે નહીં.'],
  ],
  bullet: '#ec7a1c',
  hours: { box: '#ec7a1c', boxText: '#ffffff', rest: '#9a4652', restBg: null },
  forLine: 'For, SHIVAM MEDICAL CENTRE',
  back: BRANCH_PAGE,
};

const SPEEDWELL = {
  // Shivam Medical Store: pink, purple and black on white paper.
  // Light blue sheet around the memo; the memo itself is white with a pale pink item area,
  // and its back page is pale pink inside the same blue sheet.
  paper: '#d9e8f7',
  inner: '#ffffff',
  backPaper: '#d9e8f7',
  backFill: '#f9e1ec',
  // Each branch's details sit in a light blue box with a 3 px border on the back page.
  backBox: { fill: '#d9e8f7', border: '#6f9fd6' },
  accent: '#e94379',
  dark: '#2b2b2b',
  bar: '#e94379',
  rule: '#3a3a3a',
  label: '#3a3a3a',
  cashMemo: false,
  // The item rows sit on a pale pink tint, as on the printed memo.
  rowsBg: '#f9e1ec',
  logo: 'speedwell-logo.png',
  deity: 'speedwell-deity.png',
  nameBox: 'શિવમ્',
  nameRest: 'મેડીકલ સ્ટોર',
  address: 'ગ્રાઉન્ડ ફ્લોર, સ્વયંમ્ કેર, સ્પીડવેલ હાઇટ્સની સામે, સ્પીડવેલ પાર્ટી પ્લોટ પાસે, અંબિકા ટાઉનશીપ મેઇન રોડ, રાજકોટ.',
  phone: '૯૦૯૦ ૫૨૫૨ ૦૮',
  legal: [
    'GSTIN : 24AEYFS5250G1ZM   •   FSSAI No. 20724030000385',
    'D.L.No. : 20 GJ-RAJ 237158        21 GJ-RAJ-237159',
    '              20B GJ-RAJ-237160      21B GJ-RAJ-237161',
    'Subject to Rajkot Jurisdiction only.   •   E.&O.E.',
  ],
  notes: [
    ['દવા ડોક્ટરને બતાવીને વાપરવી.', 'દવા પરત આપવી વખતે બીલ લાવવું જરૂરી છે.'],
    ['એક મહીનાની અંદર દવા પરત કરવાની રહેશે.', 'કટીંગ કરેલી દવા પરત રાખવામાં આવશે નહી.'],
  ],
  bullet: '#2e9e4f',
  hours: { box: '#7c5cad', boxText: '#ffffff', rest: '#2b2b2b', restBg: '#e4e4e4' },
  forLine: 'For, SHIVAM MEDICAL STORE',
  back: BRANCH_PAGE,
};

const TEMPLATES = { central: CENTRAL, speedwell: SPEEDWELL };

/** The branch's Cash Memo design, or null for a branch without one (a plain bill is used). */
export const billTemplateFor = (branchCode) => TEMPLATES[String(branchCode ?? '').toLowerCase()] ?? null;
