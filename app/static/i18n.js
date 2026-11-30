/**
 * i18n.js - Pure Hindi (Devanagari) <-> English language switcher for Supplier Saarthi.
 * Triggered by the top-right lever toggle (#saarthi-lang-switch) and persisted in localStorage.
 */
(function () {
  const STORAGE_KEY = 'saarthi_ui_lang';

  // Map: normalized source string -> { en: "English", hi: "शुद्ध हिन्दी" }
  const PHRASES = {
    // Header & Nav
    'Bolo, confirm karo, yaad rakho': {
      en: 'Speak, confirm, remember',
      hi: 'बोलें, पुष्टि करें, याद रखें',
    },
    'Dashboard': { en: 'Dashboard', hi: 'डैशबोर्ड' },
    'Delivery Check': { en: 'Delivery Check', hi: 'डिलीवरी जांच' },
    'Promise Note': { en: 'Promise Note', hi: 'वादा नोट' },
    'Pending': { en: 'Pending', hi: 'बकाया' },
    'Suppliers': { en: 'Suppliers', hi: 'व्यापारी' },
    'History': { en: 'History', hi: 'इतिहास' },
    'Home': { en: 'Home', hi: 'होम' },
    'Delivery': { en: 'Delivery', hi: 'डिलीवरी' },
    'Promise': { en: 'Promise', hi: 'वादा' },
    'Online': { en: 'Online', hi: 'ऑनलाइन' },
    'Offline': { en: 'Offline', hi: 'ऑफ़लाइन' },
    'Bahar': { en: 'Logout', hi: 'लॉग आउट' },

    // Home page
    'Open Deliveries': { en: 'Open Deliveries', hi: 'लंबित डिलीवरी' },
    'Active Promises': { en: 'Active Promises', hi: 'सक्रिय वादे' },
    'Vyapari Network': { en: 'Supplier Network', hi: 'व्यापारी नेटवर्क' },
    'Instant Voice Capture (Bolo aur Record Karo)': {
      en: 'Instant Voice Capture',
      hi: 'तुरंत आवाज़ रिकॉर्ड करें',
    },
    'Fast 3-Tap Flow': { en: 'Fast 3-Tap Flow', hi: 'तेज़ 3-टैप प्रक्रिया' },
    'Maal Aamad Check': { en: 'Stock Arrival Check', hi: 'माल आवक जांच' },
    'Maal aane par kami, toota-phuta ya galat saaman turant bolkar note karein.': {
      en: 'Report missing, damaged, or wrong items instantly by voice.',
      hi: 'माल आने पर कमी, टूटा-फूटा या गलत सामान तुरंत बोलकर दर्ज करें।',
    },
    'Aamad Check Shuru Karein': {
      en: 'Start Delivery Check',
      hi: 'डिलीवरी जांच शुरू करें',
    },
    'Vyapari Wada': { en: 'Supplier Promise', hi: 'व्यापारी वादा' },
    'Vyapari ka discount, agla maal badlaav ya udhaar wada hamesha yaad rakhein.': {
      en: 'Always remember supplier discounts, replacements, or credit promises.',
      hi: 'व्यापारी की छूट, सामान बदलाव या उधार का वादा हमेशा याद रखें।',
    },
    'Wada Note Banayein': { en: 'Create Promise Note', hi: 'वादा नोट बनाएं' },
    'Hisaab aur Records': { en: 'Ledger & Records', hi: 'हिसाब और रिकॉर्ड' },
    'Sabhi Vyapari Dekhein ➔': { en: 'View All Suppliers ➔', hi: 'सभी व्यापारी देखें ➔' },
    'Pending Actions': { en: 'Pending Actions', hi: 'बकाया कार्य' },
    'records pending': { en: 'records pending', hi: 'रिकॉर्ड बकाया' },
    'Vyapari Directory': { en: 'Supplier Directory', hi: 'व्यापारी सूची' },
    'registered distributors': { en: 'registered distributors', hi: 'पंजीकृत वितरक' },
    '"Yeh ek record hai, kanooni saboot nahi."': {
      en: '"This is a record, not legal proof."',
      hi: '"यह एक रिकॉर्ड है, कानूनी सबूत नहीं।"',
    },
    'Bolo, confirm karo, aur vyapari ke hisaab ka record rakho.': {
      en: 'Speak, confirm, and keep a record of your supplier ledger.',
      hi: 'बोलें, पुष्टि करें और व्यापारी के हिसाब का रिकॉर्ड रखें।',
    },

    // Delivery & Promise pages
    '🚚 Step 1: Delivery Discrepancy Capture': {
      en: '🚚 Step 1: Delivery Discrepancy Capture',
      hi: '🚚 चरण 1: डिलीवरी त्रुटि दर्ज करें',
    },
    '🤝 Step 1: Supplier Promise Note': {
      en: '🤝 Step 1: Supplier Promise Note',
      hi: '🤝 चरण 1: व्यापारी वादा नोट',
    },
    '✅ Step 2: Review & Confirm Record': {
      en: '✅ Step 2: Review & Confirm Record',
      hi: '✅ चरण 2: रिकॉर्ड जांचें और पुष्टि करें',
    },
    'Naya Record': { en: 'New Record', hi: 'नया रिकॉर्ड' },
    'Cancel': { en: 'Cancel', hi: 'रद्द करें' },
    'Vyapari Chunein (Supplier):': { en: 'Select Supplier:', hi: 'व्यापारी चुनें:' },
    'Vyapari (Supplier):': { en: 'Supplier:', hi: 'व्यापारी:' },
    'Auto-matched from speech': {
      en: 'Auto-matched from speech',
      hi: 'आवाज़ से स्वतः मिलान',
    },
    '-- Vyapari Chunein (Optional, AI pehchan leta hai) --': {
      en: '-- Select Supplier (Optional, AI auto-detects) --',
      hi: '-- व्यापारी चुनें (वैकल्पिक, एआई स्वतः पहचान लेगा) --',
    },
    '-- Vyapari Chunein --': { en: '-- Select Supplier --', hi: '-- व्यापारी चुनें --' },
    'Tap Karein aur Bolna Shuru Karein': {
      en: 'Tap and Start Speaking',
      hi: 'टैप करें और बोलना शुरू करें',
    },
    'Wada Bolkar Record Karein': {
      en: 'Speak to Record Promise',
      hi: 'बोलकर वादा रिकॉर्ड करें',
    },
    'Microphone tap karein ➔ Boliye ➔ Dubara tap karein stop karne ke liye': {
      en: 'Tap mic ➔ Speak ➔ Tap again to stop',
      hi: 'माइक दबाएं ➔ बोलें ➔ रोकने के लिए दोबारा दबाएं',
    },
    'Microphone tap karein ➔ Wada boliye ➔ Confirm karein': {
      en: 'Tap mic ➔ Speak promise ➔ Confirm',
      hi: 'माइक दबाएं ➔ वादा बोलें ➔ पुष्टि करें',
    },
    '🔊 Suna Hua (Live Transcript):': {
      en: '🔊 Live Transcript:',
      hi: '🔊 सुना हुआ (लाइव ट्रांसक्रिप्ट):',
    },
    '📸 Bill ya Maal ki Photo (Evidence):': {
      en: '📸 Bill or Goods Photo (Evidence):',
      hi: '📸 बिल या माल की फोटो (प्रमाण):',
    },
    'Camera / Gallery': { en: 'Camera / Gallery', hi: 'कैमरा / गैलरी' },
    'Bill / Maal ki Photo Jodein': {
      en: 'Attach Bill / Goods Photo',
      hi: 'बिल / माल की फोटो जोड़ें',
    },
    'Keyboard Fallback (Agar awaaz kaam na kare):': {
      en: 'Keyboard Fallback (If voice does not work):',
      hi: 'कीबोर्ड विकल्प (यदि आवाज़ काम न करे):',
    },
    'Keyboard Fallback:': { en: 'Keyboard Fallback:', hi: 'कीबोर्ड विकल्प:' },
    'Extract Karein ➔': { en: 'Extract ➔', hi: 'विवरण निकालें ➔' },
    'Follow-up Date:': { en: 'Follow-up Date:', hi: 'फॉलो-अप तिथि:' },
    'Record Loading...': { en: 'Loading Record...', hi: 'रिकॉर्ड लोड हो रहा है...' },
    'Pichle step se extracted record data prapt kiya ja raha hai.': {
      en: 'Fetching extracted record data from the previous step.',
      hi: 'पिछले चरण से निकाला गया रिकॉर्ड डेटा प्राप्त किया जा रहा है।',
    },

    // Pending page
    '⏳ Baqaya Records': { en: '⏳ Pending Records', hi: '⏳ बकाया रिकॉर्ड' },
    'Sabhi unresolved deliveries aur supplier ke pending vaade': {
      en: 'All unresolved deliveries and pending supplier promises',
      hi: 'सभी अनसुलझी डिलीवरी और व्यापारी के बकाया वादे',
    },
    'Bol Kar Sawal Poochhein': { en: 'Ask by Voice', hi: 'बोलकर सवाल पूछें' },
    'AI Voice Query': { en: 'AI Voice Query', hi: 'एआई आवाज़ प्रश्न' },
    'Poochhein': { en: 'Ask', hi: 'पूछें' },
    'Jaise: Sharma ka kya pending hai?': {
      en: 'e.g., What is pending with Sharma?',
      hi: 'जैसे: शर्मा का क्या बकाया है?',
    },

    // Suppliers page
    '🏪 Dukaan ke Vyapari': { en: '🏪 Shop Suppliers', hi: '🏪 दुकान के व्यापारी' },
    'Apne sabhi registered distributors aur unka hisaab dekhein': {
      en: 'View all your registered distributors and their ledger',
      hi: 'अपने सभी पंजीकृत वितरकों और उनका हिसाब देखें',
    },
    'Naya Supplier Jodein': { en: 'Add New Supplier', hi: 'नया व्यापारी जोड़ें' },
    '➕ Naya Vyapari Jodein': { en: '➕ Add New Supplier', hi: '➕ नया व्यापारी जोड़ें' },
    'Vyapari ka Naam *': { en: 'Supplier Name *', hi: 'व्यापारी का नाम *' },
    'Dukaan Par Jodein': { en: 'Add to Shop', hi: 'दुकान में जोड़ें' },
    'Radd Karein': { en: 'Cancel', hi: 'रद्द करें' },
    'Timeline': { en: 'Timeline', hi: 'समयरेखा' },

    // History page
    'Is Mahine Ki Kharidari': {
      en: "This Month's Purchases",
      hi: 'इस महीने की खरीदारी',
    },
    'Baaki (Unpaid) Rashi': { en: 'Unpaid Balance', hi: 'बकाया (अवैतनिक) राशि' },
    '🛒 Kharidari (Purchases)': { en: '🛒 Purchases', hi: '🛒 खरीदारी' },
    '📋 Gatividhi (Activity)': { en: '📋 Activity', hi: '📋 गतिविधि' },
    '➕ Nayi Kharidari Jodein': { en: '➕ Add New Purchase', hi: '➕ नई खरीदारी जोड़ें' },
    'Vyapari (Supplier) *': { en: 'Supplier *', hi: 'व्यापारी *' },
    'Kharidari Tareekh': { en: 'Purchase Date', hi: 'खरीदारी की तिथि' },
    'Bill / Invoice No.': { en: 'Bill / Invoice No.', hi: 'बिल / चालान संख्या' },
    'Kul Rashi (Total Rs) *': { en: 'Total Amount (Rs) *', hi: 'कुल राशि (रुपये) *' },
    'Diya Gaya (Paid Rs)': { en: 'Paid Amount (Rs)', hi: 'भुगतान राशि (रुपये)' },
    'Khas Baat / Note (optional)': { en: 'Notes (optional)', hi: 'विशेष टिप्पणी (वैकल्पिक)' },
    '+ Kharidari Jodein': { en: '+ Add Purchase', hi: '+ खरीदारी जोड़ें' },
    'Haal Hi Ki Kharidari (Latest Purchases)': {
      en: 'Latest Purchases',
      hi: 'हाल की खरीदारी',
    },
    'Dukaan Ki Halchal (Activity Trail)': {
      en: 'Shop Activity Trail',
      hi: 'दुकान की गतिविधि विवरण',
    },
    'Aur dikhao': { en: 'Show More', hi: 'और दिखाएं' },
    'Abhi koi kharidari record nahi hai': {
      en: 'No purchase records yet',
      hi: 'अभी कोई खरीदारी रिकॉर्ड नहीं है',
    },
    'Abhi koi gatividhi darj nahi hui': {
      en: 'No activity recorded yet',
      hi: 'अभी कोई गतिविधि दर्ज नहीं हुई है',
    },

    // Timeline page
    'Hisaab Kitab: Deliveries, Discrepancies & Promises': {
      en: 'Ledger: Deliveries, Discrepancies & Promises',
      hi: 'हिसाब-किताब: डिलीवरी, त्रुटियां और वादे',
    },
    'WhatsApp Share': { en: 'WhatsApp Share', hi: 'व्हाट्सएप साझा करें' },
    'Sabhi': { en: 'All', hi: 'सभी' },
    '⏳ Khula (Open)': { en: '⏳ Open', hi: '⏳ खुला (लंबित)' },
    '📦 Deliveries': { en: '📦 Deliveries', hi: '📦 डिलीवरी' },
    '🤝 Promises': { en: '🤝 Promises', hi: '🤝 वादे' },
  };

  // Remember original key per text node / attribute so switching back and forth never loses keys
  const textNodeKeyMap = new WeakMap();
  const attrKeyMap = new WeakMap();

  function lookupTranslation(rawText, lang, rememberedKey) {
    const key = rememberedKey || rawText.trim();
    if (!key) return null;
    const entry = PHRASES[key];
    if (!entry) return null;
    return { key, translated: entry[lang] || entry.en };
  }

  function translateTree(root, lang) {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    let node;
    while ((node = walker.nextNode())) {
      const remembered = textNodeKeyMap.get(node);
      const raw = node.nodeValue || '';
      const res = lookupTranslation(raw, lang, remembered);
      if (res) {
        if (!remembered) textNodeKeyMap.set(node, res.key);
        const leading = raw.match(/^\s*/)[0];
        const trailing = raw.match(/\s*$/)[0];
        const nextVal = leading + res.translated + trailing;
        if (node.nodeValue !== nextVal) {
          node.nodeValue = nextVal;
        }
      }
    }

    // Translate placeholders
    root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((el) => {
      let map = attrKeyMap.get(el);
      if (!map) {
        map = {};
        attrKeyMap.set(el, map);
      }
      const raw = el.getAttribute('placeholder') || '';
      const res = lookupTranslation(raw, lang, map.placeholder);
      if (res) {
        if (!map.placeholder) map.placeholder = res.key;
        el.setAttribute('placeholder', res.translated);
      }
    });
  }

  function updateToggleUI(lang) {
    const input = document.getElementById('saarthi-lang-switch');
    const enLbl = document.getElementById('saarthi-lang-en');
    const hiLbl = document.getElementById('saarthi-lang-hi');
    if (input) input.checked = lang === 'hi';
    if (enLbl) enLbl.classList.toggle('active', lang === 'en');
    if (hiLbl) hiLbl.classList.toggle('active', lang === 'hi');
    document.documentElement.lang = lang === 'hi' ? 'hi' : 'en';
  }

  function applyLanguage(lang) {
    const normalized = lang === 'hi' ? 'hi' : 'en';
    try {
      localStorage.setItem(STORAGE_KEY, normalized);
    } catch (e) {}
    updateToggleUI(normalized);
    translateTree(document.body, normalized);
  }

  window.SaarthiSetLang = applyLanguage;
  window.SaarthiGetLang = function () {
    try {
      return localStorage.getItem(STORAGE_KEY) === 'hi' ? 'hi' : 'en';
    } catch (e) {
      return 'en';
    }
  };

  document.addEventListener('DOMContentLoaded', function () {
    const input = document.getElementById('saarthi-lang-switch');
    const enLbl = document.getElementById('saarthi-lang-en');
    const hiLbl = document.getElementById('saarthi-lang-hi');

    const initialLang = window.SaarthiGetLang();
    applyLanguage(initialLang);

    if (input) {
      input.addEventListener('change', function () {
        applyLanguage(input.checked ? 'hi' : 'en');
      });
    }
    if (enLbl) {
      enLbl.addEventListener('click', function () {
        applyLanguage('en');
      });
    }
    if (hiLbl) {
      hiLbl.addEventListener('click', function () {
        applyLanguage('hi');
      });
    }
  });
})();

