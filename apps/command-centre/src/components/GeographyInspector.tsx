import { Info, Layers, Search } from 'lucide-react';
import type { AdminLevel, AdminSearchResult, AdminUnitRecord } from '@trinetra/api-client';

export interface SelectedGeography {
  level: AdminLevel;
  unit: AdminUnitRecord;
  parentName?: string;
}

export interface GeographyInspectorProps {
  districts: AdminUnitRecord[];
  mandals: AdminUnitRecord[];
  villages: AdminUnitRecord[];
  selectedDistrictId: string;
  selectedMandalId: string;
  selectedVillageId: string;
  searchQuery: string;
  searchResults: AdminSearchResult[];
  selectedGeography: SelectedGeography | null;
  onSelectDistrict: (id: string) => void;
  onSelectMandal: (id: string) => void;
  onSelectVillage: (id: string) => void;
  onSearchChange: (q: string) => void;
  onResetOverview: () => void;
}

export function GeographyInspector({
  districts,
  mandals,
  villages,
  selectedDistrictId,
  selectedMandalId,
  selectedVillageId,
  searchQuery,
  searchResults,
  selectedGeography,
  onSelectDistrict,
  onSelectMandal,
  onSelectVillage,
  onSearchChange,
  onResetOverview,
}: GeographyInspectorProps) {
  return (
    <section aria-label="Andhra Pradesh Geography Navigation" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display flex items-center gap-2 text-[15px] font-bold text-[#111111]">
          <Layers className="h-4 w-4 text-[#FA500F]" />
          <span>AP Geography Navigation</span>
        </h2>
        <button
          type="button"
          onClick={onResetOverview}
          className="rounded border border-[#111111] bg-[#FFE47A] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#111111] transition hover:bg-[#FFD02F] hover:shadow-[2px_2px_0_#111111]"
        >
          Reset AP Overview
        </button>
      </div>

      <div>
        <label htmlFor="admin-search" className="block font-mono text-[11px] font-medium text-[#514F4B]">
          Search District / Mandal / Village
        </label>
        <div className="relative mt-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#514F4B]" />
          <input
            id="admin-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search name or LGD code..."
            className="w-full rounded-md border border-black/20 bg-[#FAF5EB] py-1.5 pr-2.5 pl-8 text-[12px] text-[#111111] placeholder:text-[#514F4B] focus:border-[#FA500F] focus:bg-white focus:outline-none"
          />
        </div>
        {searchResults.length > 0 && (
          <ul className="mt-1 max-h-28 overflow-y-auto rounded border border-slate-200 bg-white text-xs">
            {searchResults.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between border-b border-slate-200 px-2 py-1 last:border-b-0"
              >
                <span className="text-slate-800">{r.name}</span>
                <span className="text-[10px] text-slate-600 uppercase">{r.level}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2 text-xs">
        <div>
          <label htmlFor="select-district" className="block text-[11px] text-slate-600">
            District
          </label>
          <select
            id="select-district"
            value={selectedDistrictId}
            onChange={(e) => onSelectDistrict(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-slate-900"
          >
            <option value="">
              {districts.length === 0 ? 'No district boundaries loaded yet' : 'Select District'}
            </option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="select-mandal" className="block text-[11px] text-slate-600">
            Mandal
          </label>
          <select
            id="select-mandal"
            value={selectedMandalId}
            disabled={!selectedDistrictId}
            onChange={(e) => onSelectMandal(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-slate-900 disabled:opacity-50"
          >
            <option value="">
              {mandals.length === 0 ? 'No mandals loaded' : 'Select Mandal'}
            </option>
            {mandals.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="select-village" className="block text-[11px] text-slate-600">
            Village
          </label>
          <select
            id="select-village"
            value={selectedVillageId}
            disabled={!selectedMandalId}
            onChange={(e) => onSelectVillage(e.target.value)}
            className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5 text-slate-900 disabled:opacity-50"
          >
            <option value="">
              {villages.length === 0 ? 'No villages loaded' : 'Select Village'}
            </option>
            {villages.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-md border border-black/15 bg-[#F2EBD9] p-3 text-xs">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#FA500F]" />
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-[13px] font-bold text-[#111111]">Geographical Inspector</h3>
            {selectedGeography ? (
              <dl className="mt-1.5 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Name</dt>
                  <dd className="font-medium text-[#17243A]">{selectedGeography.unit.name}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Level</dt>
                  <dd className="font-medium text-[#17243A] uppercase">{selectedGeography.level}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Parent</dt>
                  <dd className="font-medium text-[#17243A]">{selectedGeography.parentName ?? 'Andhra Pradesh'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Area</dt>
                  <dd className="font-medium text-[#17243A]">
                    {selectedGeography.unit.area_sq_km != null
                      ? `${selectedGeography.unit.area_sq_km} sq km`
                      : 'Not yet loaded'}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#64748B]">Dataset Source</dt>
                  <dd className="font-medium text-[#17243A]">
                    {selectedGeography.unit.source_name ?? 'Official boundary not yet loaded'}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-1 text-[12px] leading-relaxed text-[#64748B]">
                Andhra Pradesh State Overview. Official district/mandal/village boundary datasets have
                not yet been imported.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
