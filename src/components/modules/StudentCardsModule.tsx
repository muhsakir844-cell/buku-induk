import React, { useEffect, useState } from 'react';
import { Printer, QrCode, FlipHorizontal2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { DEFAULT_FEMALE_PHOTO, DEFAULT_LOGO, DEFAULT_MALE_PHOTO, formatDateID } from '../../lib/format';
import type { AcademicYear, Rombel, SchoolProfile, StudentFull } from '../../types';
import { useToast } from '../ui/ToastProvider';

type CardTemplate = 'navy-classic' | 'emerald-modern' | 'minimal-white';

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
  const [template, setTemplate] = useState<CardTemplate>('navy-classic');
  const [showBack, setShowBack] = useState(false);
  const [perPageCols, setPerPageCols] = useState<1 | 2>(2);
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
        bg: 'bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#0F2540] text-white',
        strip: 'bg-amber-300/90 text-[#0F2540]',
        sub: 'text-emerald-100/90',
        border: 'border-emerald-700',
      };
    }
    if (tpl === 'minimal-white') {
      return {
        bg: 'bg-white text-[#0F2540]',
        strip: 'bg-[#0F2540] text-white',
        sub: 'text-slate-600',
        border: 'border-slate-300',
      };
    }
    return {
      bg: 'bg-gradient-to-br from-[#0A1A2F] via-[#0F2540] to-[#173358] text-white',
      strip: 'bg-emerald-600 text-white',
      sub: 'text-slate-200/90',
      border: 'border-[#1E4270]',
    };
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F2540]">Cetak Kartu Pelajar QR Code</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Standar ID Card resmi dengan QR Code identitas digital, logo lembaga, dan mode cetak bolak-balik.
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
            <span>Cetak / Unduh PDF</span>
          </button>
        </div>
      </div>

      {/* Controls */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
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
          <label className="block text-xs font-semibold text-slate-700 mb-1">Desain Kartu</label>
          <select value={template} onChange={(e) => setTemplate(e.target.value as CardTemplate)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="navy-classic">Navy Classic</option>
            <option value="emerald-modern">Emerald Modern</option>
            <option value="minimal-white">Minimal Putih</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Tata Letak Halaman</label>
          <select value={String(perPageCols)} onChange={(e) => setPerPageCols(Number(e.target.value) as 1 | 2)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
            <option value="2">2 Kartu per Baris</option>
            <option value="1">1 Kartu per Baris</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowBack((v) => !v)}
          className={`px-3 py-2 text-xs font-semibold rounded-lg border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            showBack ? 'bg-[#0F2540] text-white border-[#0F2540]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          <FlipHorizontal2 className="w-4 h-4" />
          <span>{showBack ? 'Sisi Belakang' : 'Sisi Depan'}</span>
        </button>
      </div>

      {/* Cards Preview / Print Sheet */}
      <div className={`grid gap-6 ${perPageCols === 2 ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1 max-w-md mx-auto'}`}>
        {cardsToShow.map((st) => {
          const th = themeClasses(template);
          const qrInfo = qrMap[st.id];
          return (
            <div key={st.id} className="print-break-inside-avoid flex justify-center">
              {!showBack ? (
                /* FRONT SIDE — Standard CR80 ratio (approx 85.6 x 54 mm) */
                <div className={`w-full max-w-[420px] min-h-[268px] aspect-[1.586/1] rounded-xl border ${th.border} ${th.bg} shadow-md overflow-hidden flex flex-col justify-between p-3.5 relative`}>
                  {/* Header strip */}
                  <div className="flex items-center gap-2.5 border-b border-current/15 pb-1.5 shrink-0">
                    <div className="w-8 h-8 rounded-lg bg-white p-0.5 shrink-0">
                      <img src={school?.logo_url || DEFAULT_LOGO} alt="Logo" className="w-full h-full object-contain" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold tracking-wide leading-tight truncate">{school?.name || 'MTs Negeri 1 Nusantara'}</p>
                      <p className={`text-[8.5px] leading-tight truncate ${th.sub}`}>
                        Kartu Tanda Pelajar · NPSN {school?.npsn || '-'} · TA {activeYear?.year_name || '2025/2026'}
                      </p>
                    </div>
                  </div>

                  {/* Main Body: Photo + Info + QR */}
                  <div className="flex items-start gap-2.5 pt-2">
                    <img
                      src={st.photo_url || (st.gender === 'L' ? DEFAULT_MALE_PHOTO : DEFAULT_FEMALE_PHOTO)}
                      alt={st.full_name}
                      referrerPolicy="no-referrer"
                      className="w-[62px] h-[80px] object-cover rounded-lg border-2 border-white/85 shrink-0 bg-slate-200"
                    />
                    <div className="flex-1 min-w-0 text-[9.5px] leading-snug space-y-0.5">
                      <p className="text-[12.5px] font-bold leading-tight truncate">{st.full_name}</p>
                      <div className="grid grid-cols-12 gap-x-1">
                        <span className={`col-span-4 ${th.sub}`}>NIS/NISN</span>
                        <span className="col-span-8 font-mono font-semibold tabular-nums truncate">{st.nis}/{st.nisn || '-'}</span>
                        <span className={`col-span-4 ${th.sub}`}>Kelas</span>
                        <span className="col-span-8 font-semibold truncate">{st.rombel_name || '-'}</span>
                        <span className={`col-span-4 ${th.sub}`}>TTL</span>
                        <span className="col-span-8 truncate">{st.birth_place || '-'}, {formatDateID(st.birth_date)}</span>
                        <span className={`col-span-4 ${th.sub}`}>Alamat</span>
                        <span className="col-span-8 line-clamp-1">{st.address?.village || '-'}, {st.address?.district || '-'}</span>
                      </div>
                    </div>
                    <div className="w-[56px] shrink-0 flex flex-col items-center gap-0.5">
                      <div className="w-14 h-14 bg-white rounded-md p-0.5 flex items-center justify-center">
                        {qrInfo?.qr ? (
                          <img src={qrInfo.qr} alt="QR Identitas" className="w-full h-full object-contain" />
                        ) : (
                          <QrCode className="w-7 h-7 text-[#0F2540]" />
                        )}
                      </div>
                      <span className={`text-[6.5px] font-mono ${th.sub}`}>QR Absen</span>
                    </div>
                  </div>

                  {/* Signature & Stamp Section — positioned cleanly inside the card above footer */}
                  <div className="flex items-end justify-between gap-2 py-1.5 mt-auto">
                    <div className={`text-[8px] leading-tight ${th.sub} pb-0.5`}>
                      <p className="font-semibold">Berlaku selama menjadi</p>
                      <p>peserta didik aktif</p>
                    </div>
                    <div className="bg-white/95 text-[#0F2540] rounded-lg px-2.5 py-1 text-center shadow-sm min-w-[138px] max-w-[168px]">
                      <p className="text-[7px] text-slate-600 leading-none truncate">
                        {school?.principal_signature_text || 'Kepala Sekolah/Madrasah'},
                      </p>
                      <div className="relative h-8 w-28 mx-auto flex items-center justify-center my-0.5">
                        {school?.school_stamp_url && (
                          <img
                            src={school.school_stamp_url}
                            alt="Stempel Madrasah"
                            className="h-9 w-9 object-contain opacity-85 mix-blend-multiply absolute left-1 -top-0.5 pointer-events-none"
                          />
                        )}
                        {school?.principal_signature_url && (
                          <img
                            src={school.principal_signature_url}
                            alt="Tanda Tangan Kepala"
                            className="max-h-8 max-w-[88px] object-contain mix-blend-multiply relative z-10"
                          />
                        )}
                      </div>
                      <p className="text-[8px] font-bold underline leading-tight truncate">
                        {school?.principal_name || 'Kepala Sekolah'}
                      </p>
                      {school?.principal_nip && (
                        <p className="text-[6.5px] font-mono text-slate-500 leading-none truncate">
                          NIP. {school.principal_nip}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Footer bar — clean card metadata only (no principal name here) */}
                  <div className={`-mx-3.5 -mb-3.5 px-3.5 py-1 text-[8.5px] font-semibold flex items-center justify-between shrink-0 ${th.strip}`}>
                    <span className="font-mono">{qrInfo?.card_number || `KP-${st.nis}`}</span>
                    <span className="truncate max-w-[60%]">{school?.city || `TA ${activeYear?.year_name || '2025/2026'}`}</span>
                  </div>
                </div>
              ) : (
                /* BACK SIDE */
                <div className={`w-full max-w-[420px] min-h-[268px] aspect-[1.586/1] rounded-xl border ${th.border} bg-white text-[#0F2540] shadow-md overflow-hidden flex flex-col justify-between p-4`}>
                  <div>
                    <p className="text-xs font-bold border-b border-slate-200 pb-1.5">Ketentuan Penggunaan Kartu Pelajar</p>
                    <ol className="text-[9.5px] text-slate-600 list-decimal pl-4 mt-2 space-y-1 leading-relaxed">
                      <li>Kartu ini merupakan identitas resmi peserta didik {school?.name}.</li>
                      <li>Wajib dibawa selama berada di lingkungan sekolah/madrasah.</li>
                      <li>Apabila kartu hilang atau rusak, segera laporkan ke bagian Tata Usaha.</li>
                      <li>Dilarang memindahtangankan atau menyalahgunakan kartu ini.</li>
                    </ol>
                  </div>
                  <div className="flex items-end justify-between text-[9px] pt-2 border-t border-slate-100">
                    <div className="text-slate-500 max-w-[52%] leading-snug">
                      <p className="font-semibold text-[#0F2540]">{school?.name}</p>
                      <p className="line-clamp-2">{school?.address}, {school?.city}</p>
                      <p>Telp: {school?.phone}</p>
                    </div>
                    <div className="text-center min-w-[140px]">
                      <p className="text-[8px] text-slate-600">{school?.principal_signature_text || 'Kepala Sekolah/Madrasah'},</p>
                      <div className="relative h-12 w-32 mx-auto flex items-center justify-center">
                        {school?.school_stamp_url && (
                          <img
                            src={school.school_stamp_url}
                            alt="Stempel Madrasah"
                            className="h-12 w-12 object-contain opacity-85 mix-blend-multiply absolute left-1 top-0 pointer-events-none"
                          />
                        )}
                        {school?.principal_signature_url && (
                          <img
                            src={school.principal_signature_url}
                            alt="Tanda Tangan Kepala"
                            className="max-h-11 max-w-[100px] object-contain mix-blend-multiply relative z-10"
                          />
                        )}
                      </div>
                      <p className="font-bold underline leading-tight">{school?.principal_name}</p>
                      <p className="font-mono text-[7.5px] text-slate-500">NIP. {school?.principal_nip || '-'}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
