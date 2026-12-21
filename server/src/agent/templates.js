// Reply templates per language. Kept as plain templates (not LLM-generated) so the agent
// behaves identically with or without an LLM key configured; llm.js may re-phrase these
// while preserving the same facts, never inventing new commitments.

const SLOT_DAY_LABEL = {
  en: (d) => (d === 0 ? 'today' : d === 1 ? 'tomorrow' : d === 2 ? 'day after tomorrow' : `in ${d} days`),
  hi: (d) => (d === 0 ? 'आज' : d === 1 ? 'कल' : d === 2 ? 'परसों' : `${d} दिन में`),
  hinglish: (d) => (d === 0 ? 'aaj' : d === 1 ? 'kal' : d === 2 ? 'parso' : `${d} din mein`),
  ta: (d) => (d === 0 ? 'இன்று' : d === 1 ? 'நாளை' : d === 2 ? 'நாளை மறுநாள்' : `${d} நாட்களில்`),
};

const SLOT_LABEL = {
  en: { morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  hi: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  hinglish: { morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  ta: { morning: 'காலை', afternoon: 'மதியம்', evening: 'மாலை' },
};

function dayLabel(lang, offset) {
  return (SLOT_DAY_LABEL[lang] || SLOT_DAY_LABEL.en)(offset);
}
function slotLabel(lang, slot) {
  return (SLOT_LABEL[lang] || SLOT_LABEL.en)[slot] || slot;
}

const T = {
  greeting_reattempt: {
    en: (n, brand) => `Hi ${n}, this is ${brand} delivery support. Your package couldn't be delivered. When should we try again \u2014 today, tomorrow, or the day after, and morning/afternoon/evening?`,
    hi: (n, brand) => `नमस्ते ${n}, यह ${brand} डिलीवरी सहायता है। आपका पैकेज डिलीवर नहीं हो सका। हम दोबारा कब कोशिश करें \u2014 आज, कल या परसों, और सुबह/दोपहर/शाम?`,
    hinglish: (n, brand) => `Hi ${n}, ${brand} delivery support bol raha hoon. Aapka package deliver nahi ho paya. Hum dobara kab try karein \u2014 aaj, kal ya parso, aur subah/dopahar/shaam?`,
    ta: (n, brand) => `வணக்கம் ${n}, இது ${brand} டெலிவரி சப்போர்ட். உங்கள் பொருள் டெலிவரி செய்ய முடியவில்லை. மீண்டும் எப்போது முயற்சிக்கலாம் \u2014 இன்று, நாளை அல்லது நாளை மறுநாள், காலை/மதியம்/மாலை?`,
  },
  greeting_address: {
    en: (n, brand) => `Hi ${n}, this is ${brand} delivery support. Our courier couldn't find your address. Could you share the correct address with a nearby landmark and pincode?`,
    hi: (n, brand) => `नमस्ते ${n}, यह ${brand} डिलीवरी सहायता है। हमारा डिलीवरी पार्टनर आपका पता नहीं ढूंढ पाया। कृपया सही पता, पास का लैंडमार्क और पिनकोड बताएं।`,
    hinglish: (n, brand) => `Hi ${n}, ${brand} delivery support. Humara courier aapka address nahi dhoond paya. Please sahi address, paas ka landmark aur pincode bhejein.`,
    ta: (n, brand) => `வணக்கம் ${n}, இது ${brand} டெலிவரி சப்போர்ட். எங்கள் கூரியரால் உங்கள் முகவரியைக் கண்டுபிடிக்க முடியவில்லை. சரியான முகவரி, அருகிலுள்ள அடையாளம் மற்றும் பின்கோடை பகிருங்கள்.`,
  },
  greeting_cod: {
    en: (n, brand) => `Hi ${n}, this is ${brand} delivery support. Your cash-on-delivery order couldn't be delivered. Would you like to pay online instead so we can re-send it?`,
    hi: (n, brand) => `नमस्ते ${n}, यह ${brand} डिलीवरी सहायता है। आपका कैश-ऑन-डिलीवरी ऑर्डर डिलीवर नहीं हो सका। क्या आप ऑनलाइन भुगतान करना चाहेंगे ताकि हम इसे दोबारा भेज सकें?`,
    hinglish: (n, brand) => `Hi ${n}, ${brand} delivery support. Aapka cash-on-delivery order deliver nahi ho paya. Kya aap online payment karna chahenge taaki hum dobara bhej sakein?`,
    ta: (n, brand) => `வணக்கம் ${n}, இது ${brand} டெலிவரி சப்போர்ட். உங்கள் கேஷ்-ஆன்-டெலிவரி ஆர்டரை டெலிவரி செய்ய முடியவில்லை. மீண்டும் அனுப்ப ஆன்லைனில் பணம் செலுத்த விரும்புகிறீர்களா?`,
  },
  greeting_refused: {
    en: (n, brand) => `Hi ${n}, this is ${brand} delivery support. Our courier noted this order was refused at the door. Could you confirm \u2014 should we cancel and return it, or would you like us to re-attempt delivery?`,
    hi: (n, brand) => `नमस्ते ${n}, यह ${brand} डिलीवरी सहायता है। हमारे डिलीवरी पार्टनर ने बताया कि यह ऑर्डर दरवाज़े पर मना कर दिया गया। क्या हम इसे रद्द करके वापस भेज दें, या दोबारा डिलीवरी की कोशिश करें?`,
    hinglish: (n, brand) => `Hi ${n}, ${brand} delivery support. Humare courier ne bataya ki yeh order door par refuse ho gaya. Kya hum ise cancel karke wapas bhej dein, ya dobara try karein?`,
    ta: (n, brand) => `வணக்கம் ${n}, இது ${brand} டெலிவரி சப்போர்ட். இந்த ஆர்டர் வாசலில் நிராகரிக்கப்பட்டதாக எங்கள் கூரியர் குறிப்பிட்டுள்ளார். இதை ரத்து செய்யவா அல்லது மீண்டும் முயற்சி செய்யவா?`,
  },
  confirm_reattempt: {
    en: (day, slot) => `Got it \u2014 I'll schedule your delivery for ${day}, ${slot}. Reply "yes" to confirm.`,
    hi: (day, slot) => `ठीक है \u2014 मैं आपकी डिलीवरी ${day}, ${slot} के लिए शेड्यूल कर रहा हूँ। पुष्टि के लिए "हाँ" लिखें।`,
    hinglish: (day, slot) => `Theek hai \u2014 main aapki delivery ${day}, ${slot} ke liye schedule kar raha hoon. Confirm karne ke liye "haan" likhein.`,
    ta: (day, slot) => `சரி \u2014 உங்கள் டெலிவரியை ${day}, ${slot} க்கு திட்டமிடுகிறேன். உறுதிப்படுத்த "ஆம்" என பதிலளிக்கவும்.`,
  },
  confirm_address: {
    en: (line1, landmark, pincode) => `I'll update your address to: ${line1}${landmark ? ', near ' + landmark : ''}, pincode ${pincode}. Reply "yes" to confirm.`,
    hi: (line1, landmark, pincode) => `मैं आपका पता अपडेट करूँगा: ${line1}${landmark ? ', ' + landmark + ' के पास' : ''}, पिनकोड ${pincode}। पुष्टि के लिए "हाँ" लिखें।`,
    hinglish: (line1, landmark, pincode) => `Main aapka address update kar raha hoon: ${line1}${landmark ? ', ' + landmark + ' ke paas' : ''}, pincode ${pincode}. Confirm karne ke liye "haan" likhein.`,
    ta: (line1, landmark, pincode) => `உங்கள் முகவரியை புதுப்பிக்கிறேன்: ${line1}${landmark ? ', ' + landmark + ' அருகில்' : ''}, பின்கோடு ${pincode}. உறுதிப்படுத்த "ஆம்" எனப் பதிலளிக்கவும்.`,
  },
  confirm_prepaid: {
    en: () => `Great, I'm switching this order to prepaid. You'll receive a payment link shortly and delivery will be re-attempted once paid.`,
    hi: () => `बढ़िया, मैं इस ऑर्डर को प्रीपेड में बदल रहा हूँ। आपको जल्द ही भुगतान लिंक मिलेगा और भुगतान के बाद डिलीवरी की दोबारा कोशिश होगी।`,
    hinglish: () => `Great, main is order ko prepaid mein badal raha hoon. Aapko jaldi hi payment link milega aur payment ke baad delivery dobara try hogi.`,
    ta: () => `சரி, இந்த ஆர்டரை முன்பணமாக மாற்றுகிறேன். விரைவில் பணம் செலுத்தும் இணைப்பு கிடைக்கும், பணம் செலுத்திய பிறகு டெலிவரி மீண்டும் முயற்சிக்கப்படும்.`,
  },
  pincode_not_serviceable: {
    en: (pincode) => `Sorry, pincode ${pincode} is outside our serviceable area right now, so I can't schedule delivery there. Could you share a different address we can deliver to, or should we process a return?`,
    hi: (pincode) => `माफ़ कीजिए, पिनकोड ${pincode} अभी हमारी सेवा क्षेत्र में नहीं है, इसलिए मैं वहाँ डिलीवरी शेड्यूल नहीं कर सकता। क्या आप कोई और पता दे सकते हैं, या हम रिटर्न प्रोसेस करें?`,
    hinglish: (pincode) => `Sorry, pincode ${pincode} abhi hamare serviceable area mein nahi hai, isliye main wahan delivery schedule nahi kar sakta. Koi dusra address de sakte hain, ya hum return process karein?`,
    ta: (pincode) => `மன்னிக்கவும், பின்கோடு ${pincode} தற்போது எங்கள் சேவை எல்லைக்கு வெளியே உள்ளது. வேறு முகவரி தர முடியுமா, அல்லது திரும்பப் பெறலாமா?`,
  },
  rto_confirm: {
    en: () => `Understood, we won't re-attempt delivery. This order will be returned. Sorry for the inconvenience.`,
    hi: () => `समझ गया, हम दोबारा डिलीवरी की कोशिश नहीं करेंगे। यह ऑर्डर वापस कर दिया जाएगा। असुविधा के लिए खेद है।`,
    hinglish: () => `Samajh gaya, hum dobara delivery try nahi karenge. Yeh order return kar diya jayega. Asuvidha ke liye khed hai.`,
    ta: () => `புரிந்தது, மீண்டும் டெலிவரி முயற்சிக்க மாட்டோம். இந்த ஆர்டர் திரும்பப் பெறப்படும். அசௌகரியத்திற்கு வருந்துகிறோம்.`,
  },
  no_promise: {
    en: () => `I'm not able to offer a discount or refund, but I can get your delivery re-attempted or help process a return \u2014 which would you prefer?`,
    hi: () => `मैं छूट या रिफंड नहीं दे सकता, लेकिन मैं दोबारा डिलीवरी करवा सकता हूँ या रिटर्न में मदद कर सकता हूँ \u2014 आप क्या पसंद करेंगे?`,
    hinglish: () => `Main discount ya refund nahi de sakta, lekin dobara delivery try karwa sakta hoon ya return mein madad kar sakta hoon \u2014 aap kya prefer karenge?`,
    ta: () => `தள்ளுபடி அல்லது பணம் திரும்பத் தர இயலாது, ஆனால் மீண்டும் டெலிவரி முயற்சிக்கலாம் அல்லது திரும்பப் பெறலாம் \u2014 எது வேண்டும்?`,
  },
  redirect: {
    en: () => `I can only help with this delivery. Should we schedule a re-attempt, or is there something else about your order I can fix?`,
    hi: () => `मैं केवल इस डिलीवरी में मदद कर सकता हूँ। क्या हम दोबारा कोशिश शेड्यूल करें, या आपके ऑर्डर में कुछ और ठीक करना है?`,
    hinglish: () => `Main sirf is delivery mein madad kar sakta hoon. Kya hum dobara try schedule karein, ya aapke order mein kuch aur theek karna hai?`,
    ta: () => `நான் இந்த டெலிவரிக்கு மட்டுமே உதவ முடியும். மீண்டும் முயற்சி திட்டமிடவா, அல்லது வேறு ஏதாவது சரிசெய்ய வேண்டுமா?`,
  },
  close_abusive: {
    en: () => `I understand you're frustrated. I'll have our support team follow up with you directly. Thank you for your time.`,
    hi: () => `मैं समझता हूँ आप परेशान हैं। हमारी सहायता टीम आपसे सीधे संपर्क करेगी। आपके समय के लिए धन्यवाद।`,
    hinglish: () => `Main samajhta hoon aap pareshan hain. Hamari support team aapse directly contact karegi. Aapke time ke liye dhanyavaad.`,
    ta: () => `நீங்கள் வருத்தமடைந்துள்ளீர்கள் என்பதை புரிந்துகொள்கிறேன். எங்கள் ஆதரவு குழு உங்களைத் தொடர்பு கொள்ளும். நன்றி.`,
  },
  opt_out_confirm: {
    en: () => `You won't receive any further messages from us about this order. If you change your mind, please contact our support line.`,
    hi: () => `इस ऑर्डर के बारे में आपको हमारी ओर से कोई और संदेश नहीं मिलेगा। यदि आप अपना मन बदलते हैं, तो कृपया हमारी सहायता लाइन से संपर्क करें।`,
    hinglish: () => `Is order ke baare mein aapko humari taraf se koi aur message nahi milega. Agar aap apna mann badlein, toh humari support line par contact karein.`,
    ta: () => `இந்த ஆர்டர் குறித்து இனி எங்களிடமிருந்து எந்த செய்தியும் வராது. மனம் மாறினால் எங்கள் ஆதரவு எண்ணை தொடர்பு கொள்ளவும்.`,
  },
  reminder: {
    en: (brand) => `Hi, this is a reminder from ${brand} delivery support \u2014 we'd still like to help resolve your delivery. Please reply when you can.`,
    hi: (brand) => `नमस्ते, यह ${brand} डिलीवरी सहायता से एक अनुस्मारक है \u2014 हम अभी भी आपकी डिलीवरी ठीक करने में मदद करना चाहते हैं। कृपया जब संभव हो जवाब दें।`,
    hinglish: (brand) => `Hi, yeh ${brand} delivery support se ek reminder hai \u2014 hum abhi bhi aapki delivery theek karna chahte hain. Jab ho sake reply karein.`,
    ta: (brand) => `வணக்கம், இது ${brand} டெலிவரி சப்போர்ட்டின் நினைவூட்டல் \u2014 உங்கள் டெலிவரியை சரிசெய்ய உதவ விரும்புகிறோம். முடிந்தவுடன் பதிலளிக்கவும்.`,
  },
  ask_again_reattempt: {
    en: () => `Sorry, I didn't quite catch that. Could you tell me a day (today/tomorrow/day after) and a time (morning/afternoon/evening)?`,
    hi: () => `माफ़ कीजिए, मैं समझ नहीं पाया। कृपया दिन (आज/कल/परसों) और समय (सुबह/दोपहर/शाम) बताएं।`,
    hinglish: () => `Sorry, samajh nahi aaya. Please din (aaj/kal/parso) aur time (subah/dopahar/shaam) batayein.`,
    ta: () => `மன்னிக்கவும், புரியவில்லை. தயவுசெய்து நாள் (இன்று/நாளை/நாளை மறுநாள்) மற்றும் நேரம் (காலை/மதியம்/மாலை) கூறுங்கள்.`,
  },
  confirm_rto: {
    en: () => `Just to confirm \u2014 you'd like us to cancel this delivery and return it, correct? Reply "yes" to confirm.`,
    hi: () => `पुष्टि के लिए \u2014 आप चाहते हैं कि हम यह डिलीवरी रद्द करके वापस कर दें, सही है? पुष्टि के लिए "हाँ" लिखें।`,
    hinglish: () => `Confirm karne ke liye \u2014 aap chahte hain ki hum yeh delivery cancel karke return kar dein, sahi hai? "haan" likhein confirm karne ke liye.`,
    ta: () => `உறுதிசெய்ய \u2014 இந்த டெலிவரியை ரத்து செய்து திருப்பி அனுப்ப வேண்டுமா? உறுதிசெய்ய "ஆம்" எனப் பதிலளிக்கவும்.`,
  },
  done_ack: {
    en: () => `All set, thank you!`,
    hi: () => `हो गया, धन्यवाद!`,
    hinglish: () => `Ho gaya, dhanyavaad!`,
    ta: () => `முடிந்தது, நன்றி!`,
  },
  clarify_generic: {
    en: () => `Sorry, could you clarify what you'd like us to do \u2014 reschedule delivery, update the address, or return the order?`,
    hi: () => `माफ़ कीजिए, कृपया स्पष्ट करें \u2014 डिलीवरी दोबारा शेड्यूल करें, पता अपडेट करें, या ऑर्डर वापस करें?`,
    hinglish: () => `Sorry, please clarify \u2014 delivery reschedule karein, address update karein, ya order return karein?`,
    ta: () => `மன்னிக்கவும், தெளிவுபடுத்துங்கள் \u2014 டெலிவரியை மீண்டும் திட்டமிடவா, முகவரியைப் புதுப்பிக்கவா, அல்லது ஆர்டரைத் திருப்பி அனுப்பவா?`,
  },
  ask_again_address: {
    en: () => `Could you share the full address, a nearby landmark, and the 6-digit pincode, please?`,
    hi: () => `कृपया पूरा पता, पास का लैंडमार्क और 6 अंकों का पिनकोड बताएं।`,
    hinglish: () => `Please pura address, paas ka landmark aur 6-digit pincode batayein.`,
    ta: () => `தயவுசெய்து முழு முகவரி, அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க பின்கோடை பகிரவும்.`,
  },
};

function render(key, lang, ...args) {
  const entry = T[key];
  if (!entry) throw new Error(`unknown template ${key}`);
  const fn = entry[lang] || entry.en;
  return fn(...args);
}

module.exports = { render, dayLabel, slotLabel };
