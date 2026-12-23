export interface SampleSheetDescriptor {
  id: string;
  title: string;
  composer: string;
  subtitle: string;
  filename: string;
  renderToPngDataUrl: () => string;
}

interface SampleNoteSpec {
  pos: number; // diatonic steps above bottom staff line (E4=0, F4=1, G4=2, A4=3, B4=4, C5=5, D5=6, E5=7, F5=8, G5=9)
  type: 'quarter' | 'half' | 'eighth';
  dotted?: boolean;
  sharp?: boolean;
}

function drawStaffSystem(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  clefText: string,
  timeTop: string,
  timeBottom: string,
  keySharpSteps: number[],
  measures: SampleNoteSpec[][]
) {
  const lineGap = 12;
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 1.4;

  // 5 staff lines
  for (let i = 0; i < 5; i++) {
    const ly = y + i * lineGap;
    ctx.beginPath();
    ctx.moveTo(x, ly);
    ctx.lineTo(x + width, ly);
    ctx.stroke();
  }

  // Left barline
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + 4 * lineGap);
  ctx.stroke();

  // Treble Clef
  ctx.fillStyle = '#111827';
  ctx.font = '56px Georgia, serif';
  ctx.fillText(clefText, x + 8, y + 45);

  let cursorX = x + 54;

  // Key signature sharps
  ctx.font = 'bold 20px Georgia, serif';
  keySharpSteps.forEach((step) => {
    const sy = y + 4 * lineGap - step * (lineGap / 2);
    ctx.fillText('♯', cursorX, sy + 7);
    cursorX += 13;
  });

  // Time signature
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText(timeTop, cursorX + 4, y + 19);
  ctx.fillText(timeBottom, cursorX + 4, y + 43);
  cursorX += 34;

  const usableW = x + width - cursorX - 12;
  const measureW = usableW / measures.length;

  measures.forEach((notes, mIdx) => {
    const mStart = cursorX + mIdx * measureW;
    const noteGap = measureW / (notes.length + 0.6);

    notes.forEach((n, nIdx) => {
      const nx = mStart + 18 + nIdx * noteGap;
      const ny = y + 4 * lineGap - n.pos * (lineGap / 2);

      if (n.pos <= -2) {
        // Ledger line at C4
        const c4y = y + 5 * lineGap;
        ctx.beginPath();
        ctx.moveTo(nx - 11, c4y);
        ctx.lineTo(nx + 11, c4y);
        ctx.stroke();
      }

      if (n.sharp) {
        ctx.font = 'bold 17px Georgia, serif';
        ctx.fillText('♯', nx - 17, ny + 6);
      }

      // Notehead
      ctx.save();
      ctx.translate(nx, ny);
      ctx.rotate(-0.28);
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.8, 4.8, 0, 0, Math.PI * 2);
      if (n.type === 'half') {
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fill();
      }
      ctx.restore();

      if (n.dotted) {
        ctx.beginPath();
        ctx.arc(nx + 11, ny - 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stem
      const stemDown = n.pos >= 4;
      ctx.beginPath();
      if (stemDown) {
        ctx.moveTo(nx - 6, ny);
        ctx.lineTo(nx - 6, ny + 34);
      } else {
        ctx.moveTo(nx + 6, ny);
        ctx.lineTo(nx + 6, ny - 34);
      }
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Eighth flag
      if (n.type === 'eighth') {
        ctx.beginPath();
        if (stemDown) {
          ctx.moveTo(nx - 6, ny + 34);
          ctx.quadraticCurveTo(nx + 6, ny + 26, nx + 4, ny + 15);
        } else {
          ctx.moveTo(nx + 6, ny - 34);
          ctx.quadraticCurveTo(nx + 17, ny - 24, nx + 14, ny - 14);
        }
        ctx.stroke();
      }
    });

    // Measure barline
    const bx = mStart + measureW;
    ctx.beginPath();
    ctx.lineWidth = mIdx === measures.length - 1 ? 2.6 : 1.4;
    ctx.moveTo(bx, y);
    ctx.lineTo(bx, y + 4 * lineGap);
    ctx.stroke();
  });
}

function renderOdeAnDieFreude(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1100;
  canvas.height = 500;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('Ode an die Freude (Thema)', 550, 56);
  ctx.textAlign = 'right';
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillText('Ludwig van Beethoven', 1030, 86);
  ctx.textAlign = 'left';
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('Moderato (♩ = 112)', 70, 86);

  // C major: E4=0, F4=1, G4=2, A4=3, B4=4, C5=5, D5=6, E5=7
  const line1: SampleNoteSpec[][] = [
    [
      { pos: 0, type: 'quarter' },
      { pos: 0, type: 'quarter' },
      { pos: 1, type: 'quarter' },
      { pos: 2, type: 'quarter' },
    ],
    [
      { pos: 2, type: 'quarter' },
      { pos: 1, type: 'quarter' },
      { pos: 0, type: 'quarter' },
      { pos: -1, type: 'quarter' },
    ],
    [
      { pos: -2, type: 'quarter' },
      { pos: -2, type: 'quarter' },
      { pos: -1, type: 'quarter' },
      { pos: 0, type: 'quarter' },
    ],
    [
      { pos: 0, type: 'quarter', dotted: true },
      { pos: -1, type: 'eighth' },
      { pos: -1, type: 'half' },
    ],
  ];

  const line2: SampleNoteSpec[][] = [
    [
      { pos: 0, type: 'quarter' },
      { pos: 0, type: 'quarter' },
      { pos: 1, type: 'quarter' },
      { pos: 2, type: 'quarter' },
    ],
    [
      { pos: 2, type: 'quarter' },
      { pos: 1, type: 'quarter' },
      { pos: 0, type: 'quarter' },
      { pos: -1, type: 'quarter' },
    ],
    [
      { pos: -2, type: 'quarter' },
      { pos: -2, type: 'quarter' },
      { pos: -1, type: 'quarter' },
      { pos: 0, type: 'quarter' },
    ],
    [
      { pos: -1, type: 'quarter', dotted: true },
      { pos: -2, type: 'eighth' },
      { pos: -2, type: 'half' },
    ],
  ];

  drawStaffSystem(ctx, 70, 150, 960, '𝄞', '4', '4', [], line1);
  drawStaffSystem(ctx, 70, 310, 960, '𝄞', '4', '4', [], line2);

  return canvas.toDataURL('image/png');
}

function renderMenuettG(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1100;
  canvas.height = 480;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('Menuett in G-Dur (BWV Anh. 114)', 550, 56);
  ctx.textAlign = 'right';
  ctx.font = 'italic 16px Georgia, serif';
  ctx.fillText('Christian Petzold / J. S. Bach', 1030, 86);
  ctx.textAlign = 'left';
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('Allegretto (♩ = 120)', 70, 86);

  // G major (F# on pos 8 = F5): D5=6, G4=2, A4=3, B4=4, C5=5, D5=6, E5=7, F#5=8, G5=9
  const line1: SampleNoteSpec[][] = [
    [
      { pos: 6, type: 'quarter' },
      { pos: 2, type: 'eighth' },
      { pos: 3, type: 'eighth' },
      { pos: 4, type: 'eighth' },
      { pos: 5, type: 'eighth' },
    ],
    [
      { pos: 6, type: 'quarter' },
      { pos: 2, type: 'quarter' },
      { pos: 2, type: 'quarter' },
    ],
    [
      { pos: 7, type: 'quarter' },
      { pos: 5, type: 'eighth' },
      { pos: 6, type: 'eighth' },
      { pos: 7, type: 'eighth' },
      { pos: 8, type: 'eighth' },
    ],
    [
      { pos: 9, type: 'quarter' },
      { pos: 2, type: 'quarter' },
      { pos: 2, type: 'quarter' },
    ],
  ];

  const line2: SampleNoteSpec[][] = [
    [
      { pos: 5, type: 'quarter' },
      { pos: 6, type: 'eighth' },
      { pos: 5, type: 'eighth' },
      { pos: 4, type: 'eighth' },
      { pos: 3, type: 'eighth' },
    ],
    [
      { pos: 4, type: 'quarter' },
      { pos: 5, type: 'eighth' },
      { pos: 4, type: 'eighth' },
      { pos: 3, type: 'eighth' },
      { pos: 2, type: 'eighth' },
    ],
    [
      { pos: 1, type: 'quarter' },
      { pos: 2, type: 'eighth' },
      { pos: 3, type: 'eighth' },
      { pos: 4, type: 'eighth' },
      { pos: 2, type: 'eighth' },
    ],
    [
      { pos: 3, type: 'half', dotted: true },
    ],
  ];

  drawStaffSystem(ctx, 70, 150, 960, '𝄞', '3', '4', [8], line1);
  drawStaffSystem(ctx, 70, 305, 960, '𝄞', '3', '4', [8], line2);

  return canvas.toDataURL('image/png');
}

export const SAMPLE_SHEETS: SampleSheetDescriptor[] = [
  {
    id: 'ode',
    title: 'Ode an die Freude (C-Dur, 4/4)',
    composer: 'L. van Beethoven',
    subtitle: '8 Takte · Viertel, punktierte Viertel, Achtel & Halbe',
    filename: 'ode_an_die_freude.png',
    renderToPngDataUrl: renderOdeAnDieFreude,
  },
  {
    id: 'menuett',
    title: 'Menuett in G-Dur (1 Kreuz, 3/4)',
    composer: 'Petzold / Bach',
    subtitle: '8 Takte · G-Dur Vorzeichen, Viertel- & Achtelketten',
    filename: 'menuett_g_dur.png',
    renderToPngDataUrl: renderMenuettG,
  },
];
