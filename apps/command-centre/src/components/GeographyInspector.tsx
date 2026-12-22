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
        <h2 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
          AP Geography Navigation
        </h2>
        <button
          type="button"
          onClick={onResetOverview}
          className="rounded border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-sky-900/60"
        >
          Reset AP Overview
        </button>
      </div>

      <div>
        <label htmlFor="admin-search" className="block text-[11px] text-slate-400">
          Search District / Mandal / Village
        </label>
        <input
          id="admin-search"
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search name or LGD code..."
          className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
        />
        {searchResults.length > 0 && (
          <ul className="mt-1 max-h-28 overflow-y-auto rounded border border-slate-800 bg-slate-900 text-xs">
            {searchResults.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between border-b border-slate-800/60 px-2 py-1 last:border-b-0"
              >
                <span className="text-slate-200">{r.name}</span>
                <span className="text-[10px] text-slate-400 uppercase">{r.level}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2 text-xs">
        <div>
          <label htmlFor="select-district" className="block text-[11px] text-slate-400">
            District
          </label>
          <select
            id="select-district"
            value={selectedDistrictId}
            onChange={(e) => onSelectDistrict(e.target.value)}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100"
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
          <label htmlFor="select-mandal" className="block text-[11px] text-slate-400">
            Mandal
          </label>
          <select
            id="select-mandal"
            value={selectedMandalId}
            disabled={!selectedDistrictId}
            onChange={(e) => onSelectMandal(e.target.value)}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100 disabled:opacity-50"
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
          <label htmlFor="select-village" className="block text-[11px] text-slate-400">
            Village
          </label>
          <select
            id="select-village"
            value={selectedVillageId}
            disabled={!selectedMandalId}
            onChange={(e) => onSelectVillage(e.target.value)}
            className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-slate-100 disabled:opacity-50"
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

      <div className="rounded border border-slate-800 bg-slate-900/70 p-2.5 text-xs">
        <h3 className="font-semibold text-slate-300">Geographical Inspector</h3>
        {selectedGeography ? (
          <dl className="mt-1.5 space-y-1 text-[11px]">
            <div className="flex justify-between">
              <dt className="text-slate-400">Name</dt>
              <dd className="text-slate-100">{selectedGeography.unit.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Level</dt>
              <dd className="text-slate-100 uppercase">{selectedGeography.level}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Parent</dt>
              <dd className="text-slate-100">{selectedGeography.parentName ?? 'Andhra Pradesh'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Area</dt>
              <dd className="text-slate-100">
                {selectedGeography.unit.area_sq_km != null
                  ? `${selectedGeography.unit.area_sq_km} sq km`
                  : 'Not yet loaded'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-400">Dataset Source</dt>
              <dd className="text-slate-100">
                {selectedGeography.unit.source_name ?? 'Official boundary not yet loaded'}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-1 text-[11px] text-slate-400">
            Andhra Pradesh State Overview. Official district/mandal/village boundary datasets have
            not yet been imported.
          </p>
        )}
      </div>
    </section>
  );
}
