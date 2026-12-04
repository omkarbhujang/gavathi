/* ==========================================================================
   Gavathi Shetmal — Shared E-Commerce Store & Security Layer (gs-store.js)
   Works across both index.html (storefront) and admin.html (admin panel)
   using localStorage + BroadcastChannel / storage events.
   ========================================================================== */
(function (global) {
  'use strict';

  var STORE_KEY = 'gs_ecommerce_store_v2';
  var AUTH_KEY = 'gs_admin_auth_v2';
  var SESSION_KEY = 'gs_admin_session_v2';
  var LEGACY_PRODUCTS_KEY = 'gs_admin_products_v1';
  var LEGACY_PIN_KEY = 'gs_admin_pin_v1';
  var CHANNEL_NAME = 'gs_store_sync_v2';

  var ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
  var PAYMENT_STATUSES = ['Pending', 'Verification Pending', 'Paid', 'Failed', 'Refunded'];

  /* Precomputed salted SHA-256 hash for initial demo credentials; plain-text password is never stored. */
  var DEFAULT_AUTH = {
    username: 'admin',
    salt: 'gs_9f4a2c8e1b7d3a50',
    passwordHash: '540fbb1498f03be8339d1b66a9ca185284d989f58d6ec255a82973db81d78eab',
    updatedAt: '2026-12-01T00:00:00.000Z'
  };

  /* Pure-JS SHA-256 (RFC 6234) so salted hashing works synchronously in both file:// and https:// contexts */
  function sha256Hex(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    var bytes = unescape(encodeURIComponent(ascii));
    var mathPow = Math.pow;
    var maxWord = mathPow(2, 32);
    var i, j;
    var result = '';
    var words = [];
    var asciiBitLength = bytes.length * 8;
    var hash = sha256Hex.h = sha256Hex.h || [];
    var k = sha256Hex.k = sha256Hex.k || [];
    var primeCounter = k.length;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    bytes += '\x80';
    while (bytes.length % 64 - 56) bytes += '\x00';
    for (i = 0; i < bytes.length; i++) {
      j = bytes.charCodeAt(i);
      if (j >> 8) return '';
      words[i >> 2] |= j << ((3 - i) % 4) * 8;
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    var h = hash.slice(0, 8);
    for (j = 0; j < words.length;) {
      var w = words.slice(j, j += 16);
      var oldHash = h.slice(0);
      for (i = 0; i < 64; i++) {
        var w15 = w[i - 15], w2 = w[i - 2];
        var a = h[0], e = h[4];
        var temp1 = h[7] +
          (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & h[5]) ^ (~e & h[6])) +
          k[i] +
          (w[i] = (i < 16) ? w[i] : (
            w[i - 16] +
            (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
            w[i - 7] +
            (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
          ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
        h = [(temp1 + temp2) | 0].concat(h);
        h[4] = (h[4] + temp1) | 0;
        h.pop();
      }
      for (i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (h[i] >> (j * 8)) & 255;
        result += ((b < 16) ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function randomHex(byteLen) {
    var arr = new Uint8Array(byteLen || 16);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(arr);
    } else {
      for (var i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.prototype.map.call(arr, function (b) {
      return (b < 16 ? '0' : '') + b.toString(16);
    }).join('');
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function formatDateYmd(d) {
    var dt = d ? new Date(d) : new Date();
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var day = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var SEED_CATEGORIES = [
    { id: 'cat_ranbhajya', nameMr: 'रानभाज्या', nameEn: 'Wild Vegetables', description: 'पावसाळी आणि नैसर्गिक औषधी रानभाज्या', image: 'https://gavathishetmal.com/assets/img_461594.webp', status: 'Active', showOnHome: true, sortOrder: 1, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_fruits', nameMr: 'फळे', nameEn: 'Fresh Fruits', description: 'रत्नागिरी व कोकण-कोल्हापूरची ताजी नैसर्गिक फळे', image: 'https://gavathishetmal.com/assets/img_114202.webp', status: 'Active', showOnHome: true, sortOrder: 2, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_rice_ajara', nameMr: 'तांदूळ (आजरा)', nameEn: 'Ajara Rice', description: 'आजरा परिसरातील सुगंधी घनसाळ, आंबे मोहर आणि पारंपरिक तांदूळ', image: 'https://gavathishetmal.com/assets/img_715259.webp', status: 'Active', showOnHome: true, sortOrder: 3, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_pulses', nameMr: 'कडधान्य', nameEn: 'Pulses & Grains', description: 'शेतकऱ्यांच्या शेतातील शुद्ध कडधान्ये, डाळी आणि धान्य', image: 'https://gavathishetmal.com/assets/img_135091.webp', status: 'Active', showOnHome: true, sortOrder: 4, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_dryfruits', nameMr: 'ड्राय फ्रुटस', nameEn: 'Dry Fruits & Nuts', description: 'निवडक काजू, बदाम, अक्रोड, मनुका आणि शेंगदाणे', image: 'https://gavathishetmal.com/assets/img_345766.webp', status: 'Active', showOnHome: true, sortOrder: 5, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_spices', nameMr: 'मसाले', nameEn: 'Spices', description: 'अस्सल घरगुती आणि शुद्ध मसाले', image: 'https://gavathishetmal.com/assets/img_646424.webp', status: 'Active', showOnHome: true, sortOrder: 6, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_desi_grains', nameMr: 'गावरान धान्य', nameEn: 'Desi Grains', description: 'ज्वारी, बाजरी, खपली गहू, नाचणी यांसारखी पौष्टिक गावरान धान्ये', image: 'https://gavathishetmal.com/assets/img_392938.webp', status: 'Active', showOnHome: true, sortOrder: 7, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_dal_pulses', nameMr: 'डाळी आणि कडधान्ये', nameEn: 'Pulses & Lentils', description: 'तूरडाळ, हरभरा डाळ, मसूर डाळ आणि गावरान कडधान्ये', image: 'https://gavathishetmal.com/assets/img_779383.webp', status: 'Active', showOnHome: true, sortOrder: 8, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_desi_rice', nameMr: 'गावरान तांदूळ', nameEn: 'Desi Rice', description: 'सेंद्रिय व पारंपरिक गावरान तांदळाचे प्रकार', image: 'https://gavathishetmal.com/assets/img_155584.webp', status: 'Active', showOnHome: true, sortOrder: 9, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_desi_flour', nameMr: 'गावरान पीठ', nameEn: 'Desi Flour', description: 'दगडी जात्यावर व गिरणीवर दळलेली ताजी गावरान पिठे', image: '', status: 'Active', showOnHome: true, sortOrder: 10, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_jaggery_honey', nameMr: 'गूळ आणि मध', nameEn: 'Jaggery & Honey', description: 'कोल्हापुरी सेंद्रिय गूळ आणि शुद्ध रानमध', image: '', status: 'Active', showOnHome: true, sortOrder: 11, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_oil_ghee', nameMr: 'तेल आणि तूप', nameEn: 'Oil & Ghee', description: 'लाकडी घाण्याचे शुद्ध तेल आणि देशी गाईचे तूप', image: '', status: 'Active', showOnHome: true, sortOrder: 12, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_organic', nameMr: 'सेंद्रिय उत्पादने', nameEn: 'Organic Products', description: '१००% रसायनमुक्त सेंद्रिय शेती उत्पादने', image: 'https://gavathishetmal.com/assets/img_621445.webp', status: 'Active', showOnHome: true, sortOrder: 13, createdAt: '2026-11-01T09:00:00.000Z' },
    { id: 'cat_other', nameMr: 'इतर उत्पादने', nameEn: 'Other Products', description: 'इतर गावरान आणि शेतीपूरक उत्पादने', image: '', status: 'Active', showOnHome: true, sortOrder: 14, createdAt: '2026-11-01T09:00:00.000Z' }
  ];

  var SEED_PRODUCTS = [
  {
    "id": "prod_1001",
    "sku": "GS-1001",
    "nameMr": "फांद/फांग भाजी",
    "nameEn": "Phand / Phang Bhaji",
    "categoryId": "cat_ranbhajya",
    "description": "बांध, माळावर सपाट किंवा झुडपांवर वाढतात जुलै, ऑगस्ट दरम्यान चवदार लागतात. यात खनिजे, फॉस्फरस, तंतुमय घटक मोठ्या प्रमाणात असल्याने, भूक लागते, पोट साफ पित्तशामक असतात",
    "regularPrice": 50,
    "salePrice": 50,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "50 रुपये",
    "stock": 19,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_461594.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-02T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1002",
    "sku": "GS-1002",
    "nameMr": "कर्टुले",
    "nameEn": "Kartule (Spiny Gourd)",
    "categoryId": "cat_ranbhajya",
    "description": "चवीला उत्कृष्ट आणि औषधी गुणांचा खजिना असलेली ही दुर्मिळ रानभाजी शरीराची प्रतिकारशक्ती वाढवण्यासाठी सर्वोत्तम आहे!",
    "regularPrice": 20,
    "salePrice": 20,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "20 रुपये",
    "stock": 4,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_209643.webp"
    ],
    "status": "Active",
    "featured": true,
    "salesCount": 2,
    "createdAt": "2026-11-03T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1003",
    "sku": "GS-1003",
    "nameMr": "तांदुळजा",
    "nameEn": "Tandulja Bhaji",
    "categoryId": "cat_ranbhajya",
    "description": "भाजी क जीवनसत्वाचा मोठा खजिना आहे. त्वचा उजळते, तापात उपयुक्त, विष नाशक, मुळव्याधावर गुणकारी, यकृत मजबूत करते. दारूच्या व्यसनी लोकांना महत्त्वाचे औषध आहे.",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 21,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_483588.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 11,
    "createdAt": "2026-11-04T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1004",
    "sku": "GS-1004",
    "nameMr": "पाथरी",
    "nameEn": "Pathari Bhaji",
    "categoryId": "cat_ranbhajya",
    "description": "कमी पर्जन्यमान असलेल्या पठारावर, माळरानावर सर्वत्र उपलब्ध, करडईच्या पानासारखी दिसते. कफनाशक, स्तनदा मातांना, अशक्त व्यक्तींना उपयोग",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 22,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_699763.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-05T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1005",
    "sku": "GS-1005",
    "nameMr": "कुरडू",
    "nameEn": "Kurdu Bhaji",
    "categoryId": "cat_ranbhajya",
    "description": "पित्तशामक, पाचक, त्वचा विकार, चरबी कमी करण्यासाठी, मधुमेह नियंत्रणात आणण्यासाठी उपयोग. मुतखडा या आजारावर गुणकारी. सलग आठ दहा दिवस जेवणात वाटीभर असल्यास मुतखडा विरघळवते. खाल्ल्याने लघवी जास्त प्रमाणात होते. किडनी साफ करते.",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 23,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_648427.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-06T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1006",
    "sku": "GS-1006",
    "nameMr": "काटेरी/रान भेंडी",
    "nameEn": "Wild Spiny Bhindi",
    "categoryId": "cat_ranbhajya",
    "description": "\"हाडांच्या आरोग्यासाठी आणि सांधेदुखीवर अत्यंत गुणकारी असणारी पावसाळ्यातील दुर्मिळ व पौष्टिक औषधी रानभाजी!\"",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 24,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_208428.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 8,
    "createdAt": "2026-11-07T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1007",
    "sku": "GS-1007",
    "nameMr": "चाई/जाईचा मोहर",
    "nameEn": "Chai / Jai Blossom",
    "categoryId": "cat_ranbhajya",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 25,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_313087.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-08T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1008",
    "sku": "GS-1008",
    "nameMr": "हापूस आंबा",
    "nameEn": "Alphonso Mango (Hapus)",
    "categoryId": "cat_fruits",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 0,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_114202.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-09T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1009",
    "sku": "GS-1009",
    "nameMr": "काजूगर",
    "nameEn": "Cashew Kernel (Kajugar)",
    "categoryId": "cat_fruits",
    "description": "उत्तम प्रतीचे काजूगर",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 27,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_458979.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 5,
    "createdAt": "2026-11-10T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1010",
    "sku": "GS-1010",
    "nameMr": "फणस",
    "nameEn": "Jackfruit (Phanas)",
    "categoryId": "cat_fruits",
    "description": "",
    "regularPrice": 300,
    "salePrice": 300,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "300 रूपये",
    "stock": 28,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_939729.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-11T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1011",
    "sku": "GS-1011",
    "nameMr": "आजरा घनसाळ",
    "nameEn": "Ajara Ghansal Rice",
    "categoryId": "cat_rice_ajara",
    "description": "आजरा घनसाळ हा कोल्हापूर परिसरातील प्रसिद्ध सुगंधी तांदूळ असून त्याची चव, सुगंध आणि मऊपणा यामुळे प्रत्येक जेवण खास बनते.",
    "regularPrice": 200,
    "salePrice": 180,
    "discountPercent": 10,
    "priceUnit": "किलो",
    "rawPriceLabel": "180 रुपये (किलो)",
    "stock": 29,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_715259.webp"
    ],
    "status": "Active",
    "featured": true,
    "salesCount": 1,
    "createdAt": "2026-11-12T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1012",
    "sku": "GS-1012",
    "nameMr": "काळ जिरगा",
    "nameEn": "Kala Jirga Rice",
    "categoryId": "cat_rice_ajara",
    "description": "काळा जिरगा तांदूळ हा पारंपरिक सुगंधी आणि बारीक दाण्याचा प्रीमियम तांदूळ आहे. उत्कृष्ट चव, नैसर्गिक सुगंध आणि मऊपणामुळे तो दैनंदिन जेवण तसेच खास पदार्थांसाठी उत्तम पर्याय आहे.",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "180 रुपये (किलो)",
    "stock": 4,
    "lowStockThreshold": 5,
    "images": [],
    "status": "Active",
    "featured": false,
    "salesCount": 12,
    "createdAt": "2026-11-13T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1013",
    "sku": "GS-1013",
    "nameMr": "दफ्तरी",
    "nameEn": "Daftari Rice",
    "categoryId": "cat_rice_ajara",
    "description": "स्वच्छ दाणे, मऊपणा आणि रोजच्या जेवणासाठी उत्तम तांदूळ.",
    "regularPrice": 90,
    "salePrice": 90,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "90 रुपये",
    "stock": 31,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_103615.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-14T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1014",
    "sku": "GS-1014",
    "nameMr": "सारथी",
    "nameEn": "Sarathi Rice",
    "categoryId": "cat_rice_ajara",
    "description": "लांब दाणे, मऊपणा आणि उत्कृष्ट गुणवत्तेमुळे रोजच्या वापरासाठी उत्तम तांदूळ",
    "regularPrice": 90,
    "salePrice": 90,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "90  रुपये",
    "stock": 32,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_853990.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-15T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1015",
    "sku": "GS-1015",
    "nameMr": "आंबे मोहर",
    "nameEn": "Ambemohar Rice",
    "categoryId": "cat_rice_ajara",
    "description": "नैसर्गिक सुगंध, मऊपणा आणि खास चवीसाठी प्रसिद्ध पारंपरिक तांदूळ.",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "180  रुपये",
    "stock": 33,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_155584.webp"
    ],
    "status": "Active",
    "featured": true,
    "salesCount": 9,
    "createdAt": "2026-11-16T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1016",
    "sku": "GS-1016",
    "nameMr": "मूग",
    "nameEn": "Green Moong",
    "categoryId": "cat_pulses",
    "description": "\"आरोग्यासाठी अत्यंत पौष्टिक, चविष्ट आणि रोजच्या आहारात असायलाच हवेत असे अस्सल  मूग!\"",
    "regularPrice": 160,
    "salePrice": 160,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "160 रुपये किलो",
    "stock": 34,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_135091.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-17T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1017",
    "sku": "GS-1017",
    "nameMr": "लाल चवळी",
    "nameEn": "Red Cowpea (Lal Chavali)",
    "categoryId": "cat_pulses",
    "description": "रोजच्या जेवणात आरोग्याची आणि उत्तम चवीची हमी देणारी अस्सल गावरान लाल चवळी!",
    "regularPrice": 160,
    "salePrice": 160,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "160रुपये किलो",
    "stock": 35,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_805124.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-18T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1018",
    "sku": "GS-1018",
    "nameMr": "मसूर डाळ",
    "nameEn": "Masoor Dal",
    "categoryId": "cat_pulses",
    "description": "कमी वेळेत शिजणारी, चविष्ट आणि आरोग्यासाठी अत्यंत हलकी व पौष्टिक प्रीमियम मसूर डाळ!",
    "regularPrice": 140,
    "salePrice": 140,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "140 रुपये किलो",
    "stock": 36,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_733606.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 6,
    "createdAt": "2026-11-19T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1019",
    "sku": "GS-1019",
    "nameMr": "हिरवा वाटाणा",
    "nameEn": "Green Peas (Vatana)",
    "categoryId": "cat_pulses",
    "description": "सकस आरोग्यासाठी आणि प्रत्येक भाजीची चव वाढवण्यासाठी नक्की खरेदी करा अस्सल हिरवा वाटाणा!",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "नग",
    "rawPriceLabel": "180 रुपये",
    "stock": 37,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_167151.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-20T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1020",
    "sku": "GS-1020",
    "nameMr": "पांढरा वाटाणा",
    "nameEn": "White Peas (Vatana)",
    "categoryId": "cat_pulses",
    "description": "अस्सल घरगुती चवीचा रगडा आणि चविष्ट उसळ बनवण्यासाठी आजच खरेदी करा शुद्ध पांढरा वाटाणा!",
    "regularPrice": 120,
    "salePrice": 120,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "120 रुपये किलो",
    "stock": 38,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_798426.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-21T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1021",
    "sku": "GS-1021",
    "nameMr": "छोले",
    "nameEn": "Kabuli Chana (Chole)",
    "categoryId": "cat_pulses",
    "description": "क्वालिटी: निवडक, स्वच्छ आणि मोठ्या टपोरी आकाराचे छोले.\n\nफायदा: १००% केमिकल-मुक्त आणि प्रोटीनने परिपूर्ण.\n\nवापर: छोले भटुरे, चणा मसाला आणि उसळीसाठी एकदम परफेक्ट.",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "180 रुपये (किलो)",
    "stock": 39,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_225338.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 13,
    "createdAt": "2026-11-22T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1022",
    "sku": "GS-1022",
    "nameMr": "मटकी",
    "nameEn": "Moth Beans (Matki)",
    "categoryId": "cat_pulses",
    "description": "क्वालिटी: निवडक, स्वच्छ आणि गावरान दर्जाची मटकी.\n\nफायदा: प्रोटीनने भरपूर आणि मोड (Sprouts) आणण्यासाठी सर्वोत्तम.\n\nवापर: चविष्ट मिसळ, मटकीची उसळ आणि सुकी भाजी बनवण्यासाठी परफेक्ट",
    "regularPrice": 220,
    "salePrice": 200,
    "discountPercent": 9,
    "priceUnit": "किलो",
    "rawPriceLabel": "200 रुपये किलो",
    "stock": 4,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_388112.webp"
    ],
    "status": "Active",
    "featured": true,
    "salesCount": 2,
    "createdAt": "2026-11-23T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1023",
    "sku": "GS-1023",
    "nameMr": "हरभरा डाळ",
    "nameEn": "Chana Dal (Harbhara)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 120,
    "salePrice": 120,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "120 रुपये किलो",
    "stock": 41,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_894126.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-24T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1024",
    "sku": "GS-1024",
    "nameMr": "तूरडाळ",
    "nameEn": "Toor Dal",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 160,
    "salePrice": 160,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "160 रुपये किलो",
    "stock": 42,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_779383.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 10,
    "createdAt": "2026-11-25T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1025",
    "sku": "GS-1025",
    "nameMr": "ज्वारी",
    "nameEn": "Jowar (Sorghum)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 70,
    "salePrice": 70,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "70 रुपये किलो",
    "stock": 18,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_372346.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-26T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1026",
    "sku": "GS-1026",
    "nameMr": "ज्वारी",
    "nameEn": "Jowar (Sorghum)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 80,
    "salePrice": 80,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "80 रुपये किलो",
    "stock": 19,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_686677.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-27T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1027",
    "sku": "GS-1027",
    "nameMr": "गहू",
    "nameEn": "Wheat (Gahu)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 50,
    "salePrice": 50,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "50 रुपये किलो",
    "stock": 20,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_476260.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 7,
    "createdAt": "2026-11-28T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1028",
    "sku": "GS-1028",
    "nameMr": "गहू",
    "nameEn": "Wheat (Gahu)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 40,
    "salePrice": 40,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "40 रुपये किलो",
    "stock": 21,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_643594.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-01T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1029",
    "sku": "GS-1029",
    "nameMr": "खपली गहू",
    "nameEn": "Khapli (Emmer) Wheat",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 120,
    "salePrice": 120,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "120 रुपये किलो",
    "stock": 22,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_392938.webp"
    ],
    "status": "Active",
    "featured": true,
    "salesCount": 4,
    "createdAt": "2026-11-02T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1030",
    "sku": "GS-1030",
    "nameMr": "खपली गहू",
    "nameEn": "Khapli (Emmer) Wheat",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 110,
    "salePrice": 110,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "110 रुपये किलो",
    "stock": 23,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_118084.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 14,
    "createdAt": "2026-11-03T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1031",
    "sku": "GS-1031",
    "nameMr": "नाचणी",
    "nameEn": "Ragi / Finger Millet (Nachni)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 70,
    "salePrice": 70,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "70 रुपये किलो",
    "stock": 24,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_735031.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-04T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1032",
    "sku": "GS-1032",
    "nameMr": "नाचणी",
    "nameEn": "Ragi / Finger Millet (Nachni)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 80,
    "salePrice": 80,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "80 रुपये किलो",
    "stock": 25,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_894469.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-05T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1033",
    "sku": "GS-1033",
    "nameMr": "बाजरी",
    "nameEn": "Bajra (Pearl Millet)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 60,
    "salePrice": 60,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "60 रुपये किलो",
    "stock": 26,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_688560.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 11,
    "createdAt": "2026-11-06T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1034",
    "sku": "GS-1034",
    "nameMr": "बाजरी",
    "nameEn": "Bajra (Pearl Millet)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 50,
    "salePrice": 50,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "50 रुपये किलो",
    "stock": 27,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_617568.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-07T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1035",
    "sku": "GS-1035",
    "nameMr": "कडवे वाल",
    "nameEn": "Kadve Val (Field Beans)",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 28,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_578236.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-08T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1036",
    "sku": "GS-1036",
    "nameMr": "भरडे  मूग",
    "nameEn": "Split Green Moong",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 29,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_324249.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 8,
    "createdAt": "2026-11-09T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1037",
    "sku": "GS-1037",
    "nameMr": "हिरवा चना",
    "nameEn": "Green Chickpeas",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 30,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_120898.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-10T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1038",
    "sku": "GS-1038",
    "nameMr": "पापडी वाल",
    "nameEn": "Papdi Val",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 31,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_990408.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-11T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1039",
    "sku": "GS-1039",
    "nameMr": "उडीद डाळ",
    "nameEn": "Urad Dal",
    "categoryId": "cat_pulses",
    "description": "",
    "regularPrice": 0,
    "salePrice": 0,
    "discountPercent": 0,
    "priceUnit": "",
    "rawPriceLabel": "",
    "stock": 32,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_964535.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 5,
    "createdAt": "2026-11-12T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1040",
    "sku": "GS-1040",
    "nameMr": "जर्दाळू",
    "nameEn": "Dried Apricots (Jardalu)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 600,
    "salePrice": 600,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "600 रुपये किलो",
    "stock": 33,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_501849.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-13T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1041",
    "sku": "GS-1041",
    "nameMr": "जर्दाळू",
    "nameEn": "Dried Apricots (Jardalu)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 700,
    "salePrice": 700,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "700 रुपये किलो",
    "stock": 34,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_334144.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-14T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1042",
    "sku": "GS-1042",
    "nameMr": "काजू",
    "nameEn": "Whole Cashews (Kaju)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 920,
    "salePrice": 920,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "920 रुपये किलो",
    "stock": 4,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_345766.webp"
    ],
    "status": "Active",
    "featured": true,
    "salesCount": 12,
    "createdAt": "2026-11-15T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1043",
    "sku": "GS-1043",
    "nameMr": "काजू",
    "nameEn": "Whole Cashews (Kaju)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 880,
    "salePrice": 880,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "880 रुपये किलो",
    "stock": 36,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_330367.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-16T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1044",
    "sku": "GS-1044",
    "nameMr": "बदाम",
    "nameEn": "Almonds (Badam)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 900,
    "salePrice": 900,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "900 रुपये  किलो",
    "stock": 37,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_748785.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-17T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1045",
    "sku": "GS-1045",
    "nameMr": "भाजके बदाम",
    "nameEn": "Roasted Almonds",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 1100,
    "salePrice": 1100,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "1100 रुपये किलो",
    "stock": 38,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_146585.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 9,
    "createdAt": "2026-11-18T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1046",
    "sku": "GS-1046",
    "nameMr": "भाजके बदाम",
    "nameEn": "Roasted Almonds",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 1000,
    "salePrice": 1000,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "1000 रुपये किलो",
    "stock": 39,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_615798.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-19T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1047",
    "sku": "GS-1047",
    "nameMr": "अक्रोड",
    "nameEn": "Walnuts (Akrod)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 1800,
    "salePrice": 1800,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "1800 रुपये किलो",
    "stock": 40,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_141414.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-20T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1048",
    "sku": "GS-1048",
    "nameMr": "अक्रोड",
    "nameEn": "Walnuts (Akrod)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 1700,
    "salePrice": 1700,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "1700 रुपये किलो",
    "stock": 41,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_161822.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 6,
    "createdAt": "2026-11-21T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1049",
    "sku": "GS-1049",
    "nameMr": "मनुका",
    "nameEn": "Golden Raisins (Manuka)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 600,
    "salePrice": 600,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "600 रुपये किलो",
    "stock": 42,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_871502.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-22T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1050",
    "sku": "GS-1050",
    "nameMr": "काळा मनुका",
    "nameEn": "Black Raisins",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 600,
    "salePrice": 600,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "600 रुपये किलो",
    "stock": 18,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_557957.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-23T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1051",
    "sku": "GS-1051",
    "nameMr": "काजू कनी",
    "nameEn": "Cashew Granules (Kaju Kani)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 600,
    "salePrice": 600,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "600 रुपये किलो",
    "stock": 19,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_291361.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 13,
    "createdAt": "2026-11-24T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1052",
    "sku": "GS-1052",
    "nameMr": "काजू तुकडा",
    "nameEn": "Broken Cashews (Tukda)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 800,
    "salePrice": 800,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "800 रुपये किलो",
    "stock": 20,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_374101.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-25T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1053",
    "sku": "GS-1053",
    "nameMr": "काजू कनी",
    "nameEn": "Cashew Granules (Kaju Kani)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 580,
    "salePrice": 580,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "580 रुपये किलो",
    "stock": 21,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_827545.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-26T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1054",
    "sku": "GS-1054",
    "nameMr": "काजू तुकडा",
    "nameEn": "Broken Cashews (Tukda)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 840,
    "salePrice": 840,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "840 रुपये किलो",
    "stock": 22,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_894074.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 10,
    "createdAt": "2026-11-27T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1055",
    "sku": "GS-1055",
    "nameMr": "काजू पाकळी",
    "nameEn": "Split Cashews (Pakali)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 900,
    "salePrice": 900,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "900 रुपये किलो",
    "stock": 23,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_405828.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 0,
    "createdAt": "2026-11-28T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1056",
    "sku": "GS-1056",
    "nameMr": "काजू पाकळी",
    "nameEn": "Split Cashews (Pakali)",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 850,
    "salePrice": 850,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "850 रुपये किलो",
    "stock": 24,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_899971.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-01T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1057",
    "sku": "GS-1057",
    "nameMr": "खारे काजू",
    "nameEn": "Salted Cashews",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 950,
    "salePrice": 950,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "950 रूपये किलो",
    "stock": 25,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_468192.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 7,
    "createdAt": "2026-11-02T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1058",
    "sku": "GS-1058",
    "nameMr": "खारे काजू",
    "nameEn": "Salted Cashews",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 900,
    "salePrice": 900,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "900 रुपये किलो",
    "stock": 26,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_175943.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 3,
    "createdAt": "2026-11-03T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1059",
    "sku": "GS-1059",
    "nameMr": "लहान शेंगदाणे",
    "nameEn": "Small Peanuts",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "180 रुपये किलो",
    "stock": 27,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_489912.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-04T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1060",
    "sku": "GS-1060",
    "nameMr": "मोठे शेंगदाणे",
    "nameEn": "Large Peanuts",
    "categoryId": "cat_dryfruits",
    "description": "",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "180 रुपये किलो",
    "stock": 28,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_429046.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 14,
    "createdAt": "2026-11-05T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1061",
    "sku": "GS-1061",
    "nameMr": "पांढरे तीळ",
    "nameEn": "White Sesame Seeds (Til)",
    "categoryId": "cat_spices",
    "description": "",
    "regularPrice": 240,
    "salePrice": 240,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "240 रूपये किलो",
    "stock": 29,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_139968.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 1,
    "createdAt": "2026-11-06T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1062",
    "sku": "GS-1062",
    "nameMr": "जिरे",
    "nameEn": "Cumin Seeds (Jire)",
    "categoryId": "cat_spices",
    "description": "",
    "regularPrice": 450,
    "salePrice": 450,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "450 रुपये किलो",
    "stock": 30,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_646424.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 2,
    "createdAt": "2026-11-07T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1063",
    "sku": "GS-1063",
    "nameMr": "मोहरी",
    "nameEn": "Mustard Seeds (Mohari)",
    "categoryId": "cat_spices",
    "description": "",
    "regularPrice": 180,
    "salePrice": 180,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "180 रुपये किलो",
    "stock": 31,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_388038.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 11,
    "createdAt": "2026-11-08T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  },
  {
    "id": "prod_1064",
    "sku": "GS-1064",
    "nameMr": "मोहरी",
    "nameEn": "Mustard Seeds (Mohari)",
    "categoryId": "cat_spices",
    "description": "",
    "regularPrice": 200,
    "salePrice": 200,
    "discountPercent": 0,
    "priceUnit": "किलो",
    "rawPriceLabel": "200 रुपये किलो",
    "stock": 32,
    "lowStockThreshold": 5,
    "images": [
      "https://gavathishetmal.com/assets/img_584990.webp"
    ],
    "status": "Active",
    "featured": false,
    "salesCount": 4,
    "createdAt": "2026-11-09T09:00:00.000Z",
    "updatedAt": "2026-12-01T10:00:00.000Z"
  }
];

  var SEED_CUSTOMERS = [
    {
      id: 'cust_9820112233',
      name: 'राजेश पांडुरंग कुलकर्णी',
      phone: '9820112233',
      email: 'rajesh.kulkarni@example.com',
      address: 'B-204, सह्याद्री अपार्टमेंट, दादर पश्चिम, मुंबई - 400028',
      createdAt: '2026-11-18T11:20:00.000Z'
    },
    {
      id: 'cust_9765443321',
      name: 'सविता विनायक देसाई',
      phone: '9765443321',
      email: 'savita.desai@example.com',
      address: '14, गोकुळधाम सोसायटी, गोरेगाव पूर्व, मुंबई - 400063',
      createdAt: '2026-11-24T15:40:00.000Z'
    },
    {
      id: 'cust_9890556677',
      name: 'अमित संजय पाटील',
      phone: '9890556677',
      email: 'amit.patil@example.com',
      address: 'फ्लॅट 302, हिरकणी रेसिडेन्सी, कोथरूड, पुणे - 411038',
      createdAt: '2026-12-01T09:15:00.000Z'
    }
  ];

  var SEED_ORDERS = [
    {
      id: 'ORD-2026-1001',
      customerId: 'cust_9820112233',
      customerName: 'राजेश पांडुरंग कुलकर्णी',
      customerPhone: '9820112233',
      customerEmail: 'rajesh.kulkarni@example.com',
      customerAddress: 'B-204, सह्याद्री अपार्टमेंट, दादर पश्चिम, मुंबई - 400028',
      items: [
        { productId: 'prod_1011', sku: 'GS-1011', name: 'आजरा घनसाळ', qty: 3, unitPrice: 180, lineTotal: 540 },
        { productId: 'prod_1022', sku: 'GS-1022', name: 'मटकी', qty: 2, unitPrice: 200, lineTotal: 400 }
      ],
      subtotal: 940,
      couponCode: 'GAON10',
      discountAmount: 94,
      totalAmount: 846,
      paymentMethod: 'Online',
      paymentStatus: 'Paid',
      paymentId: 'pay_GS26DEMO01',
      orderStatus: 'Delivered',
      notes: 'सकाळी ११ वाजेपर्यंत डिलिव्हरी हवी आहे.',
      createdAt: '2026-11-20T10:30:00.000Z',
      updatedAt: '2026-11-22T16:10:00.000Z'
    },
    {
      id: 'ORD-2026-1002',
      customerId: 'cust_9765443321',
      customerName: 'सविता विनायक देसाई',
      customerPhone: '9765443321',
      customerEmail: 'savita.desai@example.com',
      customerAddress: '14, गोकुळधाम सोसायटी, गोरेगाव पूर्व, मुंबई - 400063',
      items: [
        { productId: 'prod_1042', sku: 'GS-1042', name: 'काजू', qty: 1, unitPrice: 920, lineTotal: 920 },
        { productId: 'prod_1015', sku: 'GS-1015', name: 'आंबे मोहर', qty: 2, unitPrice: 180, lineTotal: 360 }
      ],
      subtotal: 1280,
      couponCode: '',
      discountAmount: 0,
      totalAmount: 1280,
      paymentMethod: 'COD',
      paymentStatus: 'Pending',
      paymentId: '-',
      orderStatus: 'Shipped',
      notes: '',
      createdAt: '2026-11-29T14:15:00.000Z',
      updatedAt: '2026-12-01T11:00:00.000Z'
    },
    {
      id: 'ORD-2026-1003',
      customerId: 'cust_9890556677',
      customerName: 'अमित संजय पाटील',
      customerPhone: '9890556677',
      customerEmail: 'amit.patil@example.com',
      customerAddress: 'फ्लॅट 302, हिरकणी रेसिडेन्सी, कोथरूड, पुणे - 411038',
      items: [
        { productId: 'prod_1016', sku: 'GS-1016', name: 'मूग', qty: 2, unitPrice: 160, lineTotal: 320 },
        { productId: 'prod_1062', sku: 'GS-1062', name: 'जिरे', qty: 1, unitPrice: 450, lineTotal: 450 }
      ],
      subtotal: 770,
      couponCode: '',
      discountAmount: 0,
      totalAmount: 770,
      paymentMethod: 'COD',
      paymentStatus: 'Pending',
      paymentId: '-',
      orderStatus: 'Pending',
      notes: 'ताजे पॅकिंग पाठवा.',
      createdAt: '2026-12-03T18:45:00.000Z',
      updatedAt: '2026-12-03T18:45:00.000Z'
    }
  ];

  var SEED_COUPONS = [
    {
      id: 'cpn_gaon10',
      code: 'GAON10',
      titleMr: 'गावठी स्वागत सवलत 10%',
      titleEn: 'Welcome 10% Discount',
      discountType: 'percent',
      value: 10,
      minOrder: 200,
      maxDiscount: 250,
      startDate: '2026-01-01',
      endDate: '2027-12-31',
      active: true,
      usageCount: 1,
      description: '₹200 वरील सर्व ऑर्डर्सवर 10% खास सूट (कमाल ₹250).'
    },
    {
      id: 'cpn_fresh50',
      code: 'FRESH50',
      titleMr: '₹50 फ्लॅट सूट',
      titleEn: 'Flat ₹50 Off',
      discountType: 'flat',
      value: 50,
      minOrder: 500,
      maxDiscount: 50,
      startDate: '2026-11-01',
      endDate: '2027-06-30',
      active: true,
      usageCount: 0,
      description: '₹500 वरील खरेदीवर थेट ₹50 बचत.'
    },
    {
      id: 'cpn_summer25',
      code: 'SUMMER25',
      titleMr: 'उन्हाळी विशेष ऑफर',
      titleEn: 'Summer Special (Expired)',
      discountType: 'percent',
      value: 15,
      minOrder: 300,
      maxDiscount: 150,
      startDate: '2026-03-01',
      endDate: '2026-05-31',
      active: true,
      usageCount: 4,
      description: 'हंगामी उन्हाळी सवलत कूपन.'
    }
  ];

  var SEED_STOCK_HISTORY = [
    { id: 'stk_1', productId: 'prod_1011', productName: 'आजरा घनसाळ', sku: 'GS-1011', delta: -3, oldStock: 32, newStock: 29, reason: 'Order #ORD-2026-1001', actor: 'Customer Checkout', createdAt: '2026-11-20T10:30:00.000Z' },
    { id: 'stk_2', productId: 'prod_1042', productName: 'काजू', sku: 'GS-1042', delta: -1, oldStock: 5, newStock: 4, reason: 'Order #ORD-2026-1002', actor: 'Customer Checkout', createdAt: '2026-11-29T14:15:00.000Z' },
    { id: 'stk_3', productId: 'prod_1016', productName: 'मूग', sku: 'GS-1016', delta: 20, oldStock: 14, newStock: 34, reason: 'Fresh farm harvest restock', actor: 'Admin', createdAt: '2026-12-01T08:00:00.000Z' }
  ];

  var SEED_ACTIVITIES = [
    { id: 'act_1', type: 'order', messageMr: 'नवीन ऑर्डर #ORD-2026-1003 (अमित संजय पाटील - ₹770)', messageEn: 'New order #ORD-2026-1003 placed by अमित संजय पाटील (₹770)', createdAt: '2026-12-03T18:45:00.000Z' },
    { id: 'act_2', type: 'stock', messageMr: 'काजू (GS-1042) स्टॉक कमी झाला आहे (4 शिल्लक)', messageEn: 'Low stock alert for काजू (GS-1042): 4 left', createdAt: '2026-11-29T14:15:00.000Z' },
    { id: 'act_3', type: 'order', messageMr: 'ऑर्डर #ORD-2026-1001 डिलिव्हरी पूर्ण झाली', messageEn: 'Order #ORD-2026-1001 marked as Delivered', createdAt: '2026-11-22T16:10:00.000Z' }
  ];

  var SEED_SITE_CONTENT = {
    basicInfo: {
      businessName: 'गावठी शेतमाल',
      englishName: 'Gavathi Shetmal',
      slogan: 'शिवारातून थेट ताटात ...',
      whatsappNo: '9011147755',
      logo: 'https://gavathishetmal.com/assets/img_670175.webp'
    },
    banners: [
      { id: 'ban_1', image: 'https://gavathishetmal.com/assets/img_128735.webp', title: 'ताजा गावठी शेतमाल — शेतातून थेट तुमच्या घरापर्यंत', active: true },
      { id: 'ban_2', image: 'https://gavathishetmal.com/assets/img_987838.webp', title: 'आजरा व कोल्हापूर परिसरातील अस्सल सेंद्रिय उत्पादने', active: true }
    ],
    promoOffer: {
      active: false,
      bannerText: '🎉 GAON10 कूपन वापरा आणि ₹200 वरील ऑर्डरवर 10% सूट मिळवा!',
      popupTitle: 'SUMMER बंपर धमाका ..',
      popupMessage: 'सर्व उत्पादनावर खास गावरान सवलत ..\nकूपन कोड GAON10 वापरा आणि 10% सूट मिळवा!'
    },
    featuredSection: {
      enabled: true,
      titleMr: 'खास निवडक उत्पादने',
      titleEn: 'Featured Products'
    },
    homepageCategories: [],
    about: {
      description: "अस्सल गावरान चव, थेट शेतकऱ्याच्या बांधावरून!\n'गावठी शेतमाल' हे केवळ एक नाव नसून, कोल्हापूरच्या मातीतील शुद्धता आणि आरोग्याची ती एक खात्री आहे. आजरा, भुदरगड, चंदगड आणि गडहिंग्लज या निसर्गरम्य परिसरातील शेतकऱ्यांच्या कष्टाने पिकलेला 100% नैसर्गिक आणि ताजा शेतमाल आम्ही थेट मुंबईत तुमच्या दारापर्यंत पोहोचवतो. ",
      ownerName: 'श्री. नितीन शिवाजी मळेकर'
    },
    contact: {
      address: 'H No - 22/2, Harpavade, Ajara Tal: Ajara, Dist: Kolhapur Maharashtra',
      phone: '9011147755',
      email: 'contact@gavathishetmal.com',
      facebook: '#',
      instagram: 'https://instagram.com/gavathishetmal',
      youtube: 'https://www.youtube.com/@GavathiShetmal'
    },
    payment: {
      upiPhone: '9552694772',
      upiId: '',
      upiName: 'Gavathi Shetmal',
      codEnabled: true,
      upiEnabled: true,
      onlineEnabled: true,
      note: 'Google Pay / PhonePe / Paytm द्वारे 9552694772 वर पेमेंट करा.'
    }
  };

  function buildDefaultState() {
    return {
      version: 2,
      categories: clone(SEED_CATEGORIES),
      products: clone(SEED_PRODUCTS),
      orders: clone(SEED_ORDERS),
      customers: clone(SEED_CUSTOMERS),
      coupons: clone(SEED_COUPONS),
      stockHistory: clone(SEED_STOCK_HISTORY),
      activities: clone(SEED_ACTIVITIES),
      siteContent: clone(SEED_SITE_CONTENT),
      settings: {
        lowStockThreshold: 5
      }
    };
  }

  var listeners = [];
  var channel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = function () {
        notifyListeners();
      };
    }
  } catch (e) {}

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('storage', function (ev) {
      if (ev.key === STORE_KEY) notifyListeners();
    });
  }

  function notifyListeners() {
    var st = getState();
    listeners.forEach(function (fn) {
      try { fn(st); } catch (e) {}
    });
  }

  function migrateLegacyProducts(state) {
    try {
      var raw = localStorage.getItem(LEGACY_PRODUCTS_KEY);
      if (!raw) return;
      var legacy = JSON.parse(raw);
      if (!Array.isArray(legacy) || !legacy.length) return;
      var existingNames = {};
      state.products.forEach(function (p) { existingNames[p.nameMr] = true; });
      legacy.forEach(function (item, i) {
        if (!item || !item.name || existingNames[item.name]) return;
        var num = parseInt(String(item.price || '').replace(/[^0-9]/g, ''), 10) || 0;
        state.products.push({
          id: item.id || ('prod_leg_' + Date.now() + '_' + i),
          sku: 'GS-L' + (100 + i),
          nameMr: String(item.name).trim(),
          nameEn: String(item.name).trim(),
          categoryId: 'cat_other',
          description: String(item.description || '').trim(),
          regularPrice: num,
          salePrice: num,
          discountPercent: 0,
          priceUnit: num ? 'नग' : '',
          rawPriceLabel: String(item.price || '').trim(),
          stock: 15,
          lowStockThreshold: 5,
          images: item.image ? [item.image] : [],
          status: 'Active',
          featured: false,
          salesCount: 0,
          createdAt: nowIso(),
          updatedAt: nowIso()
        });
      });
      localStorage.removeItem(LEGACY_PRODUCTS_KEY);
    } catch (e) {}
  }

  function getState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.categories)) {
          parsed.siteContent = parsed.siteContent || clone(SEED_SITE_CONTENT);
          if (!parsed.siteContent.payment) {
            parsed.siteContent.payment = clone(SEED_SITE_CONTENT.payment);
          }
          return parsed;
        }
      }
    } catch (e) {}
    var def = buildDefaultState();
    migrateLegacyProducts(def);
    saveState(def, true);
    return def;
  }

  function saveState(state, silentBroadcast) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      if (!silentBroadcast && channel) {
        try { channel.postMessage({ type: 'updated', ts: Date.now() }); } catch (e) {}
      }
      if (!silentBroadcast) notifyListeners();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.name === 'QuotaExceededError' ? 'QUOTA_EXCEEDED' : (e && e.message || 'STORAGE_ERROR') };
    }
  }

  function logActivity(state, type, messageMr, messageEn) {
    state.activities = state.activities || [];
    state.activities.unshift({
      id: 'act_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      type: type || 'info',
      messageMr: messageMr,
      messageEn: messageEn || messageMr,
      createdAt: nowIso()
    });
    if (state.activities.length > 80) state.activities = state.activities.slice(0, 80);
  }

  /* ================= AUTHENTICATION & SECURITY ================= */
  function getAuthRecord() {
    try {
      var raw = localStorage.getItem(AUTH_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.username && parsed.salt && parsed.passwordHash) return parsed;
      }
    } catch (e) {}
    /* Migrate legacy PIN if user had changed it in old admin.html, without keeping plaintext */
    var auth = clone(DEFAULT_AUTH);
    try {
      var legacyPin = localStorage.getItem(LEGACY_PIN_KEY);
      if (legacyPin && legacyPin.length >= 4) {
        var salt = 'gs_' + randomHex(8);
        auth = {
          username: 'admin',
          salt: salt,
          passwordHash: sha256Hex(salt + ':' + legacyPin),
          updatedAt: nowIso()
        };
        localStorage.removeItem(LEGACY_PIN_KEY);
      }
    } catch (e) {}
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(auth)); } catch (e) {}
    return auth;
  }

  function authenticate(username, password) {
    var auth = getAuthRecord();
    var u = String(username || '').trim().toLowerCase();
    var p = String(password || '');
    if (!u || !p) return { ok: false, error: 'MISSING_FIELDS' };
    if (u !== auth.username.toLowerCase()) return { ok: false, error: 'INVALID_CREDENTIALS' };
    var candidateHash = sha256Hex(auth.salt + ':' + p);
    if (candidateHash !== auth.passwordHash) return { ok: false, error: 'INVALID_CREDENTIALS' };
    var session = {
      username: auth.username,
      token: randomHex(16),
      issuedAt: Date.now(),
      expiresAt: Date.now() + (8 * 60 * 60 * 1000)
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    var state = getState();
    logActivity(state, 'security', 'ॲडमिन लॉगिन यशस्वी (' + auth.username + ')', 'Admin logged in (' + auth.username + ')');
    saveState(state);
    return { ok: true, session: session };
  }

  function isAuthenticated() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return false;
      var s = JSON.parse(raw);
      if (!s || !s.token || !s.expiresAt) return false;
      if (Date.now() > s.expiresAt) {
        sessionStorage.removeItem(SESSION_KEY);
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function getSession() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }

  function logout() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  function changePassword(currentPassword, newPassword) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var auth = getAuthRecord();
    var curHash = sha256Hex(auth.salt + ':' + String(currentPassword || ''));
    if (curHash !== auth.passwordHash) return { ok: false, error: 'WRONG_CURRENT_PASSWORD' };
    var np = String(newPassword || '');
    if (np.length < 6) return { ok: false, error: 'WEAK_PASSWORD' };
    var newSalt = 'gs_' + randomHex(8);
    var updated = {
      username: auth.username,
      salt: newSalt,
      passwordHash: sha256Hex(newSalt + ':' + np),
      updatedAt: nowIso()
    };
    localStorage.setItem(AUTH_KEY, JSON.stringify(updated));
    var state = getState();
    logActivity(state, 'security', 'ॲडमिन पासवर्ड यशस्वीरित्या बदलला गेला', 'Admin password updated securely');
    saveState(state);
    return { ok: true };
  }

  /* ================= SECURE IMAGE UPLOAD & COMPRESSION ================= */
  var ALLOWED_IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

  function processImageFile(file, opts) {
    opts = opts || {};
    var maxBytes = opts.maxRawBytes || 5 * 1024 * 1024;
    var maxDim = opts.maxDim || 720;
    var quality = opts.quality || 0.78;
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('No file provided'));
      if (ALLOWED_IMAGE_MIME.indexOf(file.type) === -1) {
        return reject(new Error('INVALID_IMAGE_TYPE'));
      }
      if (file.size > maxBytes) {
        return reject(new Error('IMAGE_TOO_LARGE'));
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('READ_FAILED')); };
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = function () { reject(new Error('CORRUPT_IMAGE')); };
        img.onload = function () {
          try {
            var w = img.width, h = img.height;
            if (w > maxDim || h > maxDim) {
              var ratio = Math.min(maxDim / w, maxDim / h);
              w = Math.round(w * ratio);
              h = Math.round(h * ratio);
            }
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            var out = canvas.toDataURL('image/webp', quality);
            if (!out || out.indexOf('data:image/webp') !== 0) {
              out = canvas.toDataURL('image/jpeg', quality);
            }
            resolve(out);
          } catch (err) {
            reject(err);
          }
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ================= PRODUCT & CATEGORY OPERATIONS ================= */
  function generateSku(state) {
    var maxNum = 1000;
    state.products.forEach(function (p) {
      var m = String(p.sku || '').match(/(\d+)/);
      if (m) {
        var n = parseInt(m[1], 10);
        if (n > maxNum) maxNum = n;
      }
    });
    return 'GS-' + (maxNum + 1);
  }

  function computeEffectivePrice(product) {
    var reg = Number(product.regularPrice) || 0;
    var sale = Number(product.salePrice) || 0;
    if (sale > 0 && (reg === 0 || sale <= reg)) return sale;
    return reg;
  }

  function formatStorefrontPrice(product) {
    var eff = computeEffectivePrice(product);
    if (!eff) return product.rawPriceLabel || '';
    var unit = product.priceUnit ? (' ' + product.priceUnit) : '';
    return eff + ' रुपये' + unit;
  }

  function saveProduct(input) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var isEdit = Boolean(input.id);
    var existing = isEdit ? state.products.find(function (p) { return p.id === input.id; }) : null;

    var regularPrice = Math.max(0, Number(input.regularPrice) || 0);
    var inputDisc = Math.max(0, Math.min(95, Number(input.discountPercent) || 0));
    var salePrice = input.salePrice !== '' && input.salePrice != null ? Math.max(0, Number(input.salePrice) || 0) : regularPrice;
    if (regularPrice > 0 && salePrice === regularPrice && inputDisc > 0) {
      salePrice = Math.max(1, Math.round(regularPrice * (1 - inputDisc / 100)));
    }
    if (regularPrice > 0 && salePrice > regularPrice) salePrice = regularPrice;
    var disc = regularPrice > 0 && salePrice < regularPrice
      ? Math.round(((regularPrice - salePrice) / regularPrice) * 100)
      : inputDisc;

    var stock = Math.max(0, parseInt(input.stock, 10) || 0);
    var item = {
      id: existing ? existing.id : ('prod_' + Date.now()),
      sku: String(input.sku || (existing ? existing.sku : generateSku(state))).trim(),
      nameMr: String(input.nameMr || input.nameEn || '').trim(),
      nameEn: String(input.nameEn || input.nameMr || '').trim(),
      categoryId: input.categoryId || 'cat_other',
      description: String(input.description || '').trim(),
      regularPrice: regularPrice,
      salePrice: salePrice,
      discountPercent: disc,
      priceUnit: String(input.priceUnit || '').trim(),
      rawPriceLabel: '',
      stock: stock,
      lowStockThreshold: Math.max(1, parseInt(input.lowStockThreshold, 10) || 5),
      images: Array.isArray(input.images) ? input.images.filter(Boolean) : [],
      status: input.status === 'Inactive' ? 'Inactive' : 'Active',
      featured: Boolean(input.featured),
      salesCount: existing ? (existing.salesCount || 0) : 0,
      createdAt: existing ? existing.createdAt : nowIso(),
      updatedAt: nowIso()
    };
    item.rawPriceLabel = formatStorefrontPrice(item);

    if (existing) {
      if (existing.stock !== stock) {
        state.stockHistory.unshift({
          id: 'stk_' + Date.now(),
          productId: item.id,
          productName: item.nameMr,
          sku: item.sku,
          delta: stock - existing.stock,
          oldStock: existing.stock,
          newStock: stock,
          reason: 'Product Edit Adjustment',
          actor: 'Admin',
          createdAt: nowIso()
        });
      }
      var idx = state.products.findIndex(function (p) { return p.id === item.id; });
      state.products[idx] = item;
      logActivity(state, 'product', 'उत्पादन अपडेट केले: ' + item.nameMr, 'Updated product: ' + item.nameEn);
    } else {
      state.products.unshift(item);
      state.stockHistory.unshift({
        id: 'stk_' + Date.now(),
        productId: item.id,
        productName: item.nameMr,
        sku: item.sku,
        delta: stock,
        oldStock: 0,
        newStock: stock,
        reason: 'Initial Stock Added',
        actor: 'Admin',
        createdAt: nowIso()
      });
      logActivity(state, 'product', 'नवीन उत्पादन जोडले: ' + item.nameMr, 'Added new product: ' + item.nameEn);
    }

    var res = saveState(state);
    return res.ok ? { ok: true, product: item } : res;
  }

  function deleteProduct(productId) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var target = state.products.find(function (p) { return p.id === productId; });
    if (!target) return { ok: false, error: 'NOT_FOUND' };
    state.products = state.products.filter(function (p) { return p.id !== productId; });
    logActivity(state, 'product', 'उत्पादन हटवले: ' + target.nameMr, 'Deleted product: ' + target.nameEn);
    return saveState(state);
  }

  function saveCategory(input) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var existing = input.id ? state.categories.find(function (c) { return c.id === input.id; }) : null;
    var cat = {
      id: existing ? existing.id : ('cat_' + Date.now()),
      nameMr: String(input.nameMr || input.nameEn || '').trim(),
      nameEn: String(input.nameEn || input.nameMr || '').trim(),
      description: String(input.description || '').trim(),
      image: String(input.image || '').trim(),
      status: input.status === 'Inactive' ? 'Inactive' : 'Active',
      showOnHome: input.showOnHome !== false,
      sortOrder: existing ? (existing.sortOrder || 99) : (state.categories.length + 1),
      createdAt: existing ? existing.createdAt : nowIso()
    };
    if (existing) {
      var idx = state.categories.findIndex(function (c) { return c.id === cat.id; });
      state.categories[idx] = cat;
      logActivity(state, 'category', 'श्रेणी अपडेट केली: ' + cat.nameMr, 'Updated category: ' + cat.nameEn);
    } else {
      state.categories.push(cat);
      logActivity(state, 'category', 'नवीन श्रेणी जोडली: ' + cat.nameMr, 'Added category: ' + cat.nameEn);
    }
    var res = saveState(state);
    return res.ok ? { ok: true, category: cat } : res;
  }

  function deleteCategory(categoryId, reassignToId) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var target = state.categories.find(function (c) { return c.id === categoryId; });
    if (!target) return { ok: false, error: 'NOT_FOUND' };
    var fallback = reassignToId || 'cat_other';
    if (fallback === categoryId) fallback = '';
    state.products.forEach(function (p) {
      if (p.categoryId === categoryId) p.categoryId = fallback;
    });
    state.categories = state.categories.filter(function (c) { return c.id !== categoryId; });
    logActivity(state, 'category', 'श्रेणी हटवली: ' + target.nameMr, 'Deleted category: ' + target.nameEn);
    return saveState(state);
  }

  /* ================= INVENTORY OPERATIONS ================= */
  function adjustStock(productId, newStock, reason) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var p = state.products.find(function (x) { return x.id === productId; });
    if (!p) return { ok: false, error: 'NOT_FOUND' };
    var oldStock = Number(p.stock) || 0;
    var nextStock = Math.max(0, parseInt(newStock, 10) || 0);
    p.stock = nextStock;
    p.updatedAt = nowIso();
    state.stockHistory.unshift({
      id: 'stk_' + Date.now() + '_' + Math.floor(Math.random() * 100),
      productId: p.id,
      productName: p.nameMr,
      sku: p.sku,
      delta: nextStock - oldStock,
      oldStock: oldStock,
      newStock: nextStock,
      reason: String(reason || 'Manual Stock Update').trim(),
      actor: 'Admin',
      createdAt: nowIso()
    });
    if (state.stockHistory.length > 200) state.stockHistory = state.stockHistory.slice(0, 200);
    logActivity(state, 'stock', p.nameMr + ' स्टॉक अपडेट: ' + oldStock + ' → ' + nextStock, 'Stock updated for ' + p.nameEn + ': ' + oldStock + ' -> ' + nextStock);
    return saveState(state);
  }

  /* ================= COUPONS & OFFERS ================= */
  function isCouponCurrentlyValid(coupon, subtotal) {
    if (!coupon || !coupon.active) return { valid: false, reason: 'INACTIVE' };
    var today = formatDateYmd();
    if (coupon.startDate && today < coupon.startDate) return { valid: false, reason: 'NOT_STARTED' };
    if (coupon.endDate && today > coupon.endDate) return { valid: false, reason: 'EXPIRED' };
    if (subtotal != null && coupon.minOrder && subtotal < coupon.minOrder) {
      return { valid: false, reason: 'MIN_ORDER', minOrder: coupon.minOrder };
    }
    return { valid: true };
  }

  function calculateCouponDiscount(coupon, subtotal) {
    var check = isCouponCurrentlyValid(coupon, subtotal);
    if (!check.valid) return { valid: false, discount: 0, reason: check.reason, minOrder: check.minOrder };
    var discount = 0;
    if (coupon.discountType === 'percent') {
      discount = Math.round((subtotal * (Number(coupon.value) || 0)) / 100);
      if (coupon.maxDiscount && discount > coupon.maxDiscount) discount = Number(coupon.maxDiscount);
    } else {
      discount = Math.min(subtotal, Number(coupon.value) || 0);
    }
    return { valid: true, discount: Math.max(0, discount), coupon: coupon };
  }

  function validateCouponCode(code, subtotal) {
    var state = getState();
    var clean = String(code || '').trim().toUpperCase();
    var coupon = state.coupons.find(function (c) { return String(c.code || '').toUpperCase() === clean; });
    if (!coupon) return { valid: false, discount: 0, reason: 'NOT_FOUND' };
    return calculateCouponDiscount(coupon, subtotal);
  }

  function saveCoupon(input) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var existing = input.id ? state.coupons.find(function (c) { return c.id === input.id; }) : null;
    var coupon = {
      id: existing ? existing.id : ('cpn_' + Date.now()),
      code: String(input.code || '').trim().toUpperCase(),
      titleMr: String(input.titleMr || input.titleEn || input.code || '').trim(),
      titleEn: String(input.titleEn || input.titleMr || input.code || '').trim(),
      discountType: input.discountType === 'flat' ? 'flat' : 'percent',
      value: Math.max(1, Number(input.value) || 0),
      minOrder: Math.max(0, Number(input.minOrder) || 0),
      maxDiscount: Math.max(0, Number(input.maxDiscount) || 0),
      startDate: input.startDate || formatDateYmd(),
      endDate: input.endDate || '2027-12-31',
      active: input.active !== false,
      usageCount: existing ? (existing.usageCount || 0) : 0,
      description: String(input.description || '').trim()
    };
    if (existing) {
      var idx = state.coupons.findIndex(function (c) { return c.id === coupon.id; });
      state.coupons[idx] = coupon;
      logActivity(state, 'offer', 'कूपन अपडेट केले: ' + coupon.code, 'Updated coupon: ' + coupon.code);
    } else {
      state.coupons.unshift(coupon);
      logActivity(state, 'offer', 'नवीन कूपन तयार केले: ' + coupon.code, 'Created coupon: ' + coupon.code);
    }
    var res = saveState(state);
    return res.ok ? { ok: true, coupon: coupon } : res;
  }

  function deleteCoupon(couponId) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var target = state.coupons.find(function (c) { return c.id === couponId; });
    state.coupons = state.coupons.filter(function (c) { return c.id !== couponId; });
    if (target) logActivity(state, 'offer', 'कूपन हटवले: ' + target.code, 'Deleted coupon: ' + target.code);
    return saveState(state);
  }

  function applyDiscountOffer(scope, targetId, discountPercent) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var pct = Math.max(0, Math.min(90, Number(discountPercent) || 0));
    var count = 0;
    state.products.forEach(function (p) {
      var match = (scope === 'all') ||
                  (scope === 'category' && p.categoryId === targetId) ||
                  (scope === 'product' && p.id === targetId);
      if (match && p.regularPrice > 0) {
        p.discountPercent = pct;
        p.salePrice = pct > 0 ? Math.max(1, Math.round(p.regularPrice * (1 - pct / 100))) : p.regularPrice;
        p.rawPriceLabel = formatStorefrontPrice(p);
        p.updatedAt = nowIso();
        count++;
      }
    });
    logActivity(state, 'offer', count + ' उत्पादनांवर ' + pct + '% सूट लागू केली', 'Applied ' + pct + '% discount to ' + count + ' products');
    var res = saveState(state);
    return res.ok ? { ok: true, updatedCount: count } : res;
  }

  /* ================= ORDERS & CUSTOMERS ================= */
  function upsertCustomerInState(state, custInput) {
    var phone = String(custInput.phone || '').replace(/\D/g, '').slice(-10);
    var id = 'cust_' + (phone || Date.now());
    var existing = state.customers.find(function (c) {
      return (phone && c.phone === phone) || c.id === id;
    });
    if (existing) {
      existing.name = custInput.name || existing.name;
      if (custInput.email) existing.email = custInput.email;
      if (custInput.address) existing.address = custInput.address;
      return existing;
    }
    var created = {
      id: id,
      name: custInput.name || 'ग्राहक',
      phone: phone || custInput.phone || '',
      email: custInput.email || '',
      address: custInput.address || '',
      createdAt: nowIso()
    };
    state.customers.unshift(created);
    return created;
  }

  /* Can be called from customer storefront (no admin auth required) or admin manual order */
  function createOrder(payload) {
    var state = getState();
    var customer = upsertCustomerInState(state, {
      name: payload.customerName,
      phone: payload.customerPhone,
      email: payload.customerEmail,
      address: payload.customerAddress
    });

    var orderNum = 1001 + state.orders.length;
    var orderId = 'ORD-' + new Date().getFullYear() + '-' + orderNum;
    while (state.orders.some(function (o) { return o.id === orderId; })) {
      orderNum++;
      orderId = 'ORD-' + new Date().getFullYear() + '-' + orderNum;
    }

    var normalizedItems = (payload.items || []).map(function (it) {
      var prod = state.products.find(function (p) {
        return (it.productId && p.id === it.productId) || p.nameMr === it.name;
      });
      var qty = Math.max(1, parseInt(it.qty, 10) || 1);
      var rawUnit = it.unitPrice != null ? it.unitPrice : it.price;
      var unitPrice = rawUnit != null ? (Number(rawUnit) || 0) : (prod ? computeEffectivePrice(prod) : 0);
      if (prod) {
        var oldStock = Number(prod.stock) || 0;
        var nextStock = Math.max(0, oldStock - qty);
        prod.stock = nextStock;
        prod.salesCount = (prod.salesCount || 0) + qty;
        prod.updatedAt = nowIso();
        state.stockHistory.unshift({
          id: 'stk_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          productId: prod.id,
          productName: prod.nameMr,
          sku: prod.sku,
          delta: -qty,
          oldStock: oldStock,
          newStock: nextStock,
          reason: 'Order #' + orderId,
          actor: payload.source === 'Admin' ? 'Admin' : 'Customer Checkout',
          createdAt: nowIso()
        });
      }
      return {
        productId: prod ? prod.id : (it.productId || ''),
        sku: prod ? prod.sku : (it.sku || '-'),
        name: it.name || (prod ? prod.nameMr : ''),
        qty: qty,
        unitPrice: unitPrice,
        lineTotal: unitPrice * qty
      };
    });

    var subtotal = normalizedItems.reduce(function (s, i) { return s + i.lineTotal; }, 0);
    var discountAmount = Math.max(0, Number(payload.discountAmount) || 0);
    var couponCode = String(payload.couponCode || '').trim().toUpperCase();
    if (couponCode) {
      var cpn = state.coupons.find(function (c) { return c.code === couponCode; });
      if (cpn) cpn.usageCount = (cpn.usageCount || 0) + 1;
    }
    var totalAmount = Math.max(0, subtotal - discountAmount);

    var order = {
      id: orderId,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerEmail: customer.email,
      customerAddress: customer.address,
      items: normalizedItems,
      subtotal: subtotal,
      couponCode: couponCode,
      discountAmount: discountAmount,
      totalAmount: totalAmount,
      paymentMethod: payload.paymentMethod || 'COD',
      paymentStatus: payload.paymentStatus || (payload.paymentId && payload.paymentId !== '-' ? 'Paid' : 'Pending'),
      paymentId: payload.paymentId || '-',
      orderStatus: payload.orderStatus || 'Pending',
      notes: String(payload.notes || '').trim(),
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    state.orders.unshift(order);
    logActivity(
      state,
      'order',
      'नवीन ऑर्डर #' + order.id + ' (' + order.customerName + ' - ₹' + order.totalAmount + ')',
      'New order #' + order.id + ' by ' + order.customerName + ' (₹' + order.totalAmount + ')'
    );
    var res = saveState(state);
    return res.ok ? { ok: true, order: order } : res;
  }

  function updateOrderStatus(orderId, orderStatus, paymentStatus) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var order = state.orders.find(function (o) { return o.id === orderId; });
    if (!order) return { ok: false, error: 'NOT_FOUND' };
    if (orderStatus && ORDER_STATUSES.indexOf(orderStatus) !== -1) {
      order.orderStatus = orderStatus;
    }
    if (paymentStatus && PAYMENT_STATUSES.indexOf(paymentStatus) !== -1) {
      order.paymentStatus = paymentStatus;
    }
    order.updatedAt = nowIso();
    logActivity(
      state,
      'order',
      'ऑर्डर #' + order.id + ' स्थिती बदलली: ' + order.orderStatus,
      'Order #' + order.id + ' updated to ' + order.orderStatus
    );
    var res = saveState(state);
    return res.ok ? { ok: true, order: order } : res;
  }

  function deleteOrder(orderId) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var target = state.orders.find(function (o) { return o.id === orderId; });
    if (!target) return { ok: false, error: 'NOT_FOUND' };
    state.orders = state.orders.filter(function (o) { return o.id !== orderId; });
    logActivity(state, 'order', 'ऑर्डर हटवली: #' + target.id, 'Deleted order #' + target.id);
    return saveState(state);
  }

  function updateSettings(patch) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    state.settings = Object.assign({}, state.settings || { lowStockThreshold: 5 }, patch);
    logActivity(state, 'system', 'स्टोअर सेटिंग्ज अपडेट केल्या', 'Updated store settings');
    var res = saveState(state);
    return res.ok ? { ok: true, settings: state.settings } : res;
  }

  /* ================= WEBSITE CONTENT MANAGEMENT ================= */
  function updateSiteContent(patch) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var state = getState();
    var cur = state.siteContent || clone(SEED_SITE_CONTENT);
    state.siteContent = Object.assign({}, cur, patch);
    logActivity(state, 'content', 'वेबसाइट मजकूर व बॅनर अपडेट केले', 'Updated website content & banners');
    var res = saveState(state);
    return res.ok ? { ok: true, siteContent: state.siteContent } : res;
  }

  /* ================= BACKUP / RESTORE ================= */
  function exportBackupJson() {
    return JSON.stringify(getState(), null, 2);
  }

  function importBackupJson(jsonText) {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    try {
      var parsed = JSON.parse(jsonText);
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.categories)) {
        return { ok: false, error: 'INVALID_BACKUP' };
      }
      logActivity(parsed, 'system', 'बॅकअप डेटा रिस्टोअर केला', 'Restored store backup');
      return saveState(parsed);
    } catch (e) {
      return { ok: false, error: 'INVALID_JSON' };
    }
  }

  function resetToDefault() {
    if (!isAuthenticated()) return { ok: false, error: 'UNAUTHORIZED' };
    var def = buildDefaultState();
    logActivity(def, 'system', 'स्टोअर डिफॉल्ट डेटावर रीसेट केले', 'Store reset to default catalog');
    return saveState(def);
  }

  function trackOrders(query) {
    var q = String(query || '').trim();
    if (!q) return [];
    var state = getState();
    var upper = q.toUpperCase();
    var digits = q.replace(/\D/g, '').slice(-10);
    return (state.orders || []).filter(function (o) {
      if (String(o.id || '').toUpperCase() === upper) return true;
      if (digits.length === 10) {
        var oPhone = String(o.customerPhone || '').replace(/\D/g, '').slice(-10);
        if (oPhone === digits) return true;
      }
      return false;
    }).map(function (o) { return clone(o); });
  }

  function subscribe(fn) {
    if (typeof fn === 'function') listeners.push(fn);
    return function () {
      listeners = listeners.filter(function (x) { return x !== fn; });
    };
  }

  global.GSStore = {
    ORDER_STATUSES: ORDER_STATUSES,
    PAYMENT_STATUSES: PAYMENT_STATUSES,
    escapeHtml: escapeHtml,
    formatDateYmd: formatDateYmd,
    computeEffectivePrice: computeEffectivePrice,
    formatStorefrontPrice: formatStorefrontPrice,
    isCouponCurrentlyValid: isCouponCurrentlyValid,
    calculateCouponDiscount: calculateCouponDiscount,
    validateCouponCode: validateCouponCode,
    getState: getState,
    saveState: saveState,
    subscribe: subscribe,
    authenticate: authenticate,
    isAuthenticated: isAuthenticated,
    getSession: getSession,
    logout: logout,
    changePassword: changePassword,
    processImageFile: processImageFile,
    saveProduct: saveProduct,
    deleteProduct: deleteProduct,
    saveCategory: saveCategory,
    deleteCategory: deleteCategory,
    adjustStock: adjustStock,
    saveCoupon: saveCoupon,
    deleteCoupon: deleteCoupon,
    applyDiscountOffer: applyDiscountOffer,
    createOrder: createOrder,
    trackOrders: trackOrders,
    updateOrderStatus: updateOrderStatus,
    deleteOrder: deleteOrder,
    updateSettings: updateSettings,
    updateSiteContent: updateSiteContent,
    exportBackupJson: exportBackupJson,
    importBackupJson: importBackupJson,
    resetToDefault: resetToDefault
  };
})(window);
