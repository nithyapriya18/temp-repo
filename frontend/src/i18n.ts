/**
 * Staff screen words in English, Hindi, Kannada and Tamil.
 * The hi/kn/ta lines are first drafts written without a native speaker: they NEED A HUMAN CHECK before launch
 * (the app says so under the language picker). Owner screens stay English.
 * Pure module (no React), so the backend's vitest checks it: every key has all four languages and the same {placeholders}.
 */
export type Lang = 'en' | 'hi' | 'kn' | 'ta';
export const LANGS: { id: Lang; name: string; locale: string }[] = [
  { id: 'en', name: 'English', locale: 'en-IN' },
  { id: 'hi', name: 'हिंदी', locale: 'hi-IN' },
  { id: 'kn', name: 'ಕನ್ನಡ', locale: 'kn-IN' },
  { id: 'ta', name: 'தமிழ்', locale: 'ta-IN' },
];
/** Which languages still need a person to check them. */
export const NEEDS_HUMAN_CHECK: Lang[] = ['hi', 'kn', 'ta'];

type Entry = Record<Lang, string>;
const e = (en: string, hi: string, kn: string, ta: string): Entry => ({ en, hi, kn, ta });

export const STRINGS = {
  // Tabs
  tabPunch: e('Punch', 'पंच', 'ಪಂಚ್', 'பஞ்ச்'),
  tabPay: e('My pay', 'मेरी तनख़्वाह', 'ನನ್ನ ಸಂಬಳ', 'என் சம்பளம்'),
  loading: e('Loading…', 'लोड हो रहा है…', 'ಲೋಡ್ ಆಗುತ್ತಿದೆ…', 'ஏற்றுகிறது…'),
  close: e('Close', 'बंद करें', 'ಮುಚ್ಚಿ', 'மூடு'),

  // Punch screen
  hello: e('Hello {name}', 'नमस्ते {name}', 'ನಮಸ್ಕಾರ {name}', 'வணக்கம் {name}'),
  punchIn: e('Punch in', 'पंच इन', 'ಪಂಚ್ ಇನ್', 'பஞ்ச் இன்'),
  startLunch: e('Start lunch', 'लंच शुरू करें', 'ಊಟ ಶುರು', 'உணவு இடைவேளை'),
  imBack: e('I’m back', 'लंच ख़त्म', 'ಮರಳಿ ಬಂದೆ', 'வந்துவிட்டேன்'),
  punchOut: e('Punch out', 'पंच आउट', 'ಪಂಚ್ ಔಟ್', 'பஞ்ச் அவுட்'),
  stepLunchOut: e('Lunch break', 'लंच ब्रेक', 'ಊಟದ ವಿರಾಮ', 'உணவு இடைவேளை'),
  stepLunchIn: e('Back from lunch', 'लंच से वापसी', 'ಊಟದಿಂದ ವಾಪಸ್', 'உணவுக்குப் பின் திரும்புதல்'),
  doneForToday: e('Done for today', 'आज का काम पूरा', 'ಇಂದಿನ ಕೆಲಸ ಮುಗಿಯಿತು', 'இன்றைய வேலை முடிந்தது'),
  checking: e('Checking…', 'जाँच हो रही है…', 'ಪರಿಶೀಲಿಸಲಾಗುತ್ತಿದೆ…', 'சரிபார்க்கிறது…'),
  holdSteady: e('Hold your phone steady', 'फ़ोन स्थिर रखें', 'ಫೋನ್ ಅಲುಗಾಡದಂತೆ ಹಿಡಿಯಿರಿ', 'போனை அசைக்காமல் பிடியுங்கள்'),
  outAt: e('Out at {time}', 'आउट: {time}', 'ಔಟ್: {time}', 'வெளியேறியது: {time}'),
  onLeaveToday: e('You’re on leave today', 'आज आपकी छुट्टी है', 'ಇಂದು ನಿಮಗೆ ರಜೆ', 'இன்று உங்களுக்கு விடுப்பு'),
  offToday: e('You’re marked off today', 'आज आपका ऑफ़ है', 'ಇಂದು ನಿಮಗೆ ಬಿಡುವು', 'இன்று உங்களுக்கு ஓய்வு நாள்'),
  inSince: e('In since {time}', '{time} से काम पर', '{time} ರಿಂದ ಕೆಲಸದಲ್ಲಿ', '{time} முதல் வேலையில்'),
  holidayWorking: e('Holiday today: {name}. Working anyway? Punch in as usual.',
    'आज छुट्टी है: {name}. फिर भी काम पर हैं? हमेशा की तरह पंच इन करें।',
    'ಇಂದು ರಜಾದಿನ: {name}. ಆದರೂ ಕೆಲಸಕ್ಕೆ ಬಂದಿದ್ದೀರಾ? ಎಂದಿನಂತೆ ಪಂಚ್ ಇನ್ ಮಾಡಿ.',
    'இன்று விடுமுறை: {name}. இருந்தும் வேலைக்கு வந்தீர்களா? வழக்கம் போல் பஞ்ச் இன் செய்யுங்கள்.'),
  halfLeave: e('Half day of leave today. Punch in for the half you work.',
    'आज आधे दिन की छुट्टी है। काम वाले आधे दिन के लिए पंच इन करें।',
    'ಇಂದು ಅರ್ಧ ದಿನ ರಜೆ. ಕೆಲಸ ಮಾಡುವ ಅರ್ಧ ದಿನಕ್ಕೆ ಪಂಚ್ ಇನ್ ಮಾಡಿ.',
    'இன்று அரை நாள் விடுப்பு. வேலை செய்யும் அரை நாளுக்கு பஞ்ச் இன் செய்யுங்கள்.'),
  shiftWord: e('Shift', 'शिफ़्ट', 'ಶಿಫ್ಟ್', 'ஷிஃப்ட்'),
  shiftStarts: e('{shift} starts at {time}', '{shift} शुरू: {time}', '{shift} ಶುರು: {time}', '{shift} தொடக்கம்: {time}'),
  shiftStarted: e('{shift} started at {time}', '{shift} शुरू हो चुकी: {time}', '{shift} ಶುರುವಾಗಿದೆ: {time}', '{shift} தொடங்கிவிட்டது: {time}'),
  shiftEnds: e(', ends {time}', ', ख़त्म: {time}', ', ಮುಗಿಯುವುದು: {time}', ', முடிவு: {time}'),
  noLocation: e('The owner hasn’t set the shop location yet, so punching is off. Ask them to open Settings.',
    'मालिक ने अभी दुकान की लोकेशन नहीं डाली है, इसलिए पंच बंद है। उनसे Settings खोलने को कहें।',
    'ಮಾಲೀಕರು ಇನ್ನೂ ಅಂಗಡಿಯ ಸ್ಥಳ ಹಾಕಿಲ್ಲ, ಹಾಗಾಗಿ ಪಂಚ್ ಮಾಡಲು ಆಗುವುದಿಲ್ಲ. Settings ತೆರೆಯಲು ಅವರಿಗೆ ಹೇಳಿ.',
    'உரிமையாளர் இன்னும் கடையின் இடத்தை அமைக்கவில்லை, அதனால் பஞ்ச் செய்ய முடியாது. Settings-ஐத் திறக்கச் சொல்லுங்கள்.'),
  punchedFrom: e('Punched in {m} m from the shop', 'दुकान से {m} मी. दूर पंच इन किया', 'ಅಂಗಡಿಯಿಂದ {m} ಮೀ. ದೂರದಲ್ಲಿ ಪಂಚ್ ಇನ್', 'கடையிலிருந்து {m} மீ. தொலைவில் பஞ்ச் இன்'),
  punchWithin: e('Punch within {m} m of the shop', 'दुकान से {m} मी. के अंदर पंच करें', 'ಅಂಗಡಿಯಿಂದ {m} ಮೀ. ಒಳಗೆ ಪಂಚ್ ಮಾಡಿ', 'கடையிலிருந்து {m} மீ.க்குள் பஞ்ச் செய்யுங்கள்'),
  locationNote: e('Location is checked only when you tap. It is never tracked after.',
    'लोकेशन सिर्फ़ टैप करते समय देखी जाती है। उसके बाद कभी ट्रैक नहीं होती।',
    'ನೀವು ಒತ್ತಿದಾಗ ಮಾತ್ರ ಸ್ಥಳ ನೋಡಲಾಗುತ್ತದೆ. ನಂತರ ಎಂದಿಗೂ ಟ್ರ್ಯಾಕ್ ಮಾಡುವುದಿಲ್ಲ.',
    'நீங்கள் தட்டும்போது மட்டுமே இடம் சரிபார்க்கப்படும். அதன் பிறகு ஒருபோதும் கண்காணிக்கப்படாது.'),
  nextHoliday: e('Next holiday', 'अगली छुट्टी', 'ಮುಂದಿನ ರಜೆ', 'அடுத்த விடுமுறை'),
  yourDay: e('Your day', 'आपका दिन', 'ನಿಮ್ಮ ದಿನ', 'உங்கள் நாள்'),
  setByOwner: e('set by owner', 'मालिक ने लगाया', 'ಮಾಲೀಕರು ಹಾಕಿದ್ದು', 'உரிமையாளர் அமைத்தது'),
  nextStep: e('Next', 'अगला', 'ಮುಂದೆ', 'அடுத்து'),
  confirmTitle: e('{action} now?', 'अभी {action}?', 'ಈಗ {action}?', 'இப்போது {action}?'),
  confirmBody: e('This saves the time as {time}. You can’t undo it from your phone; the owner can correct it.',
    'समय {time} दर्ज होगा। फ़ोन से इसे वापस नहीं कर सकते; मालिक इसे ठीक कर सकते हैं।',
    'ಸಮಯ {time} ಎಂದು ದಾಖಲಾಗುತ್ತದೆ. ಫೋನ್‌ನಿಂದ ಇದನ್ನು ರದ್ದು ಮಾಡಲು ಆಗುವುದಿಲ್ಲ; ಮಾಲೀಕರು ಸರಿಪಡಿಸಬಹುದು.',
    'நேரம் {time} எனப் பதிவாகும். போனில் இருந்து இதை மாற்ற முடியாது; உரிமையாளர் சரிசெய்யலாம்.'),
  lateTitle: e('You’re late today', 'आज आप लेट हैं', 'ಇಂದು ನೀವು ತಡವಾಗಿ ಬಂದಿದ್ದೀರಿ', 'இன்று நீங்கள் தாமதம்'),
  lateBody: e('Pick a reason so the owner knows. It shows next to your name.',
    'कारण चुनें ताकि मालिक को पता चले। यह आपके नाम के साथ दिखेगा।',
    'ಮಾಲೀಕರಿಗೆ ತಿಳಿಯಲು ಕಾರಣ ಆಯ್ಕೆಮಾಡಿ. ಅದು ನಿಮ್ಮ ಹೆಸರಿನ ಪಕ್ಕ ಕಾಣುತ್ತದೆ.',
    'உரிமையாளருக்குத் தெரிய ஒரு காரணத்தைத் தேர்ந்தெடுங்கள். அது உங்கள் பெயருக்கு அருகில் தெரியும்.'),
  reasonBus: e('Bus or traffic', 'बस या ट्रैफ़िक', 'ಬಸ್ ಅಥವಾ ಟ್ರಾಫಿಕ್', 'பேருந்து அல்லது டிராஃபிக்'),
  reasonDoctor: e('Doctor', 'डॉक्टर', 'ವೈದ್ಯರು', 'மருத்துவர்'),
  reasonFamily: e('Family', 'परिवार', 'ಕುಟುಂಬ', 'குடும்பம்'),
  reasonRain: e('Rain', 'बारिश', 'ಮಳೆ', 'மழை'),
  orType: e('Or type it', 'या लिखें', 'ಅಥವಾ ಬರೆಯಿರಿ', 'அல்லது எழுதுங்கள்'),

  // My pay
  earnedSoFar: e('Earned so far in {month}', 'अब तक की कमाई ({month})', 'ಇದುವರೆಗಿನ ಗಳಿಕೆ ({month})', 'இதுவரை சம்பாதித்தது ({month})'),
  noSalary: e('The owner hasn’t added your salary yet', 'मालिक ने अभी आपकी तनख़्वाह नहीं डाली है', 'ಮಾಲೀಕರು ಇನ್ನೂ ನಿಮ್ಮ ಸಂಬಳ ಸೇರಿಸಿಲ್ಲ', 'உரிமையாளர் இன்னும் உங்கள் சம்பளத்தைச் சேர்க்கவில்லை'),
  perDay: e('at {amount} a day worked', 'काम के हर दिन {amount}', 'ಕೆಲಸದ ಪ್ರತಿ ದಿನಕ್ಕೆ {amount}', 'வேலை செய்த ஒவ்வொரு நாளுக்கும் {amount}'),
  perHour: e('{hours} at {amount} an hour', '{hours}, {amount} प्रति घंटा', '{hours}, ಗಂಟೆಗೆ {amount}', '{hours}, மணிக்கு {amount}'),
  perMonth: e('of {amount} a month', 'मासिक तनख़्वाह {amount}', 'ತಿಂಗಳ ಸಂಬಳ {amount}', 'மாதச் சம்பளம் {amount}'),
  plusList: e('plus {list}', 'साथ में {list}', 'ಜೊತೆಗೆ {list}', 'கூடுதலாக {list}'),
  present: e('present', 'हाज़िर', 'ಹಾಜರು', 'வருகை'),
  late: e('late', 'लेट', 'ತಡ', 'தாமதம்'),
  leave: e('leave', 'छुट्टी', 'ರಜೆ', 'விடுப்பு'),
  absent: e('absent', 'ग़ैरहाज़िर', 'ಗೈರು', 'வரவில்லை'),
  halfDayOne: e('1 half day this month, paid as half a day.', 'इस महीने 1 आधा दिन, आधे दिन का भुगतान।', 'ಈ ತಿಂಗಳು 1 ಅರ್ಧ ದಿನ, ಅರ್ಧ ದಿನದ ಸಂಬಳ.', 'இந்த மாதம் 1 அரை நாள், அரை நாள் சம்பளமாக.'),
  halfDayMany: e('{n} half days this month, each paid as half a day.', 'इस महीने {n} आधे दिन, हर एक का आधे दिन का भुगतान।', 'ಈ ತಿಂಗಳು {n} ಅರ್ಧ ದಿನಗಳು, ಪ್ರತಿಯೊಂದಕ್ಕೂ ಅರ್ಧ ದಿನದ ಸಂಬಳ.', 'இந்த மாதம் {n} அரை நாட்கள், ஒவ்வொன்றும் அரை நாள் சம்பளமாக.'),
  overtime: e('Overtime this month:', 'इस महीने ओवरटाइम:', 'ಈ ತಿಂಗಳ ಓವರ್‌ಟೈಮ್:', 'இந்த மாத ஓவர்டைம்:'),
  otPaid: e('{amount} on top of your salary.', 'तनख़्वाह के ऊपर {amount}।', 'ಸಂಬಳದ ಮೇಲೆ {amount}.', 'சம்பளத்துக்கு மேல் {amount}.'),
  otUnpaid: e('The owner records it; it isn’t paid extra.', 'मालिक इसे दर्ज करते हैं; इसका अलग भुगतान नहीं होता।', 'ಮಾಲೀಕರು ಇದನ್ನು ದಾಖಲಿಸುತ್ತಾರೆ; ಇದಕ್ಕೆ ಹೆಚ್ಚುವರಿ ಸಂಬಳ ಇಲ್ಲ.', 'உரிமையாளர் இதைப் பதிவு செய்கிறார்; இதற்குக் கூடுதல் சம்பளம் இல்லை.'),
  payslips: e('Payslips', 'पे-स्लिप', 'ಸಂಬಳ ಚೀಟಿಗಳು', 'சம்பளச் சீட்டுகள்'),
  noPayslips: e('Your payslips appear here once the owner sends them.', 'मालिक भेजेंगे तो आपकी पे-स्लिप यहाँ दिखेंगी।', 'ಮಾಲೀಕರು ಕಳುಹಿಸಿದ ನಂತರ ನಿಮ್ಮ ಸಂಬಳ ಚೀಟಿಗಳು ಇಲ್ಲಿ ಕಾಣುತ್ತವೆ.', 'உரிமையாளர் அனுப்பியதும் உங்கள் சம்பளச் சீட்டுகள் இங்கே தெரியும்.'),
  hoursPaid: e('{hours} paid', '{hours} का भुगतान', '{hours} ಸಂಬಳ', '{hours} சம்பளம்'),
  unpaidOne: e('1 unpaid day', '1 दिन बिना वेतन', '1 ಸಂಬಳರಹಿತ ದಿನ', '1 சம்பளமில்லா நாள்'),
  unpaidMany: e('{n} unpaid days', '{n} दिन बिना वेतन', '{n} ಸಂಬಳರಹಿತ ದಿನಗಳು', '{n} சம்பளமில்லா நாட்கள்'),
  fullMonth: e('Full month', 'पूरा महीना', 'ಪೂರ್ಣ ತಿಂಗಳು', 'முழு மாதம்'),
  details: e('Details', 'विवरण', 'ವಿವರ', 'விவரம்'),
  detailsAria: e('See how {month} pay was worked out', '{month} की तनख़्वाह कैसे बनी, देखें', '{month} ಸಂಬಳ ಹೇಗೆ ಲೆಕ್ಕ ಹಾಕಲಾಯಿತು ನೋಡಿ', '{month} சம்பளம் எப்படிக் கணக்கிடப்பட்டது என்று பாருங்கள்'),
  look: e('Look', 'रंग', 'ನೋಟ', 'தோற்றம்'),
  light: e('Light', 'हल्का', 'ತಿಳಿ', 'வெளிர்'),
  dark: e('Dark', 'गहरा', 'ಗಾಢ', 'இருள்'),
  matchPhone: e('Match my phone', 'फ़ोन जैसा', 'ಫೋನ್‌ನಂತೆ', 'போனைப் போல'),
  language: e('Language', 'भाषा', 'ಭಾಷೆ', 'மொழி'),
  draftNote: e('Hindi, Kannada and Tamil are first drafts and have not been checked by a person yet.',
    'हिंदी अनुवाद अभी पहला ड्राफ़्ट है, किसी व्यक्ति ने जाँचा नहीं है। कुछ ग़लत लगे तो मालिक को बताएँ।',
    'ಕನ್ನಡ ಅನುವಾದ ಮೊದಲ ಕರಡು, ಇನ್ನೂ ಯಾರೂ ಪರಿಶೀಲಿಸಿಲ್ಲ. ಏನಾದರೂ ತಪ್ಪು ಕಂಡರೆ ಮಾಲೀಕರಿಗೆ ತಿಳಿಸಿ.',
    'தமிழ் மொழிபெயர்ப்பு முதல் வரைவு, இன்னும் யாரும் சரிபார்க்கவில்லை. ஏதாவது தவறாகத் தெரிந்தால் உரிமையாளரிடம் சொல்லுங்கள்.'),
  signOut: e('Sign out', 'साइन आउट', 'ಸೈನ್ ಔಟ್', 'வெளியேறு'),

  // Payslip sheet
  payslipTitle: e('Payslip · {month}', 'पे-स्लिप · {month}', 'ಸಂಬಳ ಚೀಟಿ · {month}', 'சம்பளச் சீட்டு · {month}'),
  openPdf: e('Open payslip PDF', 'पे-स्लिप PDF खोलें', 'ಸಂಬಳ ಚೀಟಿ PDF ತೆರೆಯಿರಿ', 'சம்பளச் சீட்டு PDF-ஐத் திற'),
  daysPaid: e('{paid} of {working} working days paid', '{working} कामकाजी दिनों में से {paid} का भुगतान', '{working} ಕೆಲಸದ ದಿನಗಳಲ್ಲಿ {paid} ದಿನಕ್ಕೆ ಸಂಬಳ', '{working} வேலை நாட்களில் {paid} நாட்களுக்குச் சம்பளம்'),
  rateDay: e('{amount} a day', '{amount} प्रति दिन', 'ದಿನಕ್ಕೆ {amount}', 'நாளுக்கு {amount}'),
  rateHour: e('{amount} an hour', '{amount} प्रति घंटा', 'ಗಂಟೆಗೆ {amount}', 'மணிக்கு {amount}'),
  rateMonth: e('{amount} a month', '{amount} प्रति माह', 'ತಿಂಗಳಿಗೆ {amount}', 'மாதத்துக்கு {amount}'),
  earned: e('Earned', 'कमाई', 'ಗಳಿಕೆ', 'சம்பாதித்தது'),
  takenOff: e('Taken off', 'कटौती', 'ಕಡಿತ', 'பிடித்தம்'),
  billsBack: e('Bills paid back', 'बिलों की वापसी', 'ಬಿಲ್ ಮರುಪಾವತಿ', 'பில் திருப்பிச் செலுத்தியது'),
  netPay: e('Net pay', 'हाथ में तनख़्वाह', 'ಕೈಗೆ ಬರುವ ಸಂಬಳ', 'கைக்கு வரும் சம்பளம்'),
  employerPays: e('The business also pays {list} for you, on top of this.', 'इसके अलावा मालिक आपके लिए {list} भी भरते हैं।', 'ಇದರ ಜೊತೆಗೆ ಮಾಲೀಕರು ನಿಮಗಾಗಿ {list} ಕೂಡ ಕಟ್ಟುತ್ತಾರೆ.', 'இதற்கு மேல், உரிமையாளர் உங்களுக்காக {list} செலுத்துகிறார்.'),
} satisfies Record<string, Entry>;

export type Key = keyof typeof STRINGS;
export type Vars = Record<string, string | number>;

/** One line in one language; {name} placeholders are filled from vars, and a missing language falls back to English. */
export function translate(lang: Lang, key: Key, vars: Vars = {}): string {
  const entry: Entry = STRINGS[key];
  const text = entry[lang] || entry.en;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** The {placeholders} a line uses, sorted (the test checks every language uses the same ones). */
export const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

export const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);
export const localeOf = (lang: Lang) => LANGS.find((l) => l.id === lang)!.locale;

/** "Thursday, 4 December" in the staff member's language (Intl does the day and month names). */
export const dayNameIn = (lang: Lang, iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' });
/** "December 2026" from "2026-12". */
export const monthNameIn = (lang: Lang, ym: string) =>
  new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString(localeOf(lang), { month: 'long', year: 'numeric' });
/** "December" from "2026-12". */
export const monthOnlyIn = (lang: Lang, ym: string) =>
  new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString(localeOf(lang), { month: 'long' });
