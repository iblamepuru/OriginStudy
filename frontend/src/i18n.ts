/** Interface strings. Navigation and main headings are translated for Hindi and Tamil; other
 *  languages fall back to English in this twin (the Android app ships all 9). */
type Dict = Record<string, string>;

const en: Dict = {
  learn: "Learn", twin: "Twin", mentor: "Mentor", tutor: "Tutor", more: "More", classes: "Classes", teach: "Teach It",
  grading: "Grading", pocket: "Pocket", coach: "Coach", mock: "Mock", agent: "Agent", device: "Device",
  roadmap: "Your roadmap", trace: "Trace to origin", explain: "Explain it back", quiz: "Adaptive quiz",
  diagnostic: "Start with a diagnostic", listen: "Listen", lesson: "Learn: micro-lesson", hello: "Hi",
};
const hi: Dict = {
  learn: "सीखें", twin: "ट्विन", mentor: "मेंटर", tutor: "ट्यूटर", more: "और", classes: "कक्षाएँ", teach: "पढ़ाएँ",
  grading: "जाँच", pocket: "पॉकेट", coach: "कोच", mock: "मॉक", agent: "एजेंट", device: "डिवाइस",
  roadmap: "आपका रोडमैप", trace: "जड़ तक खोजें", explain: "अपने शब्दों में समझाएँ", quiz: "अनुकूली क्विज़",
  diagnostic: "डायग्नोस्टिक से शुरू करें", listen: "सुनें", lesson: "सीखें: छोटा पाठ", hello: "नमस्ते",
};
const ta: Dict = {
  learn: "கற்க", twin: "ட்வின்", mentor: "வழிகாட்டி", tutor: "ஆசிரியர்", more: "மேலும்", classes: "வகுப்புகள்", teach: "கற்பி",
  grading: "மதிப்பீடு", pocket: "பாக்கெட்", coach: "பயிற்சி", mock: "மாதிரி", agent: "முகவர்", device: "சாதனம்",
  roadmap: "உங்கள் பாதை வரைபடம்", trace: "மூலத்தைக் கண்டறி", explain: "உங்கள் வார்த்தைகளில் விளக்குங்கள்",
  quiz: "தகவமைப்பு வினாடி வினா", diagnostic: "கண்டறிதல் தேர்வுடன் தொடங்குங்கள்", listen: "கேளுங்கள்",
  lesson: "கற்க: சிறு பாடம்", hello: "வணக்கம்",
};
const DICTS: Record<string, Dict> = { en, hi, ta };

export function t(key: string, lang: string): string {
  return DICTS[lang]?.[key] ?? en[key] ?? key;
}
