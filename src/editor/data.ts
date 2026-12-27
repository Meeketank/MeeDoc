export const FONT_GROUPS: Record<string, string[]> = {"Office": ["Calibri", "Cambria", "Arial", "Times New Roman", "Georgia", "Verdana", "Tahoma", "Trebuchet MS", "Garamond", "Courier New", "Consolas"], "Sans": ["Inter", "Lato", "Source Sans 3", "Open Sans", "Roboto", "Raleway", "Ubuntu", "Josefin Sans", "Quicksand", "Rubik", "Work Sans", "DM Sans", "Nunito", "Poppins", "Montserrat", "Archivo", "Sora", "Outfit", "Space Grotesk", "Arimo", "Carlito"], "Serif": ["Tinos", "Caladea", "Lora", "Merriweather", "Playfair Display", "EB Garamond", "Crimson Text", "Libre Baskerville", "Bitter", "Cinzel"], "Display": ["Oswald", "Bebas Neue", "Abril Fatface", "Anton", "Righteous", "Comfortaa", "Lobster", "Press Start 2P", "Baloo 2"], "Handwriting": ["Dancing Script", "Pacifico", "Caveat", "Indie Flower", "Permanent Marker", "Amatic SC", "Shadows Into Light", "Satisfy", "Great Vibes", "Playpen Sans"], "Mono": ["Cousine", "Fira Code", "JetBrains Mono", "Space Mono"], "Indian scripts": ["Noto Sans Devanagari", "Noto Serif Devanagari", "Hind", "Mukta"]};
export const FONTS = Object.values(FONT_GROUPS).flat();
export const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72, 96];
export const LANGS: [string, string][] = [['en', 'English'], ['hi', 'हिन्दी (Hindi)'], ['mr', 'मराठी (Marathi)'], ['gu', 'ગુજરાતી (Gujarati)'], ['bn', 'বাংলা (Bengali)'], ['ta', 'தமிழ் (Tamil)'], ['te', 'తెలుగు (Telugu)'], ['kn', 'ಕನ್ನಡ (Kannada)'], ['ur', 'اردو (Urdu)'], ['ar', 'العربية (Arabic)'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português'], ['ja', '日本語'], ['zh', '中文']];
export const SPEECH_LANG: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN', gu: 'gu-IN', bn: 'bn-IN', ta: 'ta-IN', te: 'te-IN', kn: 'kn-IN', ur: 'ur-IN', ar: 'ar-SA', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR', ja: 'ja-JP', zh: 'zh-CN' };
export const EMOJI: Record<string, string> = {
  Faces: '😀😃😄😁😆😅😂🤣😊🙂😉😍🥰😘😋😎🤓🤩🥳😏😒😞😔😟😕🙁😣😖😫😩🥺😢😭😤😠😡🤯😳🥵🥶😱😨😰😥😓🤗🤔🤭🤫😶😐😑😬🙄😯😴🤤😪🤐🤢🤮🤧😷🤒🤕',
  People: '👍👎👌✌🤞🤟🤘🤙👈👉👆👇👋🤚🖐✋🖖👏🙌🤝🙏💪🧠👀👂👃👄🧑‍💻🧑‍🎓🧑‍🏫🧑‍🍳🧑‍🚀🧑‍🎨💃🕺🏃🧘',
  Nature: '🌱🌿🍀🌳🌲🌴🌵🌸🌼🌻🌹🌷🍁🍂🌍🌙⭐🌟✨⚡🔥🌈☀🌤⛅☁🌧⛈❄💧🌊🐶🐱🦊🐼🐨🦁🐯🐸🐵🦄🐝🦋🐢🐬🐳',
  Food: '🍎🍊🍋🍌🍉🍇🍓🍒🥭🍍🥥🥑🍅🥕🌽🌶🥔🍞🧀🍳🥞🍔🍕🌮🌯🍜🍝🍣🍱🍛🍚🍦🍩🍪🎂🍰🍫🍿☕🍵🥤🍺',
  Things: '💡📚📖✏📝📌📎📅📈📊💼💻📱⌨🖥🖨📷🎥🎧🎤🎮🎯🏆🥇🎁🎉🎈🔑🔒🔔🧾💰💳🛒🏠🚗✈🚀⚙🔧🧰',
  Symbols: '❤🧡💛💚💙💜🖤🤍💔✅❌❗❓⚠🚫➕➖✔➡⬅⬆⬇🔁🔄💯🆗🆕🔴🟠🟡🟢🔵🟣⚫⚪🔺🔻♻',
};
export const SYMBOLS: Record<string, string> = {
  Common: '© ® ™ § ¶ † ‡ • ‣ … ‰ ′ ″ ‹ › « » “ ” ‘ ’ „ – — ¡ ¿ ° ¦ ¬ µ',
  Maths: '± × ÷ ≈ ≠ ≤ ≥ ∞ √ ∑ ∏ ∫ ∂ ∇ ∈ ∉ ⊂ ⊃ ∪ ∩ ∧ ∨ ¬ ∀ ∃ ∅ ⇒ ⇔ ∝ ∴ ∵ ½ ⅓ ¼ ¾ ² ³ ⁿ ₀ ₁ ₂',
  Currency: '₹ $ € £ ¥ ₩ ₽ ₺ ₪ ₫ ฿ ¢ ₿',
  Arrows: '← ↑ → ↓ ↔ ↕ ⇐ ⇑ ⇒ ⇓ ⇔ ↩ ↪ ↺ ↻ ➔ ➜ ➤',
  Greek: 'α β γ δ ε ζ η θ ι κ λ μ ν ξ π ρ σ τ υ φ χ ψ ω Δ Σ Ω Π Φ Ψ Θ Λ',
  Boxes: '☐ ☑ ☒ ★ ☆ ✓ ✗ ♠ ♣ ♥ ♦ ♪ ♫ ☀ ☁ ☂ ☎ ✉ ✂ ✎',
};
export const MARGINS: Record<string, [number, number, number, number]> = { Normal: [2.54, 2.54, 2.54, 2.54], Narrow: [1.27, 1.27, 1.27, 1.27], Moderate: [2.54, 1.91, 2.54, 1.91], Wide: [2.54, 5.08, 2.54, 5.08], 'Office 2003': [2.54, 3.17, 2.54, 3.17] };
export const THEMES: { name: string; font: string; head: string; accent: string; color: string; size?: number }[] = [
  { name: 'Classic', font: 'Calibri', head: 'Calibri', accent: '#2f5496', color: '#ffffff' },
  { name: 'Modern', font: 'Inter', head: 'Inter', accent: '#2563eb', color: '#ffffff' },
  { name: 'Elegant', font: 'Lora', head: 'Playfair Display', accent: '#7c2d12', color: '#fffdf8' },
  { name: 'Academic', font: 'Times New Roman', head: 'Times New Roman', accent: '#111827', color: '#ffffff', size: 12 },
  { name: 'Bold', font: 'Montserrat', head: 'Montserrat', accent: '#e03131', color: '#ffffff' },
  { name: 'Friendly', font: 'Nunito', head: 'Poppins', accent: '#0c8599', color: '#ffffff' },
  { name: 'Pastel', font: 'Nunito', head: 'Poppins', accent: '#c2255c', color: '#fff7fb' },
  { name: 'Mint', font: 'Open Sans', head: 'Poppins', accent: '#2f9e44', color: '#f4fff7' },
  { name: 'Lavender', font: 'Poppins', head: 'Poppins', accent: '#6741d9', color: '#f6f3ff' },
  { name: 'Sunset', font: 'Roboto', head: 'Montserrat', accent: '#e8590c', color: '#fff8f1' },
  { name: 'Ink', font: 'Merriweather', head: 'Merriweather', accent: '#e9ecef', color: '#16181d' },
  { name: 'Mono', font: 'Courier New', head: 'Courier New', accent: '#212529', color: '#ffffff', size: 11 },
];
export const SHORTCUTS: [string, string][] = [['Bold, italic, underline', 'Ctrl B / I / U'], ['Link', 'Ctrl K'], ['Find and replace', 'Ctrl F / Ctrl H'], ['Save now', 'Ctrl S'], ['Print', 'Ctrl P'], ['Undo, redo', 'Ctrl Z / Ctrl Y'], ['Heading 1, 2, 3', 'Ctrl Alt 1 / 2 / 3'], ['Normal text', 'Ctrl Alt 0'], ['Bullets, numbers', 'Ctrl Shift 8 / 7'], ['Align left, centre, right, justify', 'Ctrl Shift L / E / R / J'], ['Strikethrough', 'Ctrl Shift X'], ['Superscript, subscript', 'Ctrl . / Ctrl ,'], ['Clear formatting', 'Ctrl \\'], ['Insert comment', 'Ctrl Alt M'], ['Block menu', 'Type /'], ['Indent in a list or table', 'Tab / Shift Tab'], ['Font size up, down', 'Ctrl Shift > / < or Ctrl ] / ['], ['Centre, right, justify', 'Ctrl E / R / J'], ['Indent, outdent', 'Ctrl M / Ctrl Shift M'], ['All caps, small caps', 'Ctrl Shift A / K'], ['Page break', 'Ctrl Enter'], ['Non-breaking space', 'Ctrl Shift Space'], ['Footnote', 'Ctrl Alt F'], ['Copy, paste format', 'Ctrl Alt C / V'], ['Find next, previous', 'F3 / Shift F3'], ['This list', 'Ctrl /'], ['Command palette', 'Ctrl Shift P'], ['Markdown', '# space, - space, 1. space, [] space, > space, --- Enter']];
