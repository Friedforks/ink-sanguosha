// Small-name seal for unpainted historical versions. Only the roster's name and
// faction are rendered, and only after the general has been shown to this viewer.
const pigments: Record<string, string> = {
  魏:'#385976', 蜀:'#863d32', 吴:'#305a4c', 群:'#68585c', 神:'#815d2c', 晋:'#57466c',
}
const seals = new Map<string,string>()
export function portraitSeal(name:string, faction:string) {
  const clean = (text:string) => Array.from(text.normalize('NFC').replace(/[^\p{L}\p{N}·]/gu,'')).slice(0,10)
  const letters = clean(name)
  const mark = clean(faction)[0] ?? '将'
  const key = mark + ':' + letters.join('')
  const cached = seals.get(key)
  if(cached) return cached
  const size = Math.min(58,Math.floor(180/Math.max(letters.length,1)))
  const lines = letters.map((ch,i)=>`<text x="100" y="${110 + (i-(letters.length-1)/2)*size*1.05 + size*.34}">${ch}</text>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="300" viewBox="0 0 200 250">
  <defs><linearGradient id="wash" x2=".16" y2="1"><stop stop-color="${pigments[mark]??'#42594f'}"/><stop offset="1" stop-color="#142822"/></linearGradient></defs>
  <path fill="url(#wash)" d="M0 0h200v250H0z"/>
  <circle cx="69" cy="66" r="39" fill="#fae9c4" opacity=".12"/>
  <path fill="#edd7ac" opacity=".1" d="M0 146 32 96 68 129 95 93 121 103 174 58 200 79V198H0Z"/>
  <path fill="#112925" opacity=".36" d="M0 170 31 144 74 169 104 146 129 154 164 118 200 126V250H0Z"/>
  <path stroke="#dbbc7e" fill="none" opacity=".84" d="M7 7h186v236H7zM12 26V12h14m148 0h14v14M12 224v14h14m148 0h14v-14"/>
  <g font-family="STKaiti,KaiTi,serif" font-weight="bold" fill="#fff1cf" font-size="${size}" text-anchor="middle">${lines}
  <rect x="139" y="61" width="27" height="30" rx="2" fill="#9b3f30" stroke="#e8c889"/>
  <text x="152.5" y="84" font-size="22">${mark}</text></g></svg>`
  const uri='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)
  if(seals.size<1024)seals.set(key,uri)
  return uri
}
