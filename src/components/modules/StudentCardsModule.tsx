import React, { useEffect, useState } from 'react';
import { Printer, QrCode, FlipHorizontal2, Columns2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { DEFAULT_FEMALE_PHOTO, DEFAULT_LOGO, DEFAULT_MALE_PHOTO } from '../../lib/format';
import type { AcademicYear, Rombel, SchoolProfile, StudentFull } from '../../types';
import { useToast } from '../ui/ToastProvider';

type CardTemplate = 'emerald-modern' | 'navy-classic' | 'maroon-classic' | 'obsidian-dark' | 'slate-soft';
type ViewMode = 'both' | 'front' | 'back';

// Standard Code 39 patterns (n = narrow, w = wide; alternating bar/space starting with bar)
const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw', '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn', '9': 'nnwwnnwnn', 'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw',
  'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn', 'F': 'nnwnwwnnn',
  'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww',
  'O': 'wnnnwnnwn', 'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn',
  'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn', 'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw',
  'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn', 'Z': 'nwwnwnnnn',
  '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn',
};

function Barcode39({ value, className }: { value: string; className?: string }) {
  const clean = value.toUpperCase().replace(/[^0-9A-Z\-. ]/g, '').slice(0, 20) || '000000';
  const encoded = `*${clean}*`;
  const narrow = 1.25;
  const wide = 3.2;
  let x = 4;
  const bars: Array<{ x: number; w: number }> = [];

  for (let i = 0; i < encoded.length; i++) {
    const pattern = CODE39_MAP[encoded[i]] || CODE39_MAP['-'];
    for (let j = 0; j < pattern.length; j++) {
      const w = pattern[j] === 'w' ? wide : narrow;
      if (j % 2 === 0) bars.push({ x, w });
      x += w;
    }
    x += narrow;
  }

  return (
    <svg
      viewBox={`0 0 ${x + 4} 34`}
      className={className || 'w-full h-7'}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode ${clean}`}
    >
      <rect x="0" y="0" width={x + 4} height="34" fill="#FFFFFF" />
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y="1" width={b.w} height="32" fill="#0F172A" />
      ))}
    </svg>
  );
}

/**
 * Strips near-white background pixels from uploaded stamp/signature images so
 * they render directly on the card without any rectangular white wrapper box.
 */
function CleanInkImage({
  src,
  alt,
  className,
  onDark,
}: {
  src: string;
  alt: string;
  className: string;
  onDark: boolean;
}) {
  const [processed, setProcessed] = useState<string>(src);

  useEffect(() => {
    let active = true;
    setProcessed(src);
    if (!src || !src.startsWith('data:image/')) return;

    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) return;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        let changed = false;
        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a === 0) continue;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          // Remove near-white paper background smoothly
          if (lum > 230 || (r > 205 && g > 205 && b > 205)) {
            data[i + 3] = 0;
            changed = true;
          } else if (lum > 185) {
            data[i + 3] = Math.round(a * ((230 - lum) / 45));
            changed = true;
          }
        }

        if (changed && active) {
          ctx.putImageData(imgData, 0, 0);
          setProcessed(canvas.toDataURL('image/png'));
        }
      } catch {
        // Fallback silently to original src
      }
    };
    img.src = src;
    return () => {
      active = false;
    };
  }, [src]);

  return (
    <img
      src={processed}
      alt={alt}
      className={`${className} ${onDark ? 'drop-shadow-[0_0_1.5px_rgba(255,255,255,0.95)]' : ''}`}
    />
  );
}

const THEME_OPTIONS: Array<{ id: CardTemplate; label: string; dot: string }> = [
  { id: 'navy-classic', label: 'Navy', dot: 'bg-[#0F2540]' },
  { id: 'emerald-modern', label: 'Hijau', dot: 'bg-[#065F46]' },
  { id: 'maroon-classic', label: 'Marun', dot: 'bg-[#7F1D1D]' },
  { id: 'obsidian-dark', label: 'Hitam', dot: 'bg-[#18181B]' },
  { id: 'slate-soft', label: 'Biru Lembut', dot: 'bg-[#CBD5E1]' },
];

export function StudentCardsModule({
  school,
  activeYear,
}: {
  school: SchoolProfile | null;
  activeYear: AcademicYear | null;
}) {
  const { notify } = useToast();
  const [rombels, setRombels] = useState<Rombel[]>([]);
  const [students, setStudents] = useState<StudentFull[]>([]);
  const [filterRombel, setFilterRombel] = useState('');
  const [selectedId, setSelectedId] = useState<string>('all');
  const [template, setTemplate] = useState<CardTemplate>('emerald-modern');
  const [viewMode, setViewMode] = useState<ViewMode>('both');
  const [perPageCols, setPerPageCols] = useState<1 | 2>(1);
  const [qrMap, setQrMap] = useState<Record<number, { qr: string; card_number: string }>>({});
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    apiFetch<{ rombels: Rombel[] }>('/api/meta/classes-rombels').then((res) => {
      setRombels(res.rombels);
      if (res.rombels[0]) setFilterRombel(String(res.rombels[0].id));
    });
  }, []);

  useEffect(() => {
    const url = filterRombel ? `/api/students?rombel_id=${filterRombel}&limit=100` : '/api/students?limit=100';
    apiFetch<{ items: StudentFull[] }>(url).then((res) => {
      setStudents(res.items);
      setSelectedId('all');
    });
  }, [filterRombel]);

  const cardsToShow = selectedId === 'all' ? students : students.filter((s) => String(s.id) === selectedId);

  const generateQRs = async () => {
    if (!cardsToShow.length) return;
    setGenerating(true);
    try {
      const res = await apiFetch<Record<number, { qr: string; card_number: string }>>('/api/cards/batch-qr', {
        method: 'POST',
        body: JSON.stringify({ student_ids: cardsToShow.map((c) => c.id), template }),
      });
      setQrMap((prev) => ({ ...prev, ...res }));
      notify('success', 'QR Code Siap', `${Object.keys(res).length} kartu pelajar digital telah disiapkan.`);
    } catch (err) {
      notify('error', 'Gagal Membuat QR', err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (cardsToShow.length > 0 && !qrMap[cardsToShow[0].id]) {
      generateQRs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students]);

  const themeClasses = (tpl: CardTemplate) => {
    if (tpl === 'emerald-modern') {
      return {
        isDark: true,
        bg: 'bg-gradient-to-br from-[#022C22] via-[#065F46] to-[#047857] text-white',
        backBg: 'bg-gradient-to-br from-[#064E3B] via-[#045B44] to-[#022C22] text-white',
        accent: 'text-amber-300',
        label: 'text-emerald-200',
        sub: 'text-emerald-100/85',
        divider: 'border-white/20',
        border: 'border-emerald-900',
        headerBar: 'bg-gradient-to-r from-[#022C22]/90 via-[#044734]/80 to-transparent',
        photoRing: 'border-emerald-100/90',
        numBadge: 'bg-amber-300/20 text-amber-200',
      };
    }
    if (tpl === 'maroon-classic') {
      return {
        isDark: true,
        bg: 'bg-gradient-to-br from-[#450A0A] via-[#7F1D1D] to-[#991B1B] text-white',
        backBg: 'bg-gradient-to-br from-[#7F1D1D] via-[#5C1212] to-[#3B0808] text-white',
        accent: 'text-amber-300',
        label: 'text-rose-200',
        sub: 'text-rose-100/85',
        divider: 'border-white/20',
        border: 'border-rose-950',
        headerBar: 'bg-gradient-to-r from-[#3B0808]/90 via-[#5C1212]/80 to-transparent',
        photoRing: 'border-rose-100/90',
        numBadge: 'bg-amber-300/20 text-amber-200',
      };
    }
    if (tpl === 'obsidian-dark') {
      return {
        isDark: true,
        bg: 'bg-gradient-to-br from-[#09090B] via-[#18181B] to-[#27272A] text-white',
        backBg: 'bg-gradient-to-br from-[#27272A] via-[#18181B] to-[#09090B] text-white',
        accent: 'text-amber-300',
        label: 'text-zinc-300',
        sub: 'text-zinc-300/85',
        divider: 'border-white/20',
        border: 'border-zinc-900',
        headerBar: 'bg-gradient-to-r from-black/80 via-zinc-900/75 to-transparent',
        photoRing: 'border-zinc-200/90',
        numBadge: 'bg-amber-300/20 text-amber-200',
      };
    }
    if (tpl === 'slate-soft') {
      return {
        isDark: false,
        bg: 'bg-gradient-to-br from-[#E2E8F0] via-[#EFF6FF] to-[#DBEAFE] text-[#0F2540]',
        backBg: 'bg-gradient-to-br from-[#DBEAFE] via-[#E2E8F0] to-[#CBD5E1] text-[#0F2540]',
        accent: 'text-[#047857]',
        label: 'text-[#1E4270]',
        sub: 'text-slate-600',
        divider: 'border-[#0F2540]/15',
        border: 'border-slate-300',
        headerBar: 'bg-gradient-to-r from-[#0F2540]/10 via-[#1E4270]/5 to-transparent',
        photoRing: 'border-white',
        numBadge: 'bg-[#0F2540]/10 text-[#0F2540]',
      };
    }
    // navy-classic
    return {
      isDark: true,
      bg: 'bg-gradient-to-br from-[#061224] via-[#0F2540] to-[#1E4270] text-white',
      backBg: 'bg-gradient-to-br from-[#173358] via-[#0F2540] to-[#061224] text-white',
      accent: 'text-amber-300',
      label: 'text-sky-200',
      sub: 'text-slate-200/85',
      divider: 'border-white/20',
      border: 'border-[#0A1A2F]',
      headerBar: 'bg-gradient-to-r from-[#061224]/90 via-[#0F2540]/80 to-transparent',
      photoRing: 'border-white/90',
      numBadge: 'bg-amber-300/20 text-amber-200',
    };
  };

  const formatTTLDate = (raw?: string) => {
    if (!raw) return '-';
    return raw.slice(0, 10);
  };

  const yearLabel = activeYear?.year_name || '2025/2026';

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Pencetakan Kartu Tanda Siswa (CR-80)</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Tata letak depan & belakang berwarna dengan QR Code 2D, Barcode 1D, tanda tangan kepala, dan stempel madrasah.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={generateQRs}
            disabled={generating}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F2540] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-4 h-4" />
            <span>{generating ? 'Memproses...' : 'Perbarui QR Code'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Sekarang</span>
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Filter Rombel</label>
            <select value={filterRombel} onChange={(e) => setFilterRombel(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="">Semua Siswa</option>
              {rombels.map((r) => <option key={r.id} value={r.id}>{r.rombel_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Siswa</label>
            <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
              <option value="all">Semua ({students.length} kartu)</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.nis})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tampilan Kartu</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('both')}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer ${viewMode === 'both' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
              >
                <Columns2 className="w-3.5 h-3.5" /> Keduanya
              </button>
              <button
                type="button"
                onClick={() => setViewMode('front')}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer ${viewMode === 'front' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
              >
                Depan
              </button>
              <button
                type="button"
                onClick={() => setViewMode('back')}
                className={`px-2 py-1.5 text-[11px] font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer ${viewMode === 'back' ? 'bg-white text-[#0F2540] shadow-sm' : 'text-slate-600'}`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" /> Belakang
              </button>
            </div>
          </div>
          {viewMode !== 'both' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tata Letak Baris</label>
              <select value={String(perPageCols)} onChange={(e) => setPerPageCols(Number(e.target.value) as 1 | 2)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="2">2 Kartu per Baris</option>
                <option value="1">1 Kartu per Baris</option>
              </select>
            </div>
          )}
        </div>

        {/* Color Theme Swatches */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600 mr-1">Warna Kartu (Depan & Belakang):</span>
            {THEME_OPTIONS.map((opt) => {
              const active = template === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTemplate(opt.id)}
                  className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-all ${
                    active
                      ? 'border-[#0F2540] bg-slate-50 text-[#0F2540] ring-2 ring-[#0F2540]/15'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span className={`w-4 h-4 rounded-full border border-black/15 ${opt.dot}`} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500">
            Ukuran standar CR-80 (85,6 × 54 mm)
          </p>
        </div>
      </div>

      {/* Cards Preview / Print Sheet */}
      <div
        className={`grid gap-6 ${
          viewMode === 'both'
            ? 'grid-cols-1'
            : perPageCols === 2
              ? 'grid-cols-1 xl:grid-cols-2'
              : 'grid-cols-1 max-w-md mx-auto'
        }`}
      >
        {cardsToShow.map((st) => {
          const th = themeClasses(template);
          const qrInfo = qrMap[st.id];
          const addressShort = [st.address?.village, st.address?.city || school?.city]
            .filter(Boolean)
            .join(', ') || '-';
          const barcodeVal = st.nisn || st.nis;

          const frontCard = (
            <div
              className={`w-full max-w-[380px] aspect-[1.586/1] print:w-[85.6mm] print:h-[54mm] print:max-w-none rounded-xl border ${th.border} ${th.bg} shadow-md print:shadow-none overflow-hidden flex flex-col justify-between relative`}
            >
              {/* Subtle geometric accent */}
              <div className="pointer-events-none absolute -right-10 -top-10 w-32 h-32 rounded-full bg-white/[0.04]" />
              <div className="pointer-events-none absolute -left-8 -bottom-10 w-28 h-28 rounded-full bg-white/[0.03]" />

              {/* Top Header */}
              <div className={`${th.headerBar} px-2.5 py-1.5 sm:px-3 flex items-center gap-2 border-b ${th.divider} relative z-10 shrink-0`}>
                <div className="w-6 h-6 sm:w-7 sm:h-7 rounded bg-white p-0.5 shrink-0 shadow-sm">
                  <img
                    src={school?.logo_url || DEFAULT_LOGO}
                    alt="Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 leading-tight">
                  <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide truncate">
                    {school?.name || 'MTs Negeri 1 Nusantara'}
                  </p>
                  <p className={`text-[7px] sm:text-[8px] truncate ${th.sub}`}>
                    NPSN: {school?.npsn || '-'}{school?.city ? ` · ${school.city}` : ''}
                  </p>
                </div>
              </div>

              {/* Card Body */}
              <div className="px-2.5 pt-1 pb-1.5 sm:px-3 sm:pb-2 flex-1 flex flex-col justify-between relative z-10 min-h-0">
                {/* Title row */}
                <div className="flex items-center justify-between gap-2 pb-0.5 shrink-0">
                  <p className={`text-[7.5px] sm:text-[8.5px] font-extrabold uppercase tracking-wider ${th.accent}`}>
                    Kartu Tanda Siswa
                  </p>
                  <p className="text-[7px] sm:text-[8px] font-bold tracking-wide opacity-90 font-mono">
                    TP {yearLabel}
                  </p>
                </div>

                {/* Compact Photo + Student Info */}
                <div className="flex items-center gap-2.5 shrink-0">
                  <img
                    src={st.photo_url || (st.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                    alt={st.full_name}
                    referrerPolicy="no-referrer"
                    className={`w-[48px] h-[58px] sm:w-[54px] sm:h-[66px] object-cover rounded border-[1.5px] ${th.photoRing} shrink-0 bg-slate-200 shadow-sm`}
                  />
                  <div className="flex-1 min-w-0 leading-tight">
                    <p className="text-[10.5px] sm:text-[11.5px] font-extrabold uppercase tracking-tight leading-tight truncate mb-0.5">
                      {st.full_name}
                    </p>
                    <table className="w-full text-[7.5px] sm:text-[8.2px] leading-[1.26]">
                      <tbody>
                        <tr>
                          <td className={`w-[42px] sm:w-[46px] font-semibold align-top ${th.label}`}>NIS/NISN</td>
                          <td className="w-1.5 align-top opacity-75">:</td>
                          <td className="font-mono font-semibold tabular-nums truncate">
                            {st.nis}{st.nisn ? ` / ${st.nisn}` : ''}
                          </td>
                        </tr>
                        <tr>
                          <td className={`font-semibold align-top ${th.label}`}>Kelas</td>
                          <td className="align-top opacity-75">:</td>
                          <td className="font-semibold truncate">{st.rombel_name || '-'}</td>
                        </tr>
                        <tr>
                          <td className={`font-semibold align-top ${th.label}`}>TTL</td>
                          <td className="align-top opacity-75">:</td>
                          <td className="truncate">
                            {st.birth_place || '-'}{st.birth_date ? `, ${formatTTLDate(st.birth_date)}` : ''}
                          </td>
                        </tr>
                        <tr>
                          <td className={`font-semibold align-top ${th.label}`}>Alamat</td>
                          <td className="align-top opacity-75">:</td>
                          <td className="truncate">{addressShort}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Bottom Row: Enlarged QR Verification (Left) + Boxless Signature & Stamp (Right) */}
                <div className="flex items-end justify-between gap-2 pt-1 shrink-0">
                  {/* Enlarged QR Block */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-[54px] h-[54px] sm:w-[62px] sm:h-[62px] bg-white rounded-md p-[3px] shrink-0 shadow-sm flex items-center justify-center">
                      {qrInfo?.qr ? (
                        <img src={qrInfo.qr} alt="QR Identitas" className="w-full h-full object-contain" />
                      ) : (
                        <QrCode className="w-8 h-8 text-[#0F2540]" />
                      )}
                    </div>
                    <div className="leading-tight min-w-0">
                      <p className={`text-[6.8px] sm:text-[7.5px] font-extrabold uppercase tracking-wide ${th.accent}`}>
                        Scan Verifikasi
                      </p>
                      <p className="text-[6.8px] sm:text-[7.2px] font-mono opacity-95 truncate mt-0.5">
                        NISN: {st.nisn || st.nis}
                      </p>
                      <p className={`text-[6px] sm:text-[6.5px] ${th.sub} mt-0.5`}>KTA Digital Resmi</p>
                    </div>
                  </div>

                  {/* Signature & Stamp Block — directly on card, zero wrapper box */}
                  <div className="text-center shrink-0 flex flex-col items-center">
                    <p className="text-[6.5px] sm:text-[7px] opacity-90 leading-none">
                      {school?.principal_signature_text || 'Kepala Sekolah/Madrasah'},
                    </p>
                    {(school?.school_stamp_url || school?.principal_signature_url) ? (
                      <div className="inline-flex items-center justify-center h-[30px] sm:h-[34px] my-0.5">
                        {school?.school_stamp_url && (
                          <CleanInkImage
                            src={school.school_stamp_url}
                            alt="Stempel Madrasah"
                            onDark={th.isDark}
                            className="h-[30px] w-[30px] sm:h-[34px] sm:w-[34px] object-contain opacity-95 shrink-0"
                          />
                        )}
                        {school?.principal_signature_url && (
                          <CleanInkImage
                            src={school.principal_signature_url}
                            alt="Tanda Tangan Kepala"
                            onDark={th.isDark}
                            className={`h-[26px] sm:h-[30px] max-w-[70px] sm:max-w-[78px] object-contain shrink-0 ${
                              school?.school_stamp_url ? '-ml-3.5' : ''
                            }`}
                          />
                        )}
                      </div>
                    ) : (
                      <div className="h-[22px]" />
                    )}
                    <p className="text-[7px] sm:text-[7.8px] font-extrabold underline leading-tight whitespace-nowrap">
                      {school?.principal_name || 'Kepala Sekolah'}
                    </p>
                    {school?.principal_nip && (
                      <p className={`text-[5.5px] sm:text-[6px] font-mono leading-none whitespace-nowrap mt-0.5 ${th.sub}`}>
                        NIP. {school.principal_nip}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );

          const backCard = (
            <div
              className={`w-full max-w-[380px] aspect-[1.586/1] print:w-[85.6mm] print:h-[54mm] print:max-w-none rounded-xl border ${th.border} ${th.backBg} shadow-md print:shadow-none overflow-hidden flex flex-col justify-between p-2.5 sm:p-3 relative`}
            >
              {/* Subtle decorative glow matching theme */}
              <div className="pointer-events-none absolute -right-12 -bottom-12 w-36 h-36 rounded-full bg-white/[0.05]" />
              <div className="pointer-events-none absolute -left-8 -top-8 w-20 h-20 rounded-full bg-white/[0.04]" />

              <div className="relative z-10 min-h-0">
                <div className={`text-center border-b ${th.divider} pb-1`}>
                  <p className={`text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider ${th.accent}`}>
                    Ketentuan & Tata Tertib Kartu
                  </p>
                </div>
                <ol className={`text-[7.2px] sm:text-[8px] mt-1.5 space-y-[3px] sm:space-y-1 leading-[1.25] ${th.sub}`}>
                  {[
                    `Kartu ini adalah tanda identitas resmi siswa ${school?.name || 'Sekolah/Madrasah'}.`,
                    'Wajib dibawa setiap hari saat kegiatan pembelajaran dan ujian.',
                    'Berlaku sebagai kartu perpustakaan, laboratorium, dan absensi digital.',
                    'Dilarang merusak, meminjamkan, atau memalsukan kartu ini.',
                    'Jika hilang segera melapor ke bagian Tata Usaha (TU).',
                  ].map((text, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className={`w-3 h-3 sm:w-3.5 sm:h-3.5 rounded-full text-[6.5px] sm:text-[7px] font-bold flex items-center justify-center shrink-0 mt-[1px] ${th.numBadge}`}>
                        {idx + 1}
                      </span>
                      <span>{text}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Bottom: 1D Barcode (Left) + School Contact (Right) */}
              <div className={`relative z-10 flex items-end justify-between gap-2 pt-1.5 border-t ${th.divider} shrink-0`}>
                <div className="w-[54%] bg-white rounded px-1.5 py-1 shadow-sm">
                  <Barcode39 value={barcodeVal} className="w-full h-[20px] sm:h-[24px]" />
                  <p className="text-[6px] sm:text-[6.5px] font-mono text-slate-700 text-center tracking-wider mt-0.5 truncate leading-none">
                    {st.nis}{st.nisn ? ` - ${st.nisn}` : ''}
                  </p>
                </div>
                <div className={`text-right text-[6.2px] sm:text-[7px] leading-snug max-w-[44%] ${th.sub}`}>
                  <p className="font-bold truncate">{school?.name}</p>
                  <p className="line-clamp-2">{school?.address}{school?.city ? `, ${school.city}` : ''}</p>
                  {school?.phone && <p className="font-mono mt-0.5">Telp: {school.phone}</p>}
                </div>
              </div>
            </div>
          );

          return (
            <div
              key={st.id}
              className={`print-break-inside-avoid flex items-center justify-center gap-4 ${
                viewMode === 'both' ? 'flex-col md:flex-row' : 'flex-col'
              }`}
            >
              {(viewMode === 'both' || viewMode === 'front') && frontCard}
              {(viewMode === 'both' || viewMode === 'back') && backCard}
            </div>
          );
        })}
      </div>
    </div>
  );
}
