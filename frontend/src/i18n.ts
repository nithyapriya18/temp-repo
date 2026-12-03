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
  shiftEndsNextDay: e(', ends {time} next day', ', ख़त्म: अगले दिन {time}', ', ಮುಗಿಯುವುದು: ಮರುದಿನ {time}', ', முடிவு: மறுநாள் {time}'),
  nightShiftFrom: e('Night shift from {day}', '{day} से रात की शिफ़्ट', '{day} ರಿಂದ ರಾತ್ರಿ ಪಾಳಿ', '{day} முதல் இரவுப் பணி'),
  // A day-shift person still at work after midnight: close yesterday from the phone.
  lateOutTitle: e('Still at work from {day}?', '{day} से अभी भी काम पर हैं?', '{day} ರಿಂದ ಇನ್ನೂ ಕೆಲಸದಲ್ಲಿದ್ದೀರಾ?', '{day} முதல் இன்னும் வேலையில் இருக்கிறீர்களா?'),
  lateOutBody: e('You punched in at {time} and haven’t punched out. Punch out now and it goes on {day}.',
    'आपने {time} पर पंच इन किया था और पंच आउट नहीं किया। अभी पंच आउट करें, यह {day} में जुड़ेगा।',
    'ನೀವು {time} ಕ್ಕೆ ಪಂಚ್ ಇನ್ ಮಾಡಿದ್ದೀರಿ, ಪಂಚ್ ಔಟ್ ಮಾಡಿಲ್ಲ. ಈಗ ಪಂಚ್ ಔಟ್ ಮಾಡಿದರೆ ಅದು {day} ಗೆ ಸೇರುತ್ತದೆ.',
    'நீங்கள் {time} மணிக்கு பஞ்ச் இன் செய்தீர்கள், பஞ்ச் அவுட் செய்யவில்லை. இப்போது பஞ்ச் அவுட் செய்தால் அது {day} கணக்கில் சேரும்.'),
  lateOutButton: e('Punch out for {day}', '{day} के लिए पंच आउट', '{day} ಗೆ ಪಂಚ್ ಔಟ್', '{day} க்கு பஞ்ச் அவுட்'),
  // After that Out: today's timeline is empty, so say where the Out went.
  lateOutSaved: e('Out at {time} saved for {day}', '{time} का पंच आउट {day} में दर्ज हुआ', '{time} ರ ಪಂಚ್ ಔಟ್ {day} ಗೆ ಉಳಿಸಲಾಗಿದೆ', '{time} பஞ்ச் அவுட் {day} கணக்கில் சேமிக்கப்பட்டது'),
  lateOutSavedBody: e('In at {timeIn}, Out at {time}. Those hours go on {day}.', '{timeIn} पर इन, {time} पर आउट। ये घंटे {day} में जुड़ेंगे।',
    '{timeIn} ಕ್ಕೆ ಇನ್, {time} ಕ್ಕೆ ಔಟ್. ಈ ಗಂಟೆಗಳು {day} ಗೆ ಸೇರುತ್ತವೆ.', '{timeIn} இன், {time} அவுட். இந்த மணிநேரங்கள் {day} கணக்கில் சேரும்.'),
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

  // Sign in and first password (the sign-in screen follows the language picked on this phone; owner sign-up stays English)
  signInTitle: e('Sign in', 'साइन इन करें', 'ಸೈನ್ ಇನ್', 'உள்நுழை'),
  signInLead: e('Staff and owners sign in with their mobile number.',
    'स्टाफ़ और मालिक अपने मोबाइल नंबर से साइन इन करते हैं।',
    'ಸಿಬ್ಬಂದಿ ಮತ್ತು ಮಾಲೀಕರು ತಮ್ಮ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯಿಂದ ಸೈನ್ ಇನ್ ಮಾಡುತ್ತಾರೆ.',
    'ஊழியர்களும் உரிமையாளர்களும் தங்கள் மொபைல் எண்ணுடன் உள்நுழைகிறார்கள்.'),
  mobileLabel: e('Mobile number', 'मोबाइल नंबर', 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ', 'மொபைல் எண்'),
  passwordLabel: e('Password', 'पासवर्ड', 'ಪಾಸ್‌ವರ್ಡ್', 'கடவுச்சொல்'),
  oneMoment: e('One moment…', 'एक पल…', 'ಒಂದು ಕ್ಷಣ…', 'ஒரு நொடி…'),
  ownerStart: e('I own a business and want to start', 'व्यवसाय के मालिक हैं? यहाँ से शुरू करें', 'ವ್ಯಾಪಾರದ ಮಾಲೀಕರೇ? ಇಲ್ಲಿ ಪ್ರಾರಂಭಿಸಿ', 'தொழில் உரிமையாளரா? இங்கே தொடங்குங்கள்'),
  signedOutNote: e('You were signed out on this phone. Sign in again to carry on.',
    'इस फ़ोन पर आप साइन आउट हो गए थे। आगे बढ़ने के लिए फिर से साइन इन करें।',
    'ಈ ಫೋನ್‌ನಲ್ಲಿ ನೀವು ಸೈನ್ ಔಟ್ ಆಗಿದ್ದೀರಿ. ಮುಂದುವರಿಯಲು ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
    'இந்த போனில் நீங்கள் வெளியேற்றப்பட்டீர்கள். தொடர மீண்டும் உள்நுழையுங்கள்.'),
  choosePwTitle: e('Hello {name}, choose your password', 'नमस्ते {name}, अपना पासवर्ड चुनें', 'ನಮಸ್ಕಾರ {name}, ನಿಮ್ಮ ಪಾಸ್‌ವರ್ಡ್ ಆರಿಸಿ', 'வணக்கம் {name}, உங்கள் கடவுச்சொல்லைத் தேர்ந்தெடுங்கள்'),
  choosePwLead: e('The one the owner gave you works only once. Pick your own; nobody else can see it, not even the owner.',
    'मालिक ने जो पासवर्ड दिया वह सिर्फ़ एक बार चलता है। अपना पासवर्ड चुनें; इसे कोई और नहीं देख सकता, मालिक भी नहीं।',
    'ಮಾಲೀಕರು ಕೊಟ್ಟ ಪಾಸ್‌ವರ್ಡ್ ಒಂದೇ ಬಾರಿ ಕೆಲಸ ಮಾಡುತ್ತದೆ. ನಿಮ್ಮದೇ ಆರಿಸಿ; ಅದನ್ನು ಬೇರೆ ಯಾರೂ ನೋಡಲಾರರು, ಮಾಲೀಕರೂ ಸಹ.',
    'உரிமையாளர் கொடுத்த கடவுச்சொல் ஒரு முறை மட்டுமே வேலை செய்யும். உங்களுடையதைத் தேர்ந்தெடுங்கள்; அதை வேறு யாரும் பார்க்க முடியாது, உரிமையாளரும் கூட.'),
  newPwLabel: e('New password (8 or more characters)', 'नया पासवर्ड (8 या ज़्यादा अक्षर)', 'ಹೊಸ ಪಾಸ್‌ವರ್ಡ್ (8 ಅಥವಾ ಹೆಚ್ಚು ಅಕ್ಷರಗಳು)', 'புதிய கடவுச்சொல் (8 அல்லது அதற்கு மேற்பட்ட எழுத்துகள்)'),
  saveContinue: e('Save and continue', 'सेव करें और आगे बढ़ें', 'ಉಳಿಸಿ ಮುಂದುವರಿಯಿರಿ', 'சேமித்துத் தொடருங்கள்'),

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

  // Shared words on the leave, advance and bill sections
  from: e('From', 'से', 'ಇಂದ', 'முதல்'),
  to: e('To', 'तक', 'ವರೆಗೆ', 'வரை'),
  rangeTo: e('{a} to {b}', '{a} से {b}', '{a} ರಿಂದ {b}', '{a} முதல் {b}'),
  halfADay: e('half a day', 'आधा दिन', 'ಅರ್ಧ ದಿನ', 'அரை நாள்'),
  oneDay: e('1 day', '1 दिन', '1 ದಿನ', '1 நாள்'),
  nDays: e('{n} days', '{n} दिन', '{n} ದಿನಗಳು', '{n} நாட்கள்'),
  sending: e('Sending…', 'भेज रहे हैं…', 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…', 'அனுப்புகிறது…'),
  sendToOwner: e('Send to owner', 'मालिक को भेजें', 'ಮಾಲೀಕರಿಗೆ ಕಳುಹಿಸಿ', 'உரிமையாளருக்கு அனுப்பு'),
  whatFor: e('What is it for?', 'किसलिए?', 'ಯಾವುದಕ್ಕಾಗಿ?', 'எதற்காக?'),
  ownerNote: e('Owner’s note: {note}', 'मालिक का नोट: {note}', 'ಮಾಲೀಕರ ಟಿಪ್ಪಣಿ: {note}', 'உரிமையாளர் குறிப்பு: {note}'),
  stWaiting: e('Waiting', 'इंतज़ार में', 'ಕಾಯುತ್ತಿದೆ', 'காத்திருக்கிறது'),
  stApproved: e('Approved', 'मंज़ूर', 'ಮಂಜೂರಾಗಿದೆ', 'அனுமதிக்கப்பட்டது'),
  stTurnedDown: e('Turned down', 'नामंज़ूर', 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ', 'நிராகரிக்கப்பட்டது'),
  stCancelled: e('Cancelled', 'रद्द', 'ರದ್ದಾಗಿದೆ', 'ரத்து செய்யப்பட்டது'),
  turnedDownNote: e('Turned down: {note}', 'नामंज़ूर: {note}', 'ತಿರಸ್ಕರಿಸಲಾಗಿದೆ: {note}', 'நிராகரிக்கப்பட்டது: {note}'),

  // Leave (My pay)
  leaveH: e('Leave', 'छुट्टी', 'ರಜೆ', 'விடுப்பு'),
  leaveLeft: e('{year}: what you have left', '{year}: आपकी बची छुट्टियाँ', '{year}: ನಿಮಗೆ ಉಳಿದಿರುವ ರಜೆ', '{year}: உங்களுக்கு மீதமுள்ள விடுப்பு'),
  askLeave: e('Ask for leave', 'छुट्टी माँगें', 'ರಜೆ ಕೇಳಿ', 'விடுப்பு கேளுங்கள்'),
  typeLeave: e('{type} leave', '{type} छुट्टी', '{type} ರಜೆ', '{type} விடுப்பு'),
  balLeft: e('{name} left of {n}', '{name}: {n} में से बची', '{name}: {n} ರಲ್ಲಿ ಉಳಿದಿದೆ', '{name}: {n}-இல் மீதம்'),
  balTaken: e('{name} taken', '{name}: ली गई', '{name}: ತೆಗೆದುಕೊಂಡಿದ್ದು', '{name}: எடுத்தது'),
  leaveType: e('Leave type', 'छुट्टी का प्रकार', 'ರಜೆಯ ಬಗೆ', 'விடுப்பு வகை'),
  fullOrHalf: e('Full or half day', 'पूरा या आधा दिन', 'ಪೂರ್ಣ ಅಥವಾ ಅರ್ಧ ದಿನ', 'முழு அல்லது அரை நாள்'),
  fullDay: e('Full day', 'पूरा दिन', 'ಪೂರ್ಣ ದಿನ', 'முழு நாள்'),
  halfDay: e('Half day', 'आधा दिन', 'ಅರ್ಧ ದಿನ', 'அரை நாள்'),
  why: e('Why?', 'क्यों?', 'ಏಕೆ?', 'ஏன்?'),
  leaveReasonPh: e('Fever, family function, travel…', 'बुख़ार, पारिवारिक समारोह, यात्रा…', 'ಜ್ವರ, ಕುಟುಂಬದ ಸಮಾರಂಭ, ಪ್ರಯಾಣ…', 'காய்ச்சல், குடும்ப விழா, பயணம்…'),
  hintUnpaid: e('{days} of unpaid leave: this comes off salary.', '{days} बिना वेतन छुट्टी: यह तनख़्वाह से कटेगी।', '{days} ಸಂಬಳರಹಿತ ರಜೆ: ಇದು ಸಂಬಳದಿಂದ ಕಡಿತವಾಗುತ್ತದೆ.', '{days} சம்பளமில்லா விடுப்பு: இது சம்பளத்தில் பிடிக்கப்படும்.'),
  hintPaid: e('{days}, paid. {left} {name} left after this.', '{days}, वेतन सहित। इसके बाद {name} की {left} बचेंगी।', '{days}, ಸಂಬಳ ಸಹಿತ. ಇದರ ನಂತರ {name} {left} ಉಳಿಯುತ್ತದೆ.', '{days}, சம்பளத்துடன். இதற்குப் பிறகு {name} {left} மீதம்.'),
  hintSplit: e('{days}: {free} paid, {unpaid} unpaid (only {free} {name} left this year).',
    '{days}: {free} वेतन सहित, {unpaid} बिना वेतन (इस साल {name} की सिर्फ़ {free} बची हैं)।',
    '{days}: {free} ಸಂಬಳ ಸಹಿತ, {unpaid} ಸಂಬಳರಹಿತ (ಈ ವರ್ಷ {name} ಕೇವಲ {free} ಉಳಿದಿದೆ).',
    '{days}: {free} சம்பளத்துடன், {unpaid} சம்பளமில்லாமல் (இந்த ஆண்டு {name} {free} மட்டுமே மீதம்).'),
  allWeeklyOff: e('Those days are all your weekly off.', 'ये सभी दिन आपकी साप्ताहिक छुट्टी हैं।', 'ಈ ಎಲ್ಲಾ ದಿನಗಳು ನಿಮ್ಮ ವಾರದ ರಜೆ.', 'இந்த நாட்கள் அனைத்தும் உங்கள் வார விடுமுறை.'),
  recordedByOwner: e('recorded by the owner', 'मालिक ने दर्ज की', 'ಮಾಲೀಕರು ದಾಖಲಿಸಿದ್ದು', 'உரிமையாளர் பதிவு செய்தது'),
  takeBackRequest: e('Take back my request', 'मेरी अर्ज़ी वापस लें', 'ನನ್ನ ಮನವಿ ಹಿಂಪಡೆಯಿರಿ', 'என் கோரிக்கையைத் திரும்பப் பெறு'),
  cancelLeave: e('Cancel this leave', 'यह छुट्टी रद्द करें', 'ಈ ರಜೆ ರದ್ದು ಮಾಡಿ', 'இந்த விடுப்பை ரத்து செய்'),

  // Advances (My pay)
  advancesH: e('Advances', 'एडवांस', 'ಮುಂಗಡ', 'முன்பணம்'),
  advance: e('Advance', 'एडवांस', 'ಮುಂಗಡ', 'முன்பணம்'),
  youOwe: e('You owe {amount}', 'आप पर {amount} बाकी', 'ನೀವು {amount} ಬಾಕಿ ಕೊಡಬೇಕು', 'நீங்கள் {amount} திருப்பித் தர வேண்டும்'),
  comesOff: e('{amount} comes off {month} salary', '{month} की तनख़्वाह से {amount} कटेंगे', '{month} ಸಂಬಳದಿಂದ {amount} ಕಡಿತ', '{month} சம்பளத்தில் {amount} பிடிக்கப்படும்'),
  oweNothing: e('You owe nothing', 'आप पर कुछ बाकी नहीं', 'ನೀವು ಏನೂ ಬಾಕಿ ಕೊಡಬೇಕಿಲ್ಲ', 'நீங்கள் எதுவும் தர வேண்டியதில்லை'),
  ask: e('Ask', 'माँगें', 'ಕೇಳಿ', 'கேள்'),
  asked: e('Asked', 'माँगा', 'ಕೇಳಲಾಗಿದೆ', 'கேட்டாகிவிட்டது'),
  askedFor: e('Asked for {amount}', '{amount} माँगे', '{amount} ಕೇಳಲಾಗಿದೆ', '{amount} கேட்கப்பட்டது'),
  given: e('{amount} given', '{amount} दिए गए', '{amount} ಕೊಡಲಾಗಿದೆ', '{amount} கொடுக்கப்பட்டது'),
  givenOn: e('{amount} given on {date}', '{date} को {amount} दिए गए', '{date} ರಂದು {amount} ಕೊಡಲಾಗಿದೆ', '{date} அன்று {amount} கொடுக்கப்பட்டது'),
  advLeft: e('left', 'बाकी', 'ಬಾಕಿ', 'மீதம்'),
  advWaiting: e('waiting', 'इंतज़ार में', 'ಕಾಯುತ್ತಿದೆ', 'காத்திருக்கிறது'),
  advRepaid: e('repaid', 'चुका दिया', 'ತೀರಿಸಲಾಗಿದೆ', 'திருப்பிச் செலுத்தப்பட்டது'),
  advNotGiven: e('not given', 'नहीं दिया', 'ಕೊಡಲಿಲ್ಲ', 'கொடுக்கப்படவில்லை'),
  wouldRepay: e('Would repay {amount} a month', 'हर महीने {amount} चुकाएँगे', 'ತಿಂಗಳಿಗೆ {amount} ತೀರಿಸುವಿರಿ', 'மாதம் {amount} திருப்பிச் செலுத்துவீர்கள்'),
  fullyRepaid: e('Fully repaid', 'पूरा चुका दिया', 'ಪೂರ್ತಿ ತೀರಿಸಲಾಗಿದೆ', 'முழுவதும் திருப்பிச் செலுத்தப்பட்டது'),
  fullyRepaidIn: e('Fully repaid in {month}', '{month} में पूरा चुका दिया', '{month} ರಲ್ಲಿ ಪೂರ್ತಿ ತೀರಿಸಲಾಗಿದೆ', '{month}-இல் முழுவதும் திருப்பிச் செலுத்தப்பட்டது'),
  planFrom: e('{amount} a month from {month}', '{month} से हर महीने {amount}', '{month} ರಿಂದ ತಿಂಗಳಿಗೆ {amount}', '{month} முதல் மாதம் {amount}'),
  planLast: e(' · last in {month}', ' · आख़िरी किस्त {month} में', ' · ಕೊನೆಯ ಕಂತು {month} ರಲ್ಲಿ', ' · கடைசித் தவணை {month}-இல்'),
  pctRepaid: e('{pct}% repaid', '{pct}% चुकाया', '{pct}% ತೀರಿಸಲಾಗಿದೆ', '{pct}% திருப்பிச் செலுத்தப்பட்டது'),
  schedTaken: e('Taken', 'कटा', 'ಕಡಿತವಾಗಿದೆ', 'பிடிக்கப்பட்டது'),
  schedDue: e('Due', 'बाकी', 'ಬಾಕಿ', 'நிலுவை'),
  waitingAnswer: e('Waiting for the owner to answer.', 'मालिक के जवाब का इंतज़ार है।', 'ಮಾಲೀಕರ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ.', 'உரிமையாளரின் பதிலுக்காகக் காத்திருக்கிறது.'),
  paidBack: e('Paid back', 'चुकाया', 'ತೀರಿಸಿದ್ದು', 'திருப்பிச் செலுத்தியது'),
  leftLabel: e('Left', 'बाकी', 'ಬಾಕಿ', 'மீதம்'),
  askAdvance: e('Ask for an advance', 'एडवांस माँगें', 'ಮುಂಗಡ ಕೇಳಿ', 'முன்பணம் கேளுங்கள்'),
  howMuch: e('How much do you need? (₹)', 'कितने चाहिए? (₹)', 'ಎಷ್ಟು ಬೇಕು? (₹)', 'எவ்வளவு வேண்டும்? (₹)'),
  payBackMonthly: e('Pay back each month (₹)', 'हर महीने कितना चुकाएँगे (₹)', 'ಪ್ರತಿ ತಿಂಗಳು ತೀರಿಸುವುದು (₹)', 'ஒவ்வொரு மாதமும் திருப்பிச் செலுத்துவது (₹)'),
  paybackOne: e('Paid back in 1 month, from your salary. The owner can change the plan when they say yes.',
    '1 महीने में तनख़्वाह से चुकेगा। हाँ कहते समय मालिक योजना बदल सकते हैं।',
    '1 ತಿಂಗಳಲ್ಲಿ ಸಂಬಳದಿಂದ ತೀರುತ್ತದೆ. ಒಪ್ಪುವಾಗ ಮಾಲೀಕರು ಯೋಜನೆ ಬದಲಿಸಬಹುದು.',
    '1 மாதத்தில் சம்பளத்திலிருந்து திருப்பிச் செலுத்தப்படும். ஒப்புக்கொள்ளும்போது உரிமையாளர் திட்டத்தை மாற்றலாம்.'),
  paybackMany: e('Paid back over {n} months, from your salary. The owner can change the plan when they say yes.',
    '{n} महीनों में तनख़्वाह से चुकेगा। हाँ कहते समय मालिक योजना बदल सकते हैं।',
    '{n} ತಿಂಗಳಲ್ಲಿ ಸಂಬಳದಿಂದ ತೀರುತ್ತದೆ. ಒಪ್ಪುವಾಗ ಮಾಲೀಕರು ಯೋಜನೆ ಬದಲಿಸಬಹುದು.',
    '{n} மாதங்களில் சம்பளத்திலிருந்து திருப்பிச் செலுத்தப்படும். ஒப்புக்கொள்ளும்போது உரிமையாளர் திட்டத்தை மாற்றலாம்.'),

  // Bills / expense claims (My pay)
  billsH: e('Bills I paid', 'मेरे भरे बिल', 'ನಾನು ಕಟ್ಟಿದ ಬಿಲ್‌ಗಳು', 'நான் செலுத்திய பில்கள்'),
  billsComing: e('{amount} comes with your salary', '{amount} तनख़्वाह के साथ मिलेंगे', '{amount} ಸಂಬಳದ ಜೊತೆ ಬರುತ್ತದೆ', '{amount} சம்பளத்துடன் வரும்'),
  billsWaiting: e('{amount} waiting', '{amount} इंतज़ार में', '{amount} ಕಾಯುತ್ತಿದೆ', '{amount} காத்திருக்கிறது'),
  billsEmpty: e('Paid for something for the shop? Send the bill.', 'दुकान के लिए कुछ ख़रीदा? बिल भेजें।', 'ಅಂಗಡಿಗಾಗಿ ಏನಾದರೂ ಖರೀದಿಸಿದಿರಾ? ಬಿಲ್ ಕಳುಹಿಸಿ.', 'கடைக்காக ஏதாவது வாங்கினீர்களா? பில்லை அனுப்புங்கள்.'),
  addBill: e('Add bill', 'बिल जोड़ें', 'ಬಿಲ್ ಸೇರಿಸಿ', 'பில் சேர்'),
  addABill: e('Add a bill', 'बिल जोड़ें', 'ಬಿಲ್ ಸೇರಿಸಿ', 'பில் சேர்க்கவும்'),
  clWaiting: e('Waiting for the owner', 'मालिक के जवाब का इंतज़ार', 'ಮಾಲೀಕರಿಗಾಗಿ ಕಾಯುತ್ತಿದೆ', 'உரிமையாளருக்காகக் காத்திருக்கிறது'),
  clCash: e('Paid in cash', 'नक़द दिया गया', 'ನಗದು ಕೊಡಲಾಗಿದೆ', 'பணமாகக் கொடுக்கப்பட்டது'),
  clPaidWith: e('Paid with {month} salary', '{month} की तनख़्वाह के साथ दिया गया', '{month} ಸಂಬಳದ ಜೊತೆ ಕೊಡಲಾಗಿದೆ', '{month} சம்பளத்துடன் கொடுக்கப்பட்டது'),
  clPaidSalary: e('Paid with salary', 'तनख़्वाह के साथ दिया गया', 'ಸಂಬಳದ ಜೊತೆ ಕೊಡಲಾಗಿದೆ', 'சம்பளத்துடன் கொடுக்கப்பட்டது'),
  clComesWith: e('Comes with {month} salary', '{month} की तनख़्वाह के साथ आएगा', '{month} ಸಂಬಳದ ಜೊತೆ ಬರುತ್ತದೆ', '{month} சம்பளத்துடன் வரும்'),
  clComesNext: e('Comes with the next salary', 'अगली तनख़्वाह के साथ आएगा', 'ಮುಂದಿನ ಸಂಬಳದ ಜೊತೆ ಬರುತ್ತದೆ', 'அடுத்த சம்பளத்துடன் வரும்'),
  noPhotoShort: e('no bill photo', 'बिल की फ़ोटो नहीं', 'ಬಿಲ್ ಫೋಟೋ ಇಲ್ಲ', 'பில் புகைப்படம் இல்லை'),
  noPhotoSent: e('No bill photo was sent with this claim.', 'इस बिल के साथ फ़ोटो नहीं भेजी गई।', 'ಈ ಬಿಲ್ ಜೊತೆ ಫೋಟೋ ಕಳುಹಿಸಿಲ್ಲ.', 'இந்த பில்லுடன் புகைப்படம் அனுப்பப்படவில்லை.'),
  openPhoto: e('Open the bill photo full size', 'बिल की फ़ोटो बड़ी करके खोलें', 'ಬಿಲ್ ಫೋಟೋ ದೊಡ್ಡದಾಗಿ ತೆರೆಯಿರಿ', 'பில் புகைப்படத்தைப் பெரிதாகத் திற'),
  billAlt: e('Bill for {what}, {amount}', '{what} का बिल, {amount}', '{what} ಬಿಲ್, {amount}', '{what} பில், {amount}'),
  takeItBack: e('Take it back', 'वापस लें', 'ಹಿಂಪಡೆಯಿರಿ', 'திரும்பப் பெறு'),
  amountRs: e('Amount (₹)', 'रक़म (₹)', 'ಮೊತ್ತ (₹)', 'தொகை (₹)'),
  billDate: e('Date on the bill', 'बिल की तारीख़', 'ಬಿಲ್‌ನ ದಿನಾಂಕ', 'பில்லில் உள்ள தேதி'),
  billNotePh: e('Petrol for deliveries', 'डिलीवरी के लिए पेट्रोल', 'ಡೆಲಿವರಿಗೆ ಪೆಟ್ರೋಲ್', 'டெலிவரிக்கு பெட்ரோல்'),
  retakePhoto: e('Take the photo again', 'फ़ोटो फिर से लें', 'ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ', 'மீண்டும் புகைப்படம் எடு'),
  takePhoto: e('Take a photo of the bill', 'बिल की फ़ोटो लें', 'ಬಿಲ್‌ನ ಫೋಟೋ ತೆಗೆಯಿರಿ', 'பில்லைப் புகைப்படம் எடு'),
  yourPhoto: e('Your bill photo', 'आपके बिल की फ़ोटो', 'ನಿಮ್ಮ ಬಿಲ್ ಫೋಟೋ', 'உங்கள் பில் புகைப்படம்'),
  noBillOk: e('No bill (an auto ride)? You can still send it; the owner decides.',
    'बिल नहीं है (जैसे ऑटो का किराया)? फिर भी भेज सकते हैं; मालिक तय करेंगे।',
    'ಬಿಲ್ ಇಲ್ಲವೇ (ಆಟೋ ಪ್ರಯಾಣದಂತೆ)? ಆದರೂ ಕಳುಹಿಸಬಹುದು; ಮಾಲೀಕರು ನಿರ್ಧರಿಸುತ್ತಾರೆ.',
    'பில் இல்லையா (ஆட்டோ பயணம் போல)? இருந்தாலும் அனுப்பலாம்; உரிமையாளர் முடிவு செய்வார்.'),
  billsRule: e('Bills from the last {n} days. Once approved, the money comes with your salary.',
    'पिछले {n} दिनों के बिल। मंज़ूर होने पर पैसे तनख़्वाह के साथ मिलेंगे।',
    'ಕಳೆದ {n} ದಿನಗಳ ಬಿಲ್‌ಗಳು. ಮಂಜೂರಾದ ನಂತರ ಹಣ ಸಂಬಳದ ಜೊತೆ ಬರುತ್ತದೆ.',
    'கடந்த {n} நாட்களின் பில்கள். அனுமதிக்கப்பட்டதும் பணம் சம்பளத்துடன் வரும்.'),
  notAPhoto: e('That file isn’t a photo. Take a photo of the bill.', 'यह फ़ाइल फ़ोटो नहीं है। बिल की फ़ोटो लें।', 'ಈ ಫೈಲ್ ಫೋಟೋ ಅಲ್ಲ. ಬಿಲ್‌ನ ಫೋಟೋ ತೆಗೆಯಿರಿ.', 'இந்தக் கோப்பு புகைப்படம் அல்ல. பில்லைப் புகைப்படம் எடுங்கள்.'),
  catTravel: e('Travel', 'यात्रा', 'ಪ್ರಯಾಣ', 'பயணம்'),
  catFuel: e('Fuel', 'ईंधन', 'ಇಂಧನ', 'எரிபொருள்'),
  catFood: e('Food', 'खाना', 'ಊಟ', 'உணவு'),
  catSupplies: e('Supplies', 'सामान', 'ಸಾಮಗ್ರಿ', 'பொருட்கள்'),
  catPhone: e('Phone', 'फ़ोन', 'ಫೋನ್', 'போன்'),
  catOther: e('Other', 'अन्य', 'ಇತರೆ', 'மற்றவை'),

  // Messages the server answers with (backend/src/lib/messages.ts). The English line must stay word for word the server's
  // template (a test checks it). {dates} and {month} arrive as ISO dates and are shown in the person's language.
  err_badLogin: e('That mobile number and password don’t match. Ask the owner to reset your password if you’ve forgotten it.',
    'यह मोबाइल नंबर और पासवर्ड मेल नहीं खाते। पासवर्ड भूल गए हों तो मालिक से उसे रीसेट करने को कहें।',
    'ಈ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ಹೊಂದುತ್ತಿಲ್ಲ. ಪಾಸ್‌ವರ್ಡ್ ಮರೆತಿದ್ದರೆ ಮಾಲೀಕರಿಗೆ ಅದನ್ನು ಮರುಹೊಂದಿಸಲು ಹೇಳಿ.',
    'இந்த மொபைல் எண்ணும் கடவுச்சொல்லும் பொருந்தவில்லை. கடவுச்சொல் மறந்துவிட்டால், அதை மீட்டமைக்க உரிமையாளரிடம் கேளுங்கள்.'),
  err_tooManyTries: e('Too many tries. Wait 15 minutes and try again.',
    'बहुत बार कोशिश हो गई। 15 मिनट रुकें और फिर से कोशिश करें।',
    'ತುಂಬಾ ಬಾರಿ ಪ್ರಯತ್ನಿಸಲಾಗಿದೆ. 15 ನಿಮಿಷ ಕಾಯಿರಿ, ನಂತರ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    'பல முறை முயன்றுவிட்டீர்கள். 15 நிமிடம் காத்திருந்து மீண்டும் முயலுங்கள்.'),
  err_passwordShort: e('Use at least 8 characters.',
    'कम से कम 8 अक्षर रखें।',
    'ಕನಿಷ್ಠ 8 ಅಕ್ಷರಗಳನ್ನು ಬಳಸಿ.',
    'குறைந்தது 8 எழுத்துகள் பயன்படுத்துங்கள்.'),
  err_signInAgain: e('Please sign in again.',
    'कृपया फिर से साइन इन करें।',
    'ದಯವಿಟ್ಟು ಮತ್ತೆ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
    'மீண்டும் உள்நுழையுங்கள்.'),
  err_choosePasswordFirst: e('Choose your own password first.',
    'पहले अपना पासवर्ड चुनें।',
    'ಮೊದಲು ನಿಮ್ಮ ಸ್ವಂತ ಪಾಸ್‌ವರ್ಡ್ ಆರಿಸಿ.',
    'முதலில் உங்கள் சொந்தக் கடவுச்சொல்லைத் தேர்ந்தெடுங்கள்.'),
  err_noLocation: e('Your phone didn’t share a location. Allow location for this site and try again.',
    'आपके फ़ोन ने लोकेशन नहीं भेजी। इस साइट के लिए लोकेशन चालू करें और फिर से कोशिश करें।',
    'ನಿಮ್ಮ ಫೋನ್ ಸ್ಥಳವನ್ನು ಕಳುಹಿಸಲಿಲ್ಲ. ಈ ಸೈಟ್‌ಗೆ ಸ್ಥಳ ಅನುಮತಿ ನೀಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    'உங்கள் போன் இருப்பிடத்தை அனுப்பவில்லை. இந்தத் தளத்துக்கு இருப்பிட அனுமதி கொடுத்து மீண்டும் முயலுங்கள்.'),
  err_noShopLocation: e('The owner hasn’t set the shop location yet. Ask them to open Settings and set it.',
    'मालिक ने अभी दुकान की लोकेशन सेट नहीं की है। उनसे सेटिंग्स खोलकर सेट करने को कहें।',
    'ಮಾಲೀಕರು ಇನ್ನೂ ಅಂಗಡಿಯ ಸ್ಥಳವನ್ನು ಹೊಂದಿಸಿಲ್ಲ. ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆದು ಹೊಂದಿಸಲು ಅವರಿಗೆ ಹೇಳಿ.',
    'உரிமையாளர் இன்னும் கடையின் இருப்பிடத்தை அமைக்கவில்லை. அமைப்புகளைத் திறந்து அமைக்கச் சொல்லுங்கள்.'),
  err_stepDone: e('That step is already done. Pull down to refresh.',
    'यह क़दम पहले ही हो चुका है। रिफ़्रेश करने के लिए नीचे खींचें।',
    'ಈ ಹಂತ ಈಗಾಗಲೇ ಆಗಿದೆ. ರಿಫ್ರೆಶ್ ಮಾಡಲು ಕೆಳಗೆ ಎಳೆಯಿರಿ.',
    'இந்தப் படி ஏற்கனவே முடிந்தது. புதுப்பிக்கக் கீழே இழுங்கள்.'),
  err_lateOutClosed: e('Yesterday can’t be closed from the phone now. Ask the owner to add your Out time.',
    'कल का दिन अब फ़ोन से बंद नहीं हो सकता। मालिक से अपना आउट टाइम जोड़ने को कहें।',
    'ನಿನ್ನೆಯ ದಿನವನ್ನು ಈಗ ಫೋನ್‌ನಿಂದ ಮುಚ್ಚಲು ಆಗುವುದಿಲ್ಲ. ನಿಮ್ಮ ಔಟ್ ಸಮಯ ಸೇರಿಸಲು ಮಾಲೀಕರಿಗೆ ಹೇಳಿ.',
    'நேற்றைய நாளை இப்போது போனில் முடிக்க முடியாது. உங்கள் அவுட் நேரத்தைச் சேர்க்க உரிமையாளரிடம் சொல்லுங்கள்.'),
  err_tooRough: e('Your phone’s location is too rough right now. Step near a window or outside, wait a few seconds and tap again.',
    'अभी आपके फ़ोन की लोकेशन साफ़ नहीं है। खिड़की के पास या बाहर जाएँ, कुछ सेकंड रुकें और फिर दबाएँ।',
    'ಈಗ ನಿಮ್ಮ ಫೋನ್‌ನ ಸ್ಥಳ ಸರಿಯಾಗಿ ಸಿಗುತ್ತಿಲ್ಲ. ಕಿಟಕಿಯ ಬಳಿ ಅಥವಾ ಹೊರಗೆ ಹೋಗಿ, ಕೆಲವು ಸೆಕೆಂಡು ಕಾದು ಮತ್ತೆ ಒತ್ತಿ.',
    'இப்போது உங்கள் போனின் இருப்பிடம் துல்லியமாக இல்லை. ஜன்னல் அருகே அல்லது வெளியே சென்று, சில வினாடிகள் காத்திருந்து மீண்டும் தட்டுங்கள்.'),
  err_outside: e('You’re {distance} m from the shop. You can punch within {radius} m.',
    'आप दुकान से {distance} मी. दूर हैं। आप {radius} मी. के अंदर पंच कर सकते हैं।',
    'ನೀವು ಅಂಗಡಿಯಿಂದ {distance} ಮೀ. ದೂರದಲ್ಲಿದ್ದೀರಿ. {radius} ಮೀ. ಒಳಗೆ ಪಂಚ್ ಮಾಡಬಹುದು.',
    'நீங்கள் கடையிலிருந்து {distance} மீ. தொலைவில் இருக்கிறீர்கள். {radius} மீ.க்குள் பஞ்ச் செய்யலாம்.'),
  err_lateNeedReason: e('You’re late today. Pick or type a reason so the owner knows.',
    'आज आप देर से हैं। वजह चुनें या लिखें ताकि मालिक को पता रहे।',
    'ಇಂದು ನೀವು ತಡವಾಗಿದ್ದೀರಿ. ಮಾಲೀಕರಿಗೆ ತಿಳಿಯಲು ಕಾರಣ ಆರಿಸಿ ಅಥವಾ ಬರೆಯಿರಿ.',
    'இன்று நீங்கள் தாமதம். உரிமையாளருக்குத் தெரிய ஒரு காரணத்தைத் தேர்ந்தெடுங்கள் அல்லது எழுதுங்கள்.'),
  err_advanceForm: e('Enter how much you need (at least ₹100), how much to repay each month, and why.',
    'कितने पैसे चाहिए (कम से कम ₹100), हर महीने कितना लौटाएँगे, और क्यों, यह भरें।',
    'ಎಷ್ಟು ಬೇಕು (ಕನಿಷ್ಠ ₹100), ಪ್ರತಿ ತಿಂಗಳು ಎಷ್ಟು ಹಿಂತಿರುಗಿಸುತ್ತೀರಿ ಮತ್ತು ಏಕೆ ಎಂದು ತುಂಬಿ.',
    'எவ்வளவு வேண்டும் (குறைந்தது ₹100), மாதம் எவ்வளவு திருப்பித் தருவீர்கள், ஏன் என்பதை நிரப்புங்கள்.'),
  err_advanceMonthlyTooBig: e('The monthly repayment can’t be more than the advance.',
    'हर महीने की वापसी एडवांस से ज़्यादा नहीं हो सकती।',
    'ತಿಂಗಳ ಮರುಪಾವತಿ ಮುಂಗಡಕ್ಕಿಂತ ಹೆಚ್ಚು ಇರಬಾರದು.',
    'மாதத் தவணை முன்பணத்தை விட அதிகமாக இருக்கக்கூடாது.'),
  err_advanceWaiting: e('You already have a request waiting. The owner will answer it first.',
    'आपकी एक माँग पहले से रुकी हुई है। मालिक पहले उसका जवाब देंगे।',
    'ನಿಮ್ಮ ಒಂದು ಕೋರಿಕೆ ಈಗಾಗಲೇ ಕಾಯುತ್ತಿದೆ. ಮಾಲೀಕರು ಮೊದಲು ಅದಕ್ಕೆ ಉತ್ತರಿಸುತ್ತಾರೆ.',
    'உங்கள் ஒரு கோரிக்கை ஏற்கனவே காத்திருக்கிறது. உரிமையாளர் முதலில் அதற்குப் பதில் சொல்வார்.'),
  err_leaveForm: e('Pick the leave type, the days, and say why.',
    'छुट्टी का प्रकार और दिन चुनें, और वजह बताएँ।',
    'ರಜೆಯ ಬಗೆ ಮತ್ತು ದಿನಗಳನ್ನು ಆರಿಸಿ, ಕಾರಣ ತಿಳಿಸಿ.',
    'விடுப்பு வகையையும் நாட்களையும் தேர்ந்தெடுத்து, காரணத்தைச் சொல்லுங்கள்.'),
  err_leaveTooFarBack: e('For leave more than a week back, ask the owner to mark it.',
    'एक हफ़्ते से पुरानी छुट्टी के लिए मालिक से दर्ज करने को कहें।',
    'ಒಂದು ವಾರಕ್ಕಿಂತ ಹಿಂದಿನ ರಜೆಗೆ ಮಾಲೀಕರಿಗೆ ಗುರುತಿಸಲು ಹೇಳಿ.',
    'ஒரு வாரத்துக்கு முந்தைய விடுப்புக்கு உரிமையாளரிடம் பதிவு செய்யச் சொல்லுங்கள்.'),
  err_leaveGone: e('That leave isn’t there any more.',
    'वह छुट्टी अब मौजूद नहीं है।',
    'ಆ ರಜೆ ಈಗ ಇಲ್ಲ.',
    'அந்த விடுப்பு இப்போது இல்லை.'),
  err_leaveStarted: e('This leave has already started. Ask the owner to change it.',
    'यह छुट्टी शुरू हो चुकी है। बदलने के लिए मालिक से कहें।',
    'ಈ ರಜೆ ಈಗಾಗಲೇ ಶುರುವಾಗಿದೆ. ಬದಲಿಸಲು ಮಾಲೀಕರಿಗೆ ಹೇಳಿ.',
    'இந்த விடுப்பு ஏற்கனவே தொடங்கிவிட்டது. மாற்ற உரிமையாளரிடம் சொல்லுங்கள்.'),
  err_leaveBackwards: e('The last day can’t be before the first day.',
    'आख़िरी दिन पहले दिन से पहले नहीं हो सकता।',
    'ಕೊನೆಯ ದಿನ ಮೊದಲ ದಿನಕ್ಕಿಂತ ಮುಂಚೆ ಇರಬಾರದು.',
    'கடைசி நாள் முதல் நாளுக்கு முன் இருக்கக்கூடாது.'),
  err_leaveHalfOneDay: e('A half day is one day. Pick the same first and last day.',
    'आधा दिन एक ही दिन का होता है। पहला और आख़िरी दिन एक ही चुनें।',
    'ಅರ್ಧ ದಿನ ಒಂದೇ ದಿನ. ಮೊದಲ ಮತ್ತು ಕೊನೆಯ ದಿನ ಒಂದೇ ಆರಿಸಿ.',
    'அரை நாள் என்பது ஒரே நாள். முதல் மற்றும் கடைசி நாளை ஒன்றாகத் தேர்ந்தெடுங்கள்.'),
  err_leaveCrossYear: e('Leave can’t cross 31 December. Ask for the days in each year separately.',
    'छुट्टी 31 दिसंबर के पार नहीं जा सकती। हर साल के दिन अलग-अलग माँगें।',
    'ರಜೆ 31 ಡಿಸೆಂಬರ್ ದಾಟಬಾರದು. ಪ್ರತಿ ವರ್ಷದ ದಿನಗಳನ್ನು ಬೇರೆ ಬೇರೆಯಾಗಿ ಕೇಳಿ.',
    'விடுப்பு 31 டிசம்பரைத் தாண்டக்கூடாது. ஒவ்வொரு ஆண்டின் நாட்களையும் தனியாகக் கேளுங்கள்.'),
  err_leaveTooLong: e('Ask for at most 60 days at a time.',
    'एक बार में ज़्यादा से ज़्यादा 60 दिन माँगें।',
    'ಒಮ್ಮೆಗೆ ಗರಿಷ್ಠ 60 ದಿನ ಕೇಳಿ.',
    'ஒரே முறை அதிகபட்சம் 60 நாட்கள் கேளுங்கள்.'),
  err_leaveAllOff: e('Those days are all weekly offs or holidays, so no leave is needed.',
    'वे सभी दिन साप्ताहिक छुट्टी या त्योहार के हैं, इसलिए छुट्टी की ज़रूरत नहीं।',
    'ಆ ಎಲ್ಲ ದಿನಗಳು ವಾರದ ರಜೆ ಅಥವಾ ಹಬ್ಬದ ರಜೆ, ಆದ್ದರಿಂದ ರಜೆ ಬೇಕಿಲ್ಲ.',
    'அந்த நாட்கள் அனைத்தும் வார ஓய்வு அல்லது விடுமுறை நாட்கள், அதனால் விடுப்பு தேவையில்லை.'),
  err_leavePickType: e('Pick a leave type.',
    'छुट्टी का प्रकार चुनें।',
    'ರಜೆಯ ಬಗೆ ಆರಿಸಿ.',
    'விடுப்பு வகையைத் தேர்ந்தெடுங்கள்.'),
  err_leaveApprovedFor: e('Leave is already approved for {dates}.',
    '{dates} के लिए छुट्टी पहले से मंज़ूर है।',
    '{dates} ಕ್ಕೆ ರಜೆ ಈಗಾಗಲೇ ಮಂಜೂರಾಗಿದೆ.',
    '{dates} க்கு விடுப்பு ஏற்கனவே அனுமதிக்கப்பட்டுள்ளது.'),
  err_leaveWaitingFor: e('A leave request is already waiting for {dates}.',
    '{dates} के लिए छुट्टी की माँग पहले से रुकी हुई है।',
    '{dates} ಕ್ಕೆ ರಜೆ ಕೋರಿಕೆ ಈಗಾಗಲೇ ಕಾಯುತ್ತಿದೆ.',
    '{dates} க்கு விடுப்புக் கோரிக்கை ஏற்கனவே காத்திருக்கிறது.'),
  err_leaveMonthSaved: e('{name}’s payslip for {month} is already saved, so leave in that month can’t change.',
    '{name} की {month} की पे-स्लिप सेव हो चुकी है, इसलिए उस महीने की छुट्टी नहीं बदल सकती।',
    '{name} ಅವರ {month} ಸಂಬಳ ಚೀಟಿ ಈಗಾಗಲೇ ಉಳಿಸಲಾಗಿದೆ, ಆದ್ದರಿಂದ ಆ ತಿಂಗಳ ರಜೆ ಬದಲಾಗದು.',
    '{name} அவர்களின் {month} சம்பளச் சீட்டு ஏற்கனவே சேமிக்கப்பட்டது, அதனால் அந்த மாத விடுப்பை மாற்ற முடியாது.'),
  err_leaveCancelSaved: e('{name}’s payslip for {month} is already saved, so this leave can’t be cancelled.',
    '{name} की {month} की पे-स्लिप सेव हो चुकी है, इसलिए यह छुट्टी रद्द नहीं हो सकती।',
    '{name} ಅವರ {month} ಸಂಬಳ ಚೀಟಿ ಈಗಾಗಲೇ ಉಳಿಸಲಾಗಿದೆ, ಆದ್ದರಿಂದ ಈ ರಜೆ ರದ್ದು ಮಾಡಲಾಗದು.',
    '{name} அவர்களின் {month} சம்பளச் சீட்டு ஏற்கனவே சேமிக்கப்பட்டது, அதனால் இந்த விடுப்பை ரத்து செய்ய முடியாது.'),
  err_ownLeaveMonthSaved: e('Your payslip for {month} is already saved, so leave in that month can’t change.',
    'आपकी {month} की पे-स्लिप सेव हो चुकी है, इसलिए उस महीने की छुट्टी नहीं बदल सकती।',
    'ನಿಮ್ಮ {month} ಸಂಬಳ ಚೀಟಿ ಈಗಾಗಲೇ ಉಳಿಸಲಾಗಿದೆ, ಆದ್ದರಿಂದ ಆ ತಿಂಗಳ ರಜೆ ಬದಲಾಗದು.',
    'உங்கள் {month} சம்பளச் சீட்டு ஏற்கனவே சேமிக்கப்பட்டது, அதனால் அந்த மாத விடுப்பை மாற்ற முடியாது.'),
  err_ownLeaveCancelSaved: e('Your payslip for {month} is already saved, so this leave can’t be cancelled.',
    'आपकी {month} की पे-स्लिप सेव हो चुकी है, इसलिए यह छुट्टी रद्द नहीं हो सकती।',
    'ನಿಮ್ಮ {month} ಸಂಬಳ ಚೀಟಿ ಈಗಾಗಲೇ ಉಳಿಸಲಾಗಿದೆ, ಆದ್ದರಿಂದ ಈ ರಜೆ ರದ್ದು ಮಾಡಲಾಗದು.',
    'உங்கள் {month} சம்பளச் சீட்டு ஏற்கனவே சேமிக்கப்பட்டது, அதனால் இந்த விடுப்பை ரத்து செய்ய முடியாது.'),
  err_leaveClosed: e('This leave is already closed.',
    'यह छुट्टी पहले ही बंद हो चुकी है।',
    'ಈ ರಜೆ ಈಗಾಗಲೇ ಮುಗಿದಿದೆ.',
    'இந்த விடுப்பு ஏற்கனவே முடிக்கப்பட்டது.'),
  err_leaveChanged: e('This leave changed a moment ago. Refresh and try again.',
    'यह छुट्टी अभी-अभी बदली है। रिफ़्रेश करके फिर से कोशिश करें।',
    'ಈ ರಜೆ ಈಗಷ್ಟೇ ಬದಲಾಗಿದೆ. ರಿಫ್ರೆಶ್ ಮಾಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    'இந்த விடுப்பு சற்று முன் மாறியது. புதுப்பித்து மீண்டும் முயலுங்கள்.'),
  err_claimForm: e('Enter the amount, the date on the bill, what it was for, and a short note.',
    'रक़म, बिल की तारीख़, किस चीज़ का था, और छोटा-सा नोट भरें।',
    'ಮೊತ್ತ, ಬಿಲ್‌ನ ದಿನಾಂಕ, ಯಾವುದಕ್ಕೆ ಮತ್ತು ಒಂದು ಚಿಕ್ಕ ಟಿಪ್ಪಣಿ ತುಂಬಿ.',
    'தொகை, பில் தேதி, எதற்காக, ஒரு சிறு குறிப்பு ஆகியவற்றை நிரப்புங்கள்.'),
  err_claimAmount: e('Enter the amount on the bill.',
    'बिल की रक़म भरें।',
    'ಬಿಲ್‌ನ ಮೊತ್ತ ತುಂಬಿ.',
    'பில் தொகையை நிரப்புங்கள்.'),
  err_claimTooBig: e('Claims above {amount} need a word with the owner first.',
    '{amount} से ज़्यादा के बिल के लिए पहले मालिक से बात करें।',
    '{amount} ಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ಬಿಲ್‌ಗೆ ಮೊದಲು ಮಾಲೀಕರ ಜೊತೆ ಮಾತನಾಡಿ.',
    '{amount} க்கு மேலான பில்லுக்கு முதலில் உரிமையாளரிடம் பேசுங்கள்.'),
  err_claimFuture: e('The bill date can’t be in the future.',
    'बिल की तारीख़ आगे की नहीं हो सकती।',
    'ಬಿಲ್‌ನ ದಿನಾಂಕ ಮುಂದಿನದು ಆಗಿರಬಾರದು.',
    'பில் தேதி எதிர்காலத்தில் இருக்கக்கூடாது.'),
  err_claimTooOld: e('Bills older than {days} days can’t be claimed here. Talk to the owner.',
    '{days} दिन से पुराने बिल यहाँ नहीं भेजे जा सकते। मालिक से बात करें।',
    '{days} ದಿನಕ್ಕಿಂತ ಹಳೆಯ ಬಿಲ್‌ಗಳನ್ನು ಇಲ್ಲಿ ಕೇಳಲಾಗದು. ಮಾಲೀಕರ ಜೊತೆ ಮಾತನಾಡಿ.',
    '{days} நாட்களுக்கு மேல் பழைய பில்களை இங்கே கேட்க முடியாது. உரிமையாளரிடம் பேசுங்கள்.'),
  err_claimAnswered: e('The owner has already answered this claim.',
    'मालिक इस बिल का जवाब दे चुके हैं।',
    'ಮಾಲೀಕರು ಈ ಬಿಲ್‌ಗೆ ಈಗಾಗಲೇ ಉತ್ತರಿಸಿದ್ದಾರೆ.',
    'உரிமையாளர் இந்த பில்லுக்கு ஏற்கனவே பதில் சொல்லிவிட்டார்.'),
  err_photoBroken: e('The bill photo didn’t come through. Take it again.',
    'बिल की फ़ोटो नहीं पहुँची। फिर से लें।',
    'ಬಿಲ್ ಫೋಟೋ ಬಂದಿಲ್ಲ. ಮತ್ತೆ ತೆಗೆಯಿರಿ.',
    'பில் புகைப்படம் வந்து சேரவில்லை. மீண்டும் எடுங்கள்.'),
  err_photoTooLarge: e('The bill photo is too large. Take it again a little further away.',
    'बिल की फ़ोटो बहुत बड़ी है। थोड़ा दूर से फिर से लें।',
    'ಬಿಲ್ ಫೋಟೋ ತುಂಬಾ ದೊಡ್ಡದು. ಸ್ವಲ್ಪ ದೂರದಿಂದ ಮತ್ತೆ ತೆಗೆಯಿರಿ.',
    'பில் புகைப்படம் மிகப் பெரியது. சற்றுத் தொலைவிலிருந்து மீண்டும் எடுங்கள்.'),
  err_photoType: e('Send the bill as a photo (JPEG, PNG or WebP).',
    'बिल को फ़ोटो के रूप में भेजें (JPEG, PNG या WebP)।',
    'ಬಿಲ್ ಅನ್ನು ಫೋಟೋ ಆಗಿ ಕಳುಹಿಸಿ (JPEG, PNG ಅಥವಾ WebP).',
    'பில்லைப் புகைப்படமாக அனுப்புங்கள் (JPEG, PNG அல்லது WebP).'),
  err_noBillPhoto: e('No bill photo for this claim.',
    'इस बिल की कोई फ़ोटो नहीं है।',
    'ಈ ಬಿಲ್‌ಗೆ ಫೋಟೋ ಇಲ್ಲ.',
    'இந்த பில்லுக்குப் புகைப்படம் இல்லை.'),
  err_payslipNotFound: e('Payslip not found.',
    'पे-स्लिप नहीं मिली।',
    'ಸಂಬಳ ಚೀಟಿ ಸಿಗಲಿಲ್ಲ.',
    'சம்பளச் சீட்டு கிடைக்கவில்லை.'),
  err_docForm: e('Pick what the paper is and add a photo or PDF of it.',
    'चुनें कि यह कौन-सा काग़ज़ है और उसकी फ़ोटो या PDF जोड़ें।',
    'ಇದು ಯಾವ ದಾಖಲೆ ಎಂದು ಆರಿಸಿ, ಅದರ ಫೋಟೋ ಅಥವಾ PDF ಸೇರಿಸಿ.',
    'இது எந்த ஆவணம் என்று தேர்ந்தெடுத்து, அதன் புகைப்படம் அல்லது PDF-ஐச் சேருங்கள்.'),
  err_docBroken: e('The file didn’t come through. Try again.',
    'फ़ाइल नहीं पहुँची। फिर से कोशिश करें।',
    'ಫೈಲ್ ಬಂದಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    'கோப்பு வந்து சேரவில்லை. மீண்டும் முயலுங்கள்.'),
  err_docTooLarge: e('The file is too large. Take a photo instead, or use a PDF under 1.5 MB.',
    'फ़ाइल बहुत बड़ी है। इसकी जगह फ़ोटो लें, या 1.5 MB से छोटी PDF दें।',
    'ಫೈಲ್ ತುಂಬಾ ದೊಡ್ಡದು. ಬದಲಿಗೆ ಫೋಟೋ ತೆಗೆಯಿರಿ, ಅಥವಾ 1.5 MB ಗಿಂತ ಚಿಕ್ಕ PDF ಕೊಡಿ.',
    'கோப்பு மிகப் பெரியது. பதிலாகப் புகைப்படம் எடுங்கள், அல்லது 1.5 MB-க்குக் குறைவான PDF தாருங்கள்.'),
  err_docType: e('Send a photo (JPEG, PNG or WebP) or a PDF.',
    'फ़ोटो (JPEG, PNG या WebP) या PDF भेजें।',
    'ಫೋಟೋ (JPEG, PNG ಅಥವಾ WebP) ಅಥವಾ PDF ಕಳುಹಿಸಿ.',
    'புகைப்படம் (JPEG, PNG அல்லது WebP) அல்லது PDF அனுப்புங்கள்.'),
  err_docTooMany: e('You can keep at most {n} papers. Remove an old one first.',
    'आप ज़्यादा से ज़्यादा {n} काग़ज़ रख सकते हैं। पहले कोई पुराना हटाएँ।',
    'ನೀವು ಹೆಚ್ಚೆಂದರೆ {n} ದಾಖಲೆಗಳನ್ನು ಇಡಬಹುದು. ಮೊದಲು ಹಳೆಯದೊಂದನ್ನು ತೆಗೆಯಿರಿ.',
    'அதிகபட்சம் {n} ஆவணங்களை வைக்கலாம். முதலில் பழைய ஒன்றை நீக்குங்கள்.'),
  err_docGone: e('That paper isn’t there any more.',
    'वह काग़ज़ अब नहीं है।',
    'ಆ ದಾಖಲೆ ಈಗ ಇಲ್ಲ.',
    'அந்த ஆவணம் இப்போது இல்லை.'),
  err_docNotYours: e('The owner added this paper, so only the owner can remove it.',
    'यह काग़ज़ मालिक ने जोड़ा है, इसलिए सिर्फ़ मालिक ही इसे हटा सकते हैं।',
    'ಈ ದಾಖಲೆಯನ್ನು ಮಾಲೀಕರು ಸೇರಿಸಿದ್ದಾರೆ, ಆದ್ದರಿಂದ ಮಾಲೀಕರು ಮಾತ್ರ ತೆಗೆಯಬಹುದು.',
    'இந்த ஆவணத்தை உரிமையாளர் சேர்த்தார், அதனால் உரிமையாளர் மட்டுமே நீக்க முடியும்.'),

  // My papers and details (My pay)
  papersH: e('My papers', 'मेरे काग़ज़', 'ನನ್ನ ದಾಖಲೆಗಳು', 'என் ஆவணங்கள்'),
  papersCount: e('On file: {n}', 'रखे हुए: {n}', 'ಇಟ್ಟಿರುವುದು: {n}', 'வைத்திருப்பவை: {n}'),
  papersEmpty: e('No papers on file yet. Add a photo of your ID or bank passbook if the owner asks.',
    'अभी कोई काग़ज़ नहीं रखा है। मालिक कहें तो अपने ID या बैंक पासबुक की फ़ोटो जोड़ें।',
    'ಇನ್ನೂ ಯಾವ ದಾಖಲೆಯೂ ಇಲ್ಲ. ಮಾಲೀಕರು ಕೇಳಿದರೆ ನಿಮ್ಮ ID ಅಥವಾ ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್ ಫೋಟೋ ಸೇರಿಸಿ.',
    'இன்னும் ஆவணம் எதுவும் இல்லை. உரிமையாளர் கேட்டால் உங்கள் ID அல்லது வங்கிப் பாஸ்புக் புகைப்படத்தைச் சேருங்கள்.'),
  addPaper: e('Add', 'जोड़ें', 'ಸೇರಿಸಿ', 'சேர்'),
  addAPaper: e('Add a paper', 'काग़ज़ जोड़ें', 'ದಾಖಲೆ ಸೇರಿಸಿ', 'ஆவணம் சேர்'),
  whatPaper: e('What is it?', 'यह क्या है?', 'ಇದು ಏನು?', 'இது என்ன?'),
  doc_Aadhaar: e('Aadhaar or ID', 'आधार या ID', 'ಆಧಾರ್ ಅಥವಾ ID', 'ஆதார் அல்லது ID'),
  doc_PAN: e('PAN card', 'पैन कार्ड', 'ಪ್ಯಾನ್ ಕಾರ್ಡ್', 'பான் கார்டு'),
  doc_Bank: e('Bank passbook', 'बैंक पासबुक', 'ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್', 'வங்கிப் பாஸ்புக்'),
  doc_Photo: e('My photo', 'मेरी फ़ोटो', 'ನನ್ನ ಫೋಟೋ', 'என் புகைப்படம்'),
  doc_Letter: e('Offer letter', 'नियुक्ति पत्र', 'ನೇಮಕಾತಿ ಪತ್ರ', 'நியமனக் கடிதம்'),
  doc_Other: e('Other', 'अन्य', 'ಇತರೆ', 'மற்றவை'),
  paperNote: e('Note (optional)', 'नोट (चाहें तो)', 'ಟಿಪ್ಪಣಿ (ಬೇಕಿದ್ದರೆ)', 'குறிப்பு (விருப்பம்)'),
  paperNotePh: e('Front side', 'आगे का हिस्सा', 'ಮುಂಭಾಗ', 'முன்பக்கம்'),
  pickPaper: e('Take a photo or pick a PDF', 'फ़ोटो लें या PDF चुनें', 'ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ PDF ಆರಿಸಿ', 'புகைப்படம் எடுங்கள் அல்லது PDF தேர்ந்தெடுங்கள்'),
  pickAgain: e('Pick another', 'दूसरी चुनें', 'ಬೇರೆ ಆರಿಸಿ', 'வேறு தேர்ந்தெடு'),
  pdfChosen: e('PDF chosen: {name}', 'PDF चुनी: {name}', 'PDF ಆರಿಸಲಾಗಿದೆ: {name}', 'PDF தேர்ந்தெடுக்கப்பட்டது: {name}'),
  savePaper: e('Save paper', 'काग़ज़ सेव करें', 'ದಾಖಲೆ ಉಳಿಸಿ', 'ஆவணத்தைச் சேமி'),
  paperOnlyOwner: e('Only you and the owner can see these.', 'इन्हें सिर्फ़ आप और मालिक देख सकते हैं।', 'ಇವನ್ನು ನೀವು ಮತ್ತು ಮಾಲೀಕರು ಮಾತ್ರ ನೋಡಬಹುದು.', 'இவற்றை நீங்களும் உரிமையாளரும் மட்டுமே பார்க்க முடியும்.'),
  addedByOwner: e('added by the owner', 'मालिक ने जोड़ा', 'ಮಾಲೀಕರು ಸೇರಿಸಿದ್ದು', 'உரிமையாளர் சேர்த்தது'),
  addedByYou: e('added by you', 'आपने जोड़ा', 'ನೀವು ಸೇರಿಸಿದ್ದು', 'நீங்கள் சேர்த்தது'),
  photoWord: e('Photo', 'फ़ोटो', 'ಫೋಟೋ', 'புகைப்படம்'),
  openPaper: e('Open', 'खोलें', 'ತೆರೆಯಿರಿ', 'திற'),
  removePaper: e('Remove', 'हटाएँ', 'ತೆಗೆಯಿರಿ', 'நீக்கு'),
  removeSure: e('Remove this paper? Tap Remove again.', 'यह काग़ज़ हटाएँ? फिर से हटाएँ दबाएँ।', 'ಈ ದಾಖಲೆ ತೆಗೆಯಬೇಕೇ? ಮತ್ತೆ ತೆಗೆಯಿರಿ ಒತ್ತಿ.', 'இந்த ஆவணத்தை நீக்கவா? மீண்டும் நீக்கு தட்டுங்கள்.'),
  myDetailsH: e('My details with the owner', 'मालिक के पास मेरी जानकारी', 'ಮಾಲೀಕರ ಬಳಿ ನನ್ನ ವಿವರಗಳು', 'உரிமையாளரிடம் உள்ள என் விவரங்கள்'),
  bankAccount: e('Bank account', 'बैंक खाता', 'ಬ್ಯಾಂಕ್ ಖಾತೆ', 'வங்கிக் கணக்கு'),
  emergencyContact: e('Emergency contact', 'आपात संपर्क', 'ತುರ್ತು ಸಂಪರ್ಕ', 'அவசரத் தொடர்பு'),
  homeAddress: e('Address', 'पता', 'ವಿಳಾಸ', 'முகவரி'),
  notGiven: e('Not given yet', 'अभी नहीं दिया', 'ಇನ್ನೂ ಕೊಟ್ಟಿಲ್ಲ', 'இன்னும் தரவில்லை'),
  detailsWrong: e('Something wrong or missing? Ask the owner to fix it. Salary goes to this bank account.',
    'कुछ ग़लत या छूटा है? मालिक से ठीक करने को कहें। तनख़्वाह इसी बैंक खाते में जाती है।',
    'ಏನಾದರೂ ತಪ್ಪು ಅಥವಾ ಬಿಟ್ಟುಹೋಗಿದೆಯೇ? ಸರಿಪಡಿಸಲು ಮಾಲೀಕರನ್ನು ಕೇಳಿ. ಸಂಬಳ ಈ ಬ್ಯಾಂಕ್ ಖಾತೆಗೆ ಹೋಗುತ್ತದೆ.',
    'ஏதாவது தவறு அல்லது விடுபட்டதா? சரிசெய்ய உரிமையாளரிடம் கேளுங்கள். சம்பளம் இந்த வங்கிக் கணக்கிற்குச் செல்லும்.'),

  // Problems the app finds on the phone itself
  errOffline: e('Couldn’t reach Roll Call. Check your internet and try again.',
    'Roll Call तक नहीं पहुँच सके। इंटरनेट देखें और फिर से कोशिश करें।',
    'Roll Call ತಲುಪಲಾಗಲಿಲ್ಲ. ಇಂಟರ್ನೆಟ್ ನೋಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    'Roll Call-ஐ அடைய முடியவில்லை. இணையத்தைச் சரிபார்த்து மீண்டும் முயலுங்கள்.'),
  errNoGeo: e('This phone’s browser can’t share a location. Try Chrome or Safari.',
    'इस फ़ोन का ब्राउज़र लोकेशन नहीं भेज सकता। Chrome या Safari आज़माएँ।',
    'ಈ ಫೋನ್‌ನ ಬ್ರೌಸರ್ ಸ್ಥಳ ಕಳುಹಿಸಲಾಗದು. Chrome ಅಥವಾ Safari ಬಳಸಿ.',
    'இந்த போனின் பிரவுசரால் இருப்பிடத்தை அனுப்ப முடியாது. Chrome அல்லது Safari பயன்படுத்துங்கள்.'),
  errGeoBlocked: e('Location is blocked for Roll Call. Open your browser’s site settings, allow Location, and tap again.',
    'Roll Call के लिए लोकेशन बंद है। ब्राउज़र की साइट सेटिंग्स खोलें, लोकेशन चालू करें और फिर दबाएँ।',
    'Roll Call ಗೆ ಸ್ಥಳ ತಡೆಯಲಾಗಿದೆ. ಬ್ರೌಸರ್‌ನ ಸೈಟ್ ಸೆಟ್ಟಿಂಗ್ಸ್ ತೆರೆದು, ಸ್ಥಳ ಅನುಮತಿಸಿ ಮತ್ತೆ ಒತ್ತಿ.',
    'Roll Call-க்கு இருப்பிடம் தடுக்கப்பட்டுள்ளது. பிரவுசரின் தள அமைப்புகளைத் திறந்து, இருப்பிடத்தை அனுமதித்து மீண்டும் தட்டுங்கள்.'),
  errGeoFailed: e('Couldn’t get your location. Step near a window or outside and tap again.',
    'आपकी लोकेशन नहीं मिली। खिड़की के पास या बाहर जाकर फिर दबाएँ।',
    'ನಿಮ್ಮ ಸ್ಥಳ ಸಿಗಲಿಲ್ಲ. ಕಿಟಕಿಯ ಬಳಿ ಅಥವಾ ಹೊರಗೆ ಹೋಗಿ ಮತ್ತೆ ಒತ್ತಿ.',
    'உங்கள் இருப்பிடம் கிடைக்கவில்லை. ஜன்னல் அருகே அல்லது வெளியே சென்று மீண்டும் தட்டுங்கள்.'),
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

// ---------------------------------------------------------------- Leave, advance and bill wording
// Shared by owner and staff cards: the owner side always passes 'en', so its screens read exactly as before.

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** English "Jan"; other languages the full month name (their short forms are cryptic abbreviations). */
export const shortMonthIn = (lang: Lang, ym: string) => (lang === 'en' ? MON[Number(ym.slice(5, 7)) - 1] : monthOnlyIn(lang, ym));
/** "4 Jan" in English, "4 जनवरी" in Hindi. */
export const shortDateIn = (lang: Lang, iso: string) =>
  lang === 'en' ? `${Number(iso.slice(8))} ${MON[Number(iso.slice(5, 7)) - 1]}` : new Date(`${iso}T00:00:00`).toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'long' });
/** "4 Jan", "4 to 6 Jan" or "30 Jan to 2 Feb" (other languages always name both months). */
export function rangeIn(lang: Lang, l: { fromDate: string; toDate: string }) {
  if (l.fromDate === l.toDate) return shortDateIn(lang, l.fromDate);
  const a = lang === 'en' && l.fromDate.slice(0, 7) === l.toDate.slice(0, 7) ? String(Number(l.fromDate.slice(8))) : shortDateIn(lang, l.fromDate);
  return translate(lang, 'rangeTo', { a, b: shortDateIn(lang, l.toDate) });
}
/** "half a day", "1 day", "3 days". */
export const daysWordIn = (lang: Lang, n: number) => (n === 0.5 ? translate(lang, 'halfADay') : n === 1 ? translate(lang, 'oneDay') : translate(lang, 'nDays', { n }));

export type RequestStatus = 'Requested' | 'Approved' | 'Rejected' | 'Cancelled';
const STATUS_KEY: Record<RequestStatus, Key> = { Requested: 'stWaiting', Approved: 'stApproved', Rejected: 'stTurnedDown', Cancelled: 'stCancelled' };
export const leaveStatusIn = (lang: Lang, s: RequestStatus) => translate(lang, STATUS_KEY[s]);

/** Before a leave is sent: how many of its days are paid and how many come off salary. */
export function leaveHintIn(lang: Lang, b: { name: string; paid: boolean; left: number; pending: number } | undefined, days: number) {
  if (!b || days <= 0) return '';
  const d = daysWordIn(lang, days);
  if (!b.paid) return translate(lang, 'hintUnpaid', { days: d });
  const name = lang === 'en' ? b.name.toLowerCase() : b.name;
  const free = Math.max(0, b.left - b.pending);
  if (days <= free) return translate(lang, 'hintPaid', { days: d, left: free - days, name });
  return translate(lang, 'hintSplit', { days: d, free, unpaid: days - free, name });
}

/** Claim categories are a fixed list on the server; staff see them in their language, the server gets the English value. */
const CATEGORY_KEY: Record<string, Key> = { Travel: 'catTravel', Fuel: 'catFuel', Food: 'catFood', Supplies: 'catSupplies', Phone: 'catPhone', Other: 'catOther' };
export const categoryIn = (lang: Lang, c: string) => (CATEGORY_KEY[c] ? translate(lang, CATEGORY_KEY[c]) : c);

const rs = (minor: number) => `₹${Math.round(minor / 100).toLocaleString('en-IN')}`;

/** "With Feb salary", "Paid in cash", "Turned down: …" */
export function claimStatusIn(lang: Lang, c: { status: 'Requested' | 'Approved' | 'Rejected' | 'Paid'; paidInCash: boolean; payMonth: string | null; decisionNote: string | null }) {
  if (c.status === 'Requested') return translate(lang, 'clWaiting');
  if (c.status === 'Rejected') return c.decisionNote ? translate(lang, 'turnedDownNote', { note: c.decisionNote }) : translate(lang, 'stTurnedDown');
  if (c.paidInCash) return translate(lang, 'clCash');
  if (c.status === 'Paid') return c.payMonth ? translate(lang, 'clPaidWith', { month: shortMonthIn(lang, c.payMonth) }) : translate(lang, 'clPaidSalary');
  return c.payMonth ? translate(lang, 'clComesWith', { month: shortMonthIn(lang, c.payMonth) }) : translate(lang, 'clComesNext');
}

/** "₹2,000 a month from Jan · last in Mar", "Fully repaid in Feb", "Turned down: …" */
export function advancePlanIn(lang: Lang, a: { status: 'Requested' | 'Active' | 'Rejected' | 'Repaid'; monthlyRepayMinor: number; startMonth: string; decisionNote: string | null; schedule: { month: string }[]; repayments: { month: string }[] }) {
  if (a.status === 'Repaid') return a.repayments.length ? translate(lang, 'fullyRepaidIn', { month: shortMonthIn(lang, a.repayments.at(-1)!.month) }) : translate(lang, 'fullyRepaid');
  if (a.status === 'Rejected') return a.decisionNote ? translate(lang, 'turnedDownNote', { note: a.decisionNote }) : translate(lang, 'stTurnedDown');
  const end = a.schedule.at(-1)?.month;
  return translate(lang, 'planFrom', { amount: rs(a.monthlyRepayMinor), month: shortMonthIn(lang, a.schedule[0]?.month ?? a.startMonth) }) + (end ? translate(lang, 'planLast', { month: shortMonthIn(lang, end) }) : '');
}

// ---------------------------------------------------------------- Server messages

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-\d{2}$/;
/** Shows the server's raw values readably: "2026-11-10 to 2026-11-12" becomes "10 to 12 Nov", "2026-11" becomes "November 2026". */
function serverVar(lang: Lang, key: string, value: string | number): string | number {
  const v = String(value);
  if (key === 'dates') {
    const [fromDate, toDate = fromDate] = v.split(' to ');
    if (ISO_DAY.test(fromDate) && ISO_DAY.test(toDate)) return rangeIn(lang, { fromDate, toDate });
  }
  if (key === 'month' && ISO_MONTH.test(v)) return monthNameIn(lang, v);
  return value;
}

/**
 * What to show for a failed call: the err_<code> line in the person's language when the server sent a code we know,
 * otherwise the server's own English text, otherwise "couldn't reach Roll Call".
 */
export function serverErrorIn(lang: Lang, data: { error?: unknown; code?: unknown; vars?: unknown }): string {
  const key = `err_${String(data.code)}`;
  if (typeof data.code === 'string' && key in STRINGS) {
    const raw = data.vars && typeof data.vars === 'object' ? (data.vars as Record<string, string | number>) : {};
    const vars = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, serverVar(lang, k, v)]));
    return translate(lang, key as Key, vars);
  }
  return typeof data.error === 'string' && data.error ? data.error : translate(lang, 'errOffline');
}
