import sharp from 'sharp';

const palettes = [
  ['#132e42', '#ffeacc', '#fa895f'], ['#f4e5c7', '#1e3b37', '#248577'],
  ['#30224a', '#ffedda', '#ed87a5'], ['#f7bf58', '#201c34', '#cd452b'],
  ['#153e39', '#ffefcd', '#8fc9ad']
];

function escapeXml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

// Typeset an original PNG from the local demo data, without downloading artwork.
export function renderCover(book, index) {
  const [paper, ink, accent] = palettes[index % palettes.length];
  const lines = [];
  const width = book.title.length > 40 ? 20 : 14;
  for (const word of book.title.split(' ')) {
    if (lines.length && lines.at(-1).length + word.length < width) lines[lines.length - 1] += ' ' + word;
    else lines.push(word);
  }
  const art = Array.from({ length: 12 }, (_, i) => {
    const angle = i * (5 + index);
    const shape = index % 2 ? '<rect x="-110" y="-77" width="220" height="154" rx="16"/>' :
      '<ellipse rx="124" ry="58"/>';
    return '<g transform="rotate(' + angle + ')">' + shape + '</g>';
  }).join('');
  const fontSize = Math.min(50, Math.floor(580 / Math.max(...lines.map(line => line.length))), Math.floor(175 / lines.length));
  const authorSize = Math.min(27, Math.floor(610 / book.author.length));
  const headings = lines.map((line, i) =>
    '<text x="36" y="' + (125 + i * (fontSize + 6)) + '">' + escapeXml(line) + '</text>').join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720">
    <rect width="480" height="720" fill="${paper}"/>
    <g fill="${ink}" font-family="sans-serif">
      <text x="36" y="50" font-size="17" letter-spacing="3">SCHOLARNET</text>
      <text x="444" y="50" text-anchor="end" font-size="18">${String(index + 1).padStart(2,'0')}</text>
      <path d="M36 70H444 M36 610H444" stroke="${ink}"/>
      <g font-size="${fontSize}" font-family="serif" font-weight="bold">${headings}</g>
      <g transform="translate(240 440)" stroke="${accent}" stroke-width="3" fill="none">${art}</g>
      <text x="36" y="662" font-size="${authorSize}">${escapeXml(book.author)}</text>
    </g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
