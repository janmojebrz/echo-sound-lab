import { DNA_SLICE_COUNT, SoundDNASpecimen } from '../../audio/OfflineDNAAnalyzer';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSpecimenPNG(specimen: SoundDNASpecimen): Promise<void> {
  return new Promise((resolve) => {
    const size = 3840;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve();
      return;
    }

    const cx = size / 2;
    const cy = size / 2;
    const unit = size * 0.145; // Maps 2.65 world radius to ~1475px

    // Obsidian background
    ctx.fillStyle = '#060608';
    ctx.fillRect(0, 0, size, size);

    // Swiss-grid archival margin frame
    const margin = 160;
    ctx.strokeStyle = 'rgba(234, 234, 230, 0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(margin, margin, size - margin * 2, size - margin * 2);

    // Header engraved metadata
    ctx.fillStyle = '#EAEAE6';
    ctx.font = '600 48px "Inter", "Helvetica Neue", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('ECHO  //  ACOUSTIC SPECIMEN', margin + 64, margin + 104);

    ctx.fillStyle = '#8A8A82';
    ctx.font = '500 34px "JetBrains Mono", "SF Mono", monospace';
    ctx.fillText(
      `SOURCE: ${specimen.label.toUpperCase()}`,
      margin + 64,
      margin + 162
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#E5A93C';
    ctx.fillText(`ID // ${specimen.id}`, size - margin - 64, margin + 104);
    ctx.fillStyle = '#8A8A82';
    ctx.fillText(
      `360 POLAR SLICES  •  ${specimen.sampleRate} HZ`,
      size - margin - 64,
      margin + 162
    );

    // Concentric graticule circles
    const radii = [0.68, 1.25, 1.85, 2.35, 2.65];
    ctx.strokeStyle = 'rgba(234, 234, 230, 0.14)';
    ctx.lineWidth = 2;
    for (const r of radii) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * unit, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Degree ticks & labels
    const degLabels = ['0°', '90°', '180°', '270°'];
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2 - Math.PI * 0.5;
      const isMajor = i % 18 === 0;
      const r0 = 2.65 * unit;
      const r1 = (isMajor ? 2.74 : 2.69) * unit;
      ctx.strokeStyle = isMajor
        ? 'rgba(234, 234, 230, 0.48)'
        : 'rgba(234, 234, 230, 0.18)';
      ctx.lineWidth = isMajor ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();

      if (isMajor) {
        const label = degLabels[i / 18];
        ctx.fillStyle = '#8A8A82';
        ctx.font = '500 30px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          label,
          cx + Math.cos(a) * 2.83 * unit,
          cy + Math.sin(a) * 2.83 * unit
        );
      }
    }

    // 360 Spectral Density Filaments
    ctx.lineWidth = 2.5;
    for (let i = 0; i < DNA_SLICE_COUNT; i++) {
      const s = specimen.slices[i];
      const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
      const rIn = (1.25 - (s.subBass * 0.25 + s.bass * 0.22)) * unit;
      const rOut =
        (1.25 + (s.mid * 0.36 + s.treble * 0.4 + s.rms * 0.22)) * unit;
      const alpha = 0.28 + s.rms * 0.62;
      ctx.strokeStyle = `rgba(234, 234, 230, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
      ctx.stroke();
    }

    // MFCC Timbral Contour Curves (3 layers)
    const layers: Array<{
      baseR: number;
      amp: number;
      idxA: number;
      idxB: number;
      color: string;
      width: number;
    }> = [
      { baseR: 0.58, amp: 0.16, idxA: 0, idxB: 1, color: '#EAEAE6', width: 3.5 },
      { baseR: 0.88, amp: 0.2, idxA: 2, idxB: 3, color: '#6C8EA4', width: 3.0 },
      { baseR: 1.92, amp: 0.22, idxA: 4, idxB: 5, color: 'rgba(234,234,230,0.65)', width: 2.5 },
    ];

    for (const layer of layers) {
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.width;
      ctx.beginPath();
      for (let i = 0; i <= DNA_SLICE_COUNT; i++) {
        const s = specimen.slices[i % DNA_SLICE_COUNT];
        const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
        const mod = s.mfcc[layer.idxA] * 0.65 + s.mfcc[layer.idxB] * 0.35;
        const r = (layer.baseR + mod * layer.amp) * unit;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Transient & Centroid Needle Array
    for (let i = 0; i < DNA_SLICE_COUNT; i++) {
      const s = specimen.slices[i];
      const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
      const r0 = 2.08 * unit;
      const r1 = (2.12 + s.spectralCentroid * 0.4 + s.transientSpike * 0.24) * unit;
      const isTransient = s.transientSpike > 0.38;
      ctx.strokeStyle = isTransient
        ? 'rgba(229, 169, 60, 0.92)'
        : 'rgba(234, 234, 230, 0.42)';
      ctx.lineWidth = isTransient ? 3.5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Bottom engraved telemetry strip
    const footY = size - margin - 72;
    ctx.strokeStyle = 'rgba(234, 234, 230, 0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(margin + 64, footY - 64);
    ctx.lineTo(size - margin - 64, footY - 64);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#EAEAE6';
    ctx.font = '500 32px "JetBrains Mono", monospace';
    const stats = [
      `DURATION: ${specimen.durationSec.toFixed(2)}s`,
      `PEAK HZ: ${specimen.peakFrequencyHz.toFixed(1)} Hz`,
      `MEAN CENTROID: ${Math.round(specimen.meanCentroidHz)} Hz`,
      `HARMONIC: ${specimen.harmonicRatio.toFixed(1)}%`,
      `DYN RANGE: ${specimen.dynamicRangeDb.toFixed(1)} dB`,
    ];
    const colW = (size - margin * 2 - 128) / stats.length;
    stats.forEach((txt, idx) => {
      ctx.fillText(txt, margin + 64 + idx * colW, footY);
    });

    canvas.toBlob((blob) => {
      if (blob) {
        triggerDownload(blob, `echo-dna-${specimen.id.toLowerCase()}.png`);
      }
      resolve();
    }, 'image/png');
  });
}

export function exportSpecimenSVG(specimen: SoundDNASpecimen): void {
  const size = 1200;
  const cx = size / 2;
  const cy = size / 2;
  const unit = size * 0.145;
  const margin = 50;

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`
  );
  lines.push(`<rect width="${size}" height="${size}" fill="#060608"/>`);
  lines.push(
    `<rect x="${margin}" y="${margin}" width="${size - margin * 2}" height="${size - margin * 2}" fill="none" stroke="rgba(234,234,230,0.22)" stroke-width="1"/>`
  );

  // Header metadata
  lines.push(
    `<text x="${margin + 20}" y="${margin + 32}" fill="#EAEAE6" font-family="Inter, Helvetica, sans-serif" font-size="15" font-weight="600" letter-spacing="3">ECHO // ACOUSTIC SPECIMEN</text>`
  );
  lines.push(
    `<text x="${margin + 20}" y="${margin + 52}" fill="#8A8A82" font-family="JetBrains Mono, monospace" font-size="11">SOURCE: ${escapeXml(specimen.label.toUpperCase())}</text>`
  );
  lines.push(
    `<text x="${size - margin - 20}" y="${margin + 32}" text-anchor="end" fill="#E5A93C" font-family="JetBrains Mono, monospace" font-size="12">ID // ${specimen.id}</text>`
  );
  lines.push(
    `<text x="${size - margin - 20}" y="${margin + 52}" text-anchor="end" fill="#8A8A82" font-family="JetBrains Mono, monospace" font-size="11">360 POLAR SLICES • ${specimen.sampleRate} HZ</text>`
  );

  // Graticule circles
  for (const r of [0.68, 1.25, 1.85, 2.35, 2.65]) {
    lines.push(
      `<circle cx="${cx}" cy="${cy}" r="${(r * unit).toFixed(2)}" fill="none" stroke="rgba(234,234,230,0.14)" stroke-width="0.75"/>`
    );
  }

  // Spectral filaments
  for (let i = 0; i < DNA_SLICE_COUNT; i++) {
    const s = specimen.slices[i];
    const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
    const rIn = (1.25 - (s.subBass * 0.25 + s.bass * 0.22)) * unit;
    const rOut = (1.25 + (s.mid * 0.36 + s.treble * 0.4 + s.rms * 0.22)) * unit;
    const x1 = (cx + Math.cos(a) * rIn).toFixed(2);
    const y1 = (cy + Math.sin(a) * rIn).toFixed(2);
    const x2 = (cx + Math.cos(a) * rOut).toFixed(2);
    const y2 = (cy + Math.sin(a) * rOut).toFixed(2);
    const alpha = (0.28 + s.rms * 0.62).toFixed(2);
    lines.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="rgba(234,234,230,${alpha})" stroke-width="0.9"/>`
    );
  }

  // MFCC contour paths
  const layers = [
    { baseR: 0.58, amp: 0.16, idxA: 0, idxB: 1, color: '#EAEAE6', width: '1.2' },
    { baseR: 0.88, amp: 0.2, idxA: 2, idxB: 3, color: '#6C8EA4', width: '1.0' },
    { baseR: 1.92, amp: 0.22, idxA: 4, idxB: 5, color: 'rgba(234,234,230,0.65)', width: '0.9' },
  ];
  for (const layer of layers) {
    const pts: string[] = [];
    for (let i = 0; i < DNA_SLICE_COUNT; i++) {
      const s = specimen.slices[i];
      const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
      const mod = s.mfcc[layer.idxA] * 0.65 + s.mfcc[layer.idxB] * 0.35;
      const r = (layer.baseR + mod * layer.amp) * unit;
      const x = (cx + Math.cos(a) * r).toFixed(2);
      const y = (cy + Math.sin(a) * r).toFixed(2);
      pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
    }
    lines.push(
      `<path d="${pts.join(' ')} Z" fill="none" stroke="${layer.color}" stroke-width="${layer.width}"/>`
    );
  }

  // Transient & centroid needles
  for (let i = 0; i < DNA_SLICE_COUNT; i++) {
    const s = specimen.slices[i];
    const a = (i / DNA_SLICE_COUNT) * Math.PI * 2 - Math.PI * 0.5;
    const r0 = 2.08 * unit;
    const r1 = (2.12 + s.spectralCentroid * 0.4 + s.transientSpike * 0.24) * unit;
    const isTransient = s.transientSpike > 0.38;
    const x1 = (cx + Math.cos(a) * r0).toFixed(2);
    const y1 = (cy + Math.sin(a) * r0).toFixed(2);
    const x2 = (cx + Math.cos(a) * r1).toFixed(2);
    const y2 = (cy + Math.sin(a) * r1).toFixed(2);
    const stroke = isTransient ? '#E5A93C' : 'rgba(234,234,230,0.42)';
    const w = isTransient ? '1.2' : '0.75';
    lines.push(
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"/>`
    );
  }

  // Footer telemetry
  const footY = size - margin - 22;
  lines.push(
    `<text x="${margin + 20}" y="${footY}" fill="#EAEAE6" font-family="JetBrains Mono, monospace" font-size="11">DURATION: ${specimen.durationSec.toFixed(2)}s  |  PEAK: ${specimen.peakFrequencyHz.toFixed(1)} Hz  |  CENTROID: ${Math.round(specimen.meanCentroidHz)} Hz  |  HARMONIC: ${specimen.harmonicRatio.toFixed(1)}%  |  RANGE: ${specimen.dynamicRangeDb.toFixed(1)} dB</text>`
  );
  lines.push('</svg>');

  const blob = new Blob([lines.join('\n')], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `echo-dna-${specimen.id.toLowerCase()}.svg`);
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
