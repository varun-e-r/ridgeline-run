// The menus in Malayalam, Tamil or Hindi. The game's words are written in English; this swaps the
// short ones (headings, buttons, choices) for the chosen language wherever they appear in the menus,
// including words the game changes while it runs. Longer explanations stay in English.
const W = {
  // en: [Malayalam, Tamil, Hindi]
  Car: ['കാർ', 'கார்', 'कार'],
  Event: ['ഇവന്റ്', 'நிகழ்வு', 'इवेंट'],
  Route: ['റൂട്ട്', 'பாதை', 'रूट'],
  'Time and weather': ['സമയവും കാലാവസ്ഥയും', 'நேரமும் வானிலையும்', 'समय और मौसम'],
  Weather: ['കാലാവസ്ഥ', 'வானிலை', 'मौसम'],
  'Time of day': ['സമയം', 'நேரம்', 'समय'],
  Festival: ['ഉത്സവം', 'திருவிழா', 'त्योहार'],
  Help: ['സഹായം', 'உதவி', 'मदद'],
  Settings: ['ക്രമീകരണം', 'அமைப்புகள்', 'सेटिंग'],
  Solo: ['ഒറ്റയ്ക്ക്', 'தனியாக', 'अकेले'],
  Police: ['പോലീസ്', 'போலீஸ்', 'पुलिस'],
  Friends: ['സുഹൃത്തുക്കൾ', 'நண்பர்கள்', 'दोस्त'],
  Choose: ['തിരഞ്ഞെടുക്കൂ', 'தேர்வு', 'चुनें'],
  Colour: ['നിറം', 'நிறம்', 'रंग'],
  Setup: ['സെറ്റപ്പ്', 'அமைப்பு', 'सेटअप'],
  Classic: ['ക്ലാസിക്', 'கிளாசிக்', 'क्लासिक'],
  Kerala: ['കേരളം', 'கேரளா', 'केरल'],
  India: ['ഇന്ത്യ', 'இந்தியா', 'भारत'],
  Game: ['ഗെയിം', 'விளையாட்டு', 'गेम'],
  'Screen and offline play': ['സ്ക്രീനും ഓഫ്‌ലൈൻ കളിയും', 'திரையும் ஆஃப்லைன் ஆட்டமும்', 'स्क्रीन और ऑफ़लाइन खेल'],
  Graphics: ['ഗ്രാഫിക്സ്', 'கிராபிக்ஸ்', 'ग्राफ़िक्स'],
  Language: ['ഭാഷ', 'மொழி', 'भाषा'],
  Rivals: ['എതിരാളികൾ', 'போட்டியாளர்கள்', 'प्रतिद्वंद्वी'],
  Laps: ['ലാപ്പുകൾ', 'சுற்றுகள்', 'लैप'],
  'Online room': ['ഓൺലൈൻ റൂം', 'ஆன்லைன் அறை', 'ऑनलाइन रूम'],
  'Challenge a friend': ['സുഹൃത്തിനെ വെല്ലുവിളിക്കൂ', 'நண்பருக்குச் சவால் விடுங்கள்', 'दोस्त को चुनौती दें'],
  Drive: ['ഓടിക്കൂ', 'ஓட்டு', 'चलाएँ'],
  Resume: ['തുടരുക', 'தொடரவும்', 'जारी रखें'],
  'Start again': ['വീണ്ടും തുടങ്ങുക', 'மீண்டும் தொடங்கு', 'फिर से शुरू करें'],
  'Start race': ['റേസ് തുടങ്ങുക', 'பந்தயத்தைத் தொடங்கு', 'रेस शुरू करें'],
  'Start time trial': ['ടൈം ട്രയൽ തുടങ്ങുക', 'நேர ஓட்டத்தைத் தொடங்கு', 'टाइम ट्रायल शुरू करें'],
  'Start free drive': ['ഫ്രീ ഡ്രൈവ് തുടങ്ങുക', 'சுதந்திர ஓட்டத்தைத் தொடங்கு', 'फ्री ड्राइव शुरू करें'],
  'Start the chase': ['ചേസ് തുടങ്ങുക', 'துரத்தலைத் தொடங்கு', 'पीछा शुरू करें'],
  'Start the battle': ['പോരാട്ടം തുടങ്ങുക', 'போரைத் தொடங்கு', 'मुकाबला शुरू करें'],
  'Start championship': ['ചാമ്പ്യൻഷിപ്പ് തുടങ്ങുക', 'சாம்பியன்ஷிப்பைத் தொடங்கு', 'चैंपियनशिप शुरू करें'],
  'Start the daily challenge': ['ഇന്നത്തെ ചലഞ്ച് തുടങ്ങുക', 'இன்றைய சவாலைத் தொடங்கு', 'आज की चुनौती शुरू करें'],
  'Start the two-player race': ['രണ്ടുപേരുടെ റേസ് തുടങ്ങുക', 'இருவர் பந்தயத்தைத் தொடங்கு', 'दो खिलाड़ियों की रेस शुरू करें'],
  Career: ['കരിയർ', 'கேரியர்', 'करियर'],
  'Daily challenge': ['ദിവസേനയുള്ള ചലഞ്ച്', 'தினசரி சவால்', 'दैनिक चुनौती'],
  Race: ['റേസ്', 'பந்தயம்', 'रेस'],
  'Battle race': ['പോരാട്ട റേസ്', 'போர் பந்தயம்', 'बैटल रेस'],
  Knockout: ['നോക്കൗട്ട്', 'நாக்அவுட்', 'नॉकआउट'],
  'Last car running': ['അവസാനം വരെ ഓടുന്ന കാർ', 'கடைசி வரை ஓடும் கார்', 'आख़िर तक टिकने वाली कार'],
  'Police pursuit': ['പോലീസ് വേട്ട', 'போலீஸ் வேட்டை', 'पुलिस की तलाश'],
  Championship: ['ചാമ്പ്യൻഷിപ്പ്', 'சாம்பியன்ஷிப்', 'चैंपियनशिप'],
  'Time trial': ['ടൈം ട്രയൽ', 'நேர ஓட்டம்', 'टाइम ट्रायल'],
  'Free drive': ['ഫ്രീ ഡ്രൈവ്', 'சுதந்திர ஓட்டம்', 'फ्री ड्राइव'],
  'Police chase': ['പോലീസ് ചേസ്', 'போலீஸ் துரத்தல்', 'पुलिस चेज़'],
  'Two players': ['രണ്ട് കളിക്കാർ', 'இரண்டு வீரர்கள்', 'दो खिलाड़ी'],
  'Race friends online': ['സുഹൃത്തുക്കളുമായി ഓൺലൈൻ റേസ്', 'நண்பர்களுடன் ஆன்லைன் பந்தயம்', 'दोस्तों के साथ ऑनलाइन रेस'],
  'Drive together': ['ഒരുമിച്ച് ഓടിക്കൂ', 'சேர்ந்து ஓட்டுங்கள்', 'साथ में चलाएँ'],
  'Kind of race': ['റേസിന്റെ തരം', 'பந்தய வகை', 'रेस का प्रकार'],
  Day: ['പകൽ', 'பகல்', 'दिन'],
  Evening: ['സന്ധ്യ', 'மாலை', 'शाम'],
  Night: ['രാത്രി', 'இரவு', 'रात'],
  'Dusk falls': ['ഇരുട്ടുന്നു', 'இருட்டுகிறது', 'ढलती शाम'],
  Clear: ['തെളിഞ്ഞ', 'தெளிவு', 'साफ़'],
  Rain: ['മഴ', 'மழை', 'बारिश'],
  Fog: ['മൂടൽമഞ്ഞ്', 'மூடுபனி', 'कोहरा'],
  Changeable: ['മാറിമാറി', 'மாறும்', 'बदलता'],
  Snow: ['മഞ്ഞ്', 'பனி', 'बर्फ़'],
  Monsoon: ['മൺസൂൺ', 'பருவமழை', 'मानसून'],
  Low: ['കുറഞ്ഞ', 'குறைவு', 'कम'],
  Medium: ['ഇടത്തരം', 'நடுத்தரம்', 'मध्यम'],
  High: ['ഉയർന്ന', 'உயர்', 'ऊँचा'],
  Ultra: ['അൾട്രാ', 'அல்ட்ரா', 'अल्ट्रा'],
  Easy: ['എളുപ്പം', 'எளிது', 'आसान'],
  Normal: ['സാധാരണ', 'சாதாரணம்', 'सामान्य'],
  Hard: ['കഠിനം', 'கடினம்', 'कठिन'],
  Looks: ['രൂപം', 'தோற்றம்', 'लुक'],
  Upgrades: ['അപ്ഗ്രേഡുകൾ', 'மேம்பாடுகள்', 'अपग्रेड'],
  Goals: ['ലക്ഷ്യങ്ങൾ', 'இலக்குகள்', 'लक्ष्य'],
  'Car setup': ['കാർ സെറ്റപ്പ്', 'கார் அமைப்பு', 'कार सेटअप'],
  Controls: ['നിയന്ത്രണങ്ങൾ', 'கட்டுப்பாடுகள்', 'कंट्रोल'],
  'Full screen': ['ഫുൾ സ്ക്രീൻ', 'முழுத் திரை', 'फ़ुल स्क्रीन'],
  'Leave full screen': ['ഫുൾ സ്ക്രീൻ വിടുക', 'முழுத் திரையிலிருந்து வெளியேறு', 'फ़ुल स्क्रीन बंद करें'],
  'Install the app': ['ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യുക', 'செயலியை நிறுவு', 'ऐप इंस्टॉल करें'],
  'Save for offline play': [
    'ഇന്റർനെറ്റില്ലാതെ കളിക്കാൻ സേവ് ചെയ്യുക',
    'இணையமின்றி விளையாடச் சேமி',
    'बिना इंटरनेट खेलने के लिए सेव करें',
  ],
  'Saved for offline play': [
    'ഇന്റർനെറ്റില്ലാതെ കളിക്കാൻ സേവ് ചെയ്തു',
    'இணையமின்றி விளையாடச் சேமிக்கப்பட்டது',
    'बिना इंटरनेट खेलने के लिए सेव हो गया',
  ],
  'Send a challenge': ['ചലഞ്ച് അയയ്ക്കുക', 'சவாலை அனுப்பு', 'चुनौती भेजें'],
  'Stop the challenge': ['ചലഞ്ച് നിർത്തുക', 'சவாலை நிறுத்து', 'चुनौती बंद करें'],
  'Copy link': ['ലിങ്ക് പകർത്തുക', 'இணைப்பை நகலெடு', 'लिंक कॉपी करें'],
  'Share…': ['പങ്കിടുക…', 'பகிர்…', 'शेयर करें…'],
  Close: ['അടയ്ക്കുക', 'மூடு', 'बंद करें'],
  'Race again': ['വീണ്ടും റേസ്', 'மீண்டும் பந்தயம்', 'फिर से रेस'],
  Replay: ['റീപ്ലേ', 'மறுபார்வை', 'रीप्ले'],
  Menu: ['മെനു', 'மெனு', 'मेनू'],
  Finished: ['പൂർത്തിയായി', 'முடிந்தது', 'समाप्त'],
  'Paused.': ['നിർത്തിയിരിക്കുന്നു.', 'இடைநிறுத்தப்பட்டது.', 'रुका हुआ है।'],
  Original: ['യഥാർത്ഥം', 'அசல்', 'असली'],
  Automatic: ['ഓട്ടോമാറ്റിക്', 'தானியங்கி', 'ऑटोमैटिक'],
  Manual: ['മാനുവൽ', 'கைமுறை', 'मैनुअल'],
  'Vibration on': ['വൈബ്രേഷൻ ഓൺ', 'அதிர்வு இயக்கு', 'कंपन चालू'],
  'Vibration off': ['വൈബ്രേഷൻ ഓഫ്', 'அதிர்வு நிறுத்து', 'कंपन बंद'],
  'Create a room': ['റൂം ഉണ്ടാക്കുക', 'அறையை உருவாக்கு', 'रूम बनाएँ'],
  Join: ['ചേരുക', 'சேர்', 'जुड़ें'],
  Cancel: ['റദ്ദാക്കുക', 'ரத்து செய்', 'रद्द करें'],
  Stripes: ['വരകൾ', 'கோடுகள்', 'धारियाँ'],
  Wheels: ['ചക്രങ്ങൾ', 'சக்கரங்கள்', 'पहिए'],
  'Nitro flame': ['നൈട്രോ ജ്വാല', 'நைட்ரோ சுடர்', 'नाइट्रो लौ'],
  'Bonnet sticker': ['ബോണറ്റ് സ്റ്റിക്കർ', 'பானட் ஸ்டிக்கர்', 'बोनट स्टिकर'],
  Lap: ['ലാപ്', 'சுற்று', 'लैप'],
  Best: ['മികച്ചത്', 'சிறந்தது', 'सबसे अच्छा'],
};
const COUNT = [
  [/^(\d+) rivals$/, ['$1 എതിരാളികൾ', '$1 போட்டியாளர்கள்', '$1 प्रतिद्वंद्वी']],
  [/^(\d+) laps?$/, ['$1 ലാപ്', '$1 சுற்று', '$1 लैप']],
];
export const LANGS = [
  ['en', 'English'],
  ['ml', 'മലയാളം'],
  ['ta', 'தமிழ்'],
  ['hi', 'हिन्दी'],
];
const KEY = 'ridgeline-run.lang';

export function createLang(roots) {
  const pick = () => {
    const v = localStorage.getItem(KEY);
    return LANGS.some(([c]) => c === v) ? v : 'en';
  };
  let lang = pick();
  const english = new WeakMap(),
    shown = new WeakMap();
  const say = (en) => {
    const k = LANGS.findIndex(([c]) => c === lang) - 1;
    if (k < 0) return en;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(en),
      core = m[2];
    if (W[core]) return m[1] + W[core][k] + m[3];
    for (const [re, out] of COUNT) if (re.test(core)) return m[1] + core.replace(re, out[k]) + m[3];
    return en;
  };
  function node(n) {
    const now = n.data;
    // the game wrote new English into it since we last looked: that is the English now
    if (!english.has(n) || now !== shown.get(n)) english.set(n, now);
    const out = say(english.get(n));
    shown.set(n, out);
    if (out !== now) n.data = out;
  }
  function walk(el) {
    if (el.nodeType === 3) {
      node(el);
      return;
    }
    if (el.nodeType !== 1 || el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'INPUT') return;
    for (const c of el.childNodes) walk(c);
  }
  const all = () => {
    for (const r of roots) if (r) walk(r);
  };
  const watch = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') node(m.target);
      else for (const a of m.addedNodes) walk(a);
    }
  });
  for (const r of roots) if (r) watch.observe(r, { subtree: true, childList: true, characterData: true });
  all();
  document.documentElement.lang = lang;
  return {
    get lang() {
      return lang;
    },
    set(v) {
      if (!LANGS.some(([c]) => c === v)) return;
      lang = v;
      localStorage.setItem(KEY, v);
      document.documentElement.lang = v;
      all();
    },
    say,
  };
}
