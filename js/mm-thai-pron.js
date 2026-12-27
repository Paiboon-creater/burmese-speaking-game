// Burmese Unicode -> Thai Phonetic Reading Converter (คำอ่านภาษาไทย)
(function () {
  const COMMON_MM_THAI = {
    "မင်္ဂလာပါ": "มิง-กะ-ลา-บ่า",
    "ကျေးဇူးတင်ပါတယ်": "เจ๊-ซู๊-ติ่น-บ่า-แด่",
    "ကျေးဇူးတင်ပါသည်": "เจ๊-ซู๊-ติ่น-บ่า-ตี่",
    "ကျေးဇူးတင်": "เจ๊-ซู๊-ติ่น",
    "ကျွန်တော်": "จะ-หน่อ",
    "ကျွန်မ": "จะ-มะ",
    "ကျွန်ုပ်": "จะ-โน๊ะ",
    "ဒီနေ့": "ดี-เน่",
    "မနက်ဖြန်": "มะ-แน๊ะ-พยั่น",
    "မနေ့က": "มะ-เน่-กะ",
    "နေ့တိုင်း": "เน่-ไต๊",
    "အလုပ်": "อะ-โลก",
    "စောစော": "ซ๊อ-ซ๊อ",
    "သွားတယ်": "สว๊า-แด่",
    "သွားပါတယ်": "สว๊า-บ่า-แด่",
    "သွားခဲ့ပါတယ်": "สว๊า-แค้-บ่า-แด่",
    "သွား": "สว๊า",
    "လာ": "หล่า",
    "ရာသီဥတု": "ย่า-ตี่-อุ-ตุ",
    "အရမ်း": "อะ-ยั๊น",
    "ကောင်းပါတယ်": "ก๊อง-บ่า-แด่",
    "ကောင်းတယ်": "ก๊อง-แด่",
    "ကောင်း": "ก๊อง",
    "ကော်ဖီ": "กอ-ฟี",
    "ထမင်း": "ทะ-มิน",
    "စားတယ်": "ซ๊า-แด่",
    "စား": "ซ๊า",
    "သောက်တယ်": "ต๊าว-แด่",
    "သောက်": "ต๊าว",
    "စက်ရုံ": "แซ๊ะ-โหย่ง",
    "သူငယ်ချင်း": "ตะ-แง่-ชิ๊น",
    "မိသားစု": "มิ-ต๊า-สุ",
    "ပျော်ရွှင်": "ปย่อ-ชวิ่น",
    "ပျော်": "ปย่อ",
    "မြန်မာစကား": "มยั่น-หม่า-สะ-ก๊า",
    "မြန်မာ": "มยั่น-หม่า",
    "ထိုင်းစကား": "ไท๊-สะ-ก๊า",
    "ထိုင်း": "ไท๊",
    "ဘာသာစကား": "บ่า-ต่า-สะ-ก๊า",
    "စကား": "สะ-ก๊า",
    "ပါတယ်": "บ่า-แด่",
    "ပါသည်": "บ่า-ตี่",
    "ပါဘူး": "บ่า-บู๊",
    "ပါစေ": "บ่า-เส่",
    "တယ်": "แด่",
    "သည်": "ตี่",
    "ဘူး": "บู๊",
    "လား": "ล๊า",
    "နဲ့": "แน่ะ",
    "နှင့်": "แน่ะ",
    "မှာ": "หม่า",
    "ကို": "โก่",
    "တွေ": "เดว",
    "များ": "มย๊า",
    "နေ": "เน่",
    "ပြီး": "ปี๊",
    "အတွက်": "อะ-ตแว๊ะ",
    "လူတိုင်း": "ลู่-ไต๊",
    "အားလုံး": "อ๊า-โล๊ง",
    "ညနေ": "ญะ-เน่",
    "မနက်": "มะ-แน๊ะ",
    "နေ့လယ်": "เน่-แล่",
    "ခင်း": "คิน",
    "ရေ": "เย่",
    "အိမ်": "เอ่ง",
    "ချစ်": "ชิด",
    "ကြိုးစား": "โจ๊-ซ๊า",
    "လေ့ကျင့်": "เล่-จิ้น",
    "ပြော": "ปย๊อ",
    "ဖတ်": "ผัด",
    "ရေး": "เย๊",
    "နားထောင်": "น๊า-เถ่า",
    "ရှိတယ်": "ฉิ-แด่",
    "ရှိပါတယ်": "ฉิ-บ่า-แด่",
    "မရှိ": "มะ-ฉิ",
    "ရှိ": "ฉิ",
    "ကြ": "จะ",
    "တစ်": "ตะ",
    "နှစ်": "นิด",
    "သုံး": "โต๊ง",
    "လေး": "เล๊",
    "ငါး": "ง๊า",
    "ခြောက်": "เช๊าะ",
    "ခုနစ်": "ขุ่น-นิด",
    "ရှစ်": "ชิด",
    "ကိုး": "โก๊",
    "တစ်ဆယ်": "ตะ-แส่",
  };

  const DICT_KEYS = Object.keys(COMMON_MM_THAI).sort((a, b) => b.length - a.length);

  const CONS = {
    "က": "ก", "ခ": "ข", "ဂ": "ก", "ဃ": "ก", "င": "ง",
    "စ": "ซ", "ဆ": "ซ", "ဇ": "ซ", "ဈ": "ซ", "ည": "ญ", "ဉ": "ญ",
    "ဋ": "ต", "ဌ": "ถ", "ဍ": "ด", "ဎ": "ด", "ဏ": "น",
    "တ": "ต", "ထ": "ท", "ဒ": "ด", "ဓ": "ด", "န": "น",
    "ပ": "ป", "ဖ": "ผ", "ဗ": "บ", "ဘ": "บ", "မ": "ม",
    "ယ": "ย", "ရ": "ย", "လ": "ล", "ဝ": "ว", "သ": "ต",
    "ဟ": "ฮ", "ဠ": "ล", "အ": "อ",
  };

  function translitSyllable(syl) {
    if (!syl) return "";
    if (COMMON_MM_THAI[syl]) return COMMON_MM_THAI[syl];

    const chars = [...syl];
    let i = 0;
    const init = CONS[chars[0]] || "";
    if (!init) return "";
    i = 1;

    let hasY = false, hasW = false, hasH = false;
    while (i < chars.length && /[\u103B-\u103E]/.test(chars[i])) {
      if (chars[i] === "\u103B" || chars[i] === "\u103C") hasY = true;
      if (chars[i] === "\u103D") hasW = true;
      if (chars[i] === "\u103E") hasH = true;
      i++;
    }

    let onset = init;
    if (hasY) {
      if (chars[0] === "က" || chars[0] === "ဂ") onset = "จ";
      else if (chars[0] === "ခ") onset = "ช";
      else if (chars[0] === "ပ" || chars[0] === "ဗ" || chars[0] === "ဘ") onset = "ปย";
      else if (chars[0] === "ဖ") onset = "พย";
      else if (chars[0] === "မ") onset = "มย";
      else if (chars[0] === "လ") onset = "ลย";
      else onset = init + "ย";
    }
    if (hasH && !hasY) {
      if (chars[0] === "မ") onset = "หม";
      else if (chars[0] === "န") onset = "หน";
      else if (chars[0] === "င") onset = "หง";
      else if (chars[0] === "လ") onset = "หล";
      else if (chars[0] === "ရ") onset = "ช";
      else if (chars[0] === "ဝ") onset = "หว";
    }
    if (hasW) onset += "ว";

    const rest = chars.slice(i).join("");
    const hasE = rest.includes("\u1031");
    const hasAa = rest.includes("\u102C") || rest.includes("\u102B");
    const hasI = rest.includes("\u102D");
    const hasIi = rest.includes("\u102E");
    const hasU = rest.includes("\u102F");
    const hasUu = rest.includes("\u1030");
    const hasAi = rest.includes("\u1032");
    const hasAnusvara = rest.includes("\u1036");

    const finalMatch = rest.match(/([က-အ])\u103A/);
    const fin = finalMatch ? finalMatch[1] : "";

    if (fin) {
      if (hasI && hasU) {
        if (fin === "က") return `ไ${onset}๊ะ`;
        if (fin === "င") return `ไ${onset}ง์`;
        return `โ${onset}ก`;
      }
      if (hasE && hasAa) {
        if (fin === "က") return `${onset}๊าะ`;
        if (fin === "င") return `${onset}อง`;
        return `${onset}อ`;
      }
      if (hasI) {
        if ("တပကစ".includes(fin)) return `${onset}ิด`;
        return `${onset}ิน`;
      }
      if (hasU) {
        if ("တပက".includes(fin)) return `โ${onset}ก`;
        return `โ${onset}ง`;
      }
      if (fin === "က") return `แ${onset}ะ`;
      if (fin === "င") return `${onset}ิง`;
      if (fin === "စ") return `${onset}ิด`;
      if (fin === "ည" || fin === "ဉ") return `${onset}ี`;
      if (fin === "တ" || fin === "ပ") return `${onset}ัด`;
      if (fin === "န" || fin === "မ") return `${onset}ัน`;
      if (fin === "ယ") return `แ${onset}`;
      return `${onset}ัด`;
    }

    if (hasAnusvara) {
      if (hasU) return `โ${onset}ง`;
      if (hasI) return `${onset}ิน`;
      return `${onset}ัน`;
    }

    if (hasE && hasAa) return `${onset}อ`;
    if (hasI && hasU) return `โ${onset}`;
    if (hasE) return `เ${onset}`;
    if (hasAi) return `แ${onset}`;
    if (hasAa) return `${onset}า`;
    if (hasIi) return `${onset}ี`;
    if (hasI) return `${onset}ิ`;
    if (hasUu) return `${onset}ู`;
    if (hasU) return `${onset}ุ`;
    return `${onset}ะ`;
  }

  function toThaiPron(mmText) {
    if (!mmText || !/[\u1000-\u109F]/.test(mmText)) return "";
    const s = String(mmText).replace(/[။၊.,!?()[\]"]/g, " ").trim();
    const words = s.split(/\s+/).filter(Boolean);

    return words
      .map((w) => {
        if (COMMON_MM_THAI[w]) return COMMON_MM_THAI[w];
        let rem = w;
        const parts = [];
        while (rem.length > 0) {
          let matched = false;
          for (const dk of DICT_KEYS) {
            if (rem.startsWith(dk)) {
              const nextCh = rem.charAt(dk.length);
              // Only match dictionary entry if next char is NOT a vowel/medial/asat/virama attached to its last consonant
              if (!nextCh || !/[\u102B-\u103E\u1039\u103A]/.test(nextCh)) {
                parts.push(COMMON_MM_THAI[dk]);
                rem = rem.slice(dk.length);
                matched = true;
                break;
              }
            }
          }
          if (matched) continue;
          const m = rem.match(/^([က-အ][\u103B-\u103E]*[\u102B-\u1032\u1036]*(?:[က-အ]\u103A)?[\u1037\u1038]*)/);
          if (m && m[1]) {
            const t = translitSyllable(m[1]);
            if (t) parts.push(t);
            rem = rem.slice(m[1].length);
          } else {
            rem = rem.slice(1);
          }
        }
        return parts.join("-");
      })
      .filter(Boolean)
      .join(" ");
  }

  // Ensures pronunciation is in Thai script (converts English romanization or empty pron to Thai automatically!)
  function ensureThaiPron(mmText, existingPron) {
    const p = String(existingPron || "").trim();
    if (p && /[\u0E00-\u0E7F]/.test(p)) return p;
    return toThaiPron(mmText) || p;
  }

  window.BurmeseThaiPron = { toThaiPron, ensureThaiPron };
})();
