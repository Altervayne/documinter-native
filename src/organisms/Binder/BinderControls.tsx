import { useState } from 'react'
import { Search, X, ArrowUp, ArrowDown, SlidersHorizontal, Square, CheckSquare, PencilLine, FolderOpen, CalendarPlus, ArrowDownAZ, GripVertical } from 'lucide-react'
import { SegmentedIconToggle, type SegmentedIconToggleOption } from '../../atoms/SegmentedIconToggle'
import { DOCUMENT_DATE_FIELDS } from '../../lib/binderSearch'
import type { DocumentSortBy, DocumentDateField, DateFilter } from '../../lib/binderSearch'
import { useLang } from '../../contexts/LangContext'
import { DateField } from '../../molecules/DateField'
import { dateDraftToFilter } from './searchFilters'
import type { DateFilterMode, DateFilterDraft, SearchScope } from './searchFilters'

interface BinderControlsProps {
   search:          string
   onSearchChange:  (value: string) => void
   sortBy:          DocumentSortBy
   onSortByChange:  (value: DocumentSortBy) => void
   sortDir:         'asc' | 'desc'
   onSortDirToggle: () => void
   dateFilters:            Record<DocumentDateField, DateFilterDraft>
   onDateFilterChange:     (field: DocumentDateField, next: DateFilterDraft) => void
   hasNeverOpened:         boolean
   onHasNeverOpenedToggle: () => void
   scope:                  SearchScope
   onScopeChange:          (scope: SearchScope) => void
   onClearFilters:         () => void
}

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
   return (
      <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full border border-border bg-control text-text text-xs">
         {label}
         <button
            type="button"
            aria-label="Remove filter"
            onClick={onRemove}
            className="rounded-full p-0.5 text-muted hover:text-text hover:bg-hover transition-colors cursor-pointer"
         >
            <X size={11} />
         </button>
      </span>
   )
}

/** One date field's constraint row: a mode picker plus the one or two date inputs that mode needs. */
function DateFilterRow({
   label, draft, modeLabels, fromLabel, toLabel, onChange,
}: {
   label:      string
   draft:      DateFilterDraft
   modeLabels: Record<DateFilterMode, string>
   fromLabel:  string
   toLabel:    string
   onChange:   (next: DateFilterDraft) => void
}) {
   const showFrom = draft.mode === 'after' || draft.mode === 'between'
   const showTo   = draft.mode === 'before' || draft.mode === 'between'

   return (
      <div className="flex items-center gap-2 flex-wrap">
         <span className="w-16 shrink-0 text-xs text-muted">{label}</span>
         <SegmentedIconToggle<DateFilterMode>
            ariaLabel={label}
            value={draft.mode}
            onChange={mode => onChange({ ...draft, mode })}
            options={[
               { value: 'after',   label: modeLabels.after },
               { value: 'before',  label: modeLabels.before },
               { value: 'between', label: modeLabels.between },
            ]}
         />
         {showFrom && (
            <DateField
               value={draft.from === '' ? null : draft.from}
               allowEmpty
               liveCommit
               ariaLabel={fromLabel}
               onCommit={from => onChange({ ...draft, from: from ?? '' })}
               className="w-32"
            />
         )}
         {draft.mode === 'between' && <span className="text-xs text-muted">-</span>}
         {showTo && (
            <DateField
               value={draft.to === '' ? null : draft.to}
               allowEmpty
               liveCommit
               ariaLabel={toLabel}
               onCommit={to => onChange({ ...draft, to: to ?? '' })}
               className="w-32"
            />
         )}
      </div>
   )
}

/** Chip text for a date bound: "Updated >= x", "Updated <= y", or "Updated x - y". */
function dateChipLabel(fieldLabel: string, bounds: DateFilter): string {
   if (bounds.from && bounds.to) return `${fieldLabel} ${bounds.from} - ${bounds.to}`
   if (bounds.from)              return `${fieldLabel} ≥ ${bounds.from}`
   return `${fieldLabel} ≤ ${bounds.to}`
}

/**
 * Search + sort bar above the document grid. The "Filters" toggle reveals an advanced panel whose
 * active criteria show as dismissable chips. All state lives in the binder session, not persisted.
 */
export function BinderControls({
   search, onSearchChange, sortBy, onSortByChange, sortDir, onSortDirToggle,
   dateFilters, onDateFilterChange,
   hasNeverOpened, onHasNeverOpenedToggle, scope, onScopeChange, onClearFilters,
}: BinderControlsProps) {
   const { t } = useLang()
   const [isPanelOpen, setIsPanelOpen] = useState(false)

   const isManual = sortBy === 'manual'

   const sortOptions: SegmentedIconToggleOption<DocumentSortBy>[] = [
      { value: 'updatedAt',    label: t.binderSortUpdated, icon: <PencilLine size={14} /> },
      { value: 'lastOpenedAt', label: t.binderSortOpened,  icon: <FolderOpen size={14} /> },
      { value: 'createdAt',    label: t.binderSortCreated, icon: <CalendarPlus size={14} /> },
      { value: 'title',        label: t.binderSortTitle,   icon: <ArrowDownAZ size={14} /> },
      { value: 'manual',       label: t.binderSortManual,  icon: <GripVertical size={14} /> },
   ]

   const dateFieldLabels: Record<DocumentDateField, string> = {
      updatedAt:    t.binderDateUpdated,
      createdAt:    t.binderDateCreated,
      lastOpenedAt: t.binderDateOpened,
   }
   const modeLabels: Record<DateFilterMode, string> = {
      after:   t.binderDateAfter,
      before:  t.binderDateBefore,
      between: t.binderDateBetween,
   }

   // =======================================================
   //  Active-criteria bookkeeping (drives the badge + chips)
   // =======================================================
   const activeDateFields = DOCUMENT_DATE_FIELDS
      .map(field => ({ field, bounds: dateDraftToFilter(dateFilters[field]) }))
      .filter((entry): entry is { field: DocumentDateField; bounds: DateFilter } => entry.bounds !== undefined)

   const scopeActive = scope === 'current'
   const activeCount = activeDateFields.length + (hasNeverOpened ? 1 : 0) + (scopeActive ? 1 : 0)

   const scopeButtonClass = (value: SearchScope) =>
      `px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
         scope === value ? 'bg-raised text-text shadow-[inset_0_0_0_1px_var(--color-accent-fill)]' : 'text-muted hover:text-text hover:bg-hover'
      }`

   return (
      <div className="flex flex-col gap-2.5">
         <div className="flex items-center gap-2 flex-wrap">
            <div className="relative flex-1 min-w-48 max-w-md">
               <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
               <input
                  type="text"
                  value={search}
                  onChange={event => onSearchChange(event.target.value)}
                  // Esc clears the search first; a second one leaves the Main menu.
                  onKeyDown={event => { if (event.key === 'Escape' && search !== '') onSearchChange('') }}
                  placeholder={t.binderSearchPlaceholder}
                  className="w-full bg-control border border-border rounded-md pl-8 pr-8 py-1.5 text-sm text-text outline-none focus:border-accent-fill transition-colors placeholder:text-faint"
               />
               {search && (
                  <button
                     type="button"
                     aria-label="Clear search"
                     onClick={() => onSearchChange('')}
                     className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-text cursor-pointer"
                  >
                     <X size={14} />
                  </button>
               )}
            </div>

            {/* Shows the active advanced-criteria count even while collapsed. */}
            <button
               type="button"
               onClick={() => setIsPanelOpen(open => !open)}
               aria-expanded={isPanelOpen}
               className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-sm transition-colors cursor-pointer ${
                  isPanelOpen || activeCount > 0
                     ? 'border-accent-fill text-text bg-raised'
                     : 'border-border text-muted hover:text-text hover:bg-hover'
               }`}
            >
               <SlidersHorizontal size={14} />
               {t.binderFilters}
               {activeCount > 0 && (
                  <span className="ml-0.5 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-accent-fill text-on-accent text-[10px] font-semibold leading-none">
                     {activeCount}
                  </span>
               )}
            </button>

            <SegmentedIconToggle<DocumentSortBy>
               ariaLabel={t.binderSortBy}
               value={sortBy}
               onChange={onSortByChange}
               options={sortOptions}
            />

            <button
               type="button"
               onClick={onSortDirToggle}
               disabled={isManual}
               aria-label="Toggle sort direction"
               className="p-1.5 rounded-md border border-border text-muted hover:text-text hover:bg-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
               {sortDir === 'asc' ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
            </button>
         </div>

         {isPanelOpen && (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-control p-3">
               <div className="flex items-center gap-2 flex-wrap">
                  <span className="w-16 shrink-0 text-xs text-muted">{t.binderSearchScope}</span>
                  <div className="flex rounded-md border border-border overflow-hidden w-fit">
                     <button type="button" onClick={() => onScopeChange('global')}  className={scopeButtonClass('global')}>{t.binderScopeGlobal}</button>
                     <button type="button" onClick={() => onScopeChange('current')} className={scopeButtonClass('current')}>{t.binderScopeCurrent}</button>
                  </div>
               </div>

               <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
                  <span className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted">{t.binderDatesHeading}</span>
               {DOCUMENT_DATE_FIELDS.map(field => (
                  <DateFilterRow
                     key={field}
                     label={dateFieldLabels[field]}
                     draft={dateFilters[field]}
                     modeLabels={modeLabels}
                     fromLabel={`${dateFieldLabels[field]} ${t.binderFilterFrom}`}
                     toLabel={`${dateFieldLabels[field]} ${t.binderFilterTo}`}
                     onChange={next => onDateFilterChange(field, next)}
                  />
               ))}
               </div>

               <button
                  type="button"
                  onClick={onHasNeverOpenedToggle}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer w-fit ${
                     hasNeverOpened
                        ? 'border-accent-fill/50 bg-accent-fill/14 text-accent-text'
                        : 'border-border text-muted hover:text-text hover:bg-hover'
                  }`}
               >
                  {hasNeverOpened ? <CheckSquare size={14} /> : <Square size={14} />}
                  {t.binderNeverOpened}
               </button>
            </div>
         )}

         {activeCount > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
               {scopeActive && (
                  <FilterChip label={t.binderScopeCurrentChip} onRemove={() => onScopeChange('global')} />
               )}
               {activeDateFields.map(({ field, bounds }) => (
                  <FilterChip
                     key={field}
                     label={dateChipLabel(dateFieldLabels[field], bounds)}
                     onRemove={() => onDateFilterChange(field, { ...dateFilters[field], from: '', to: '' })}
                  />
               ))}
               {hasNeverOpened && (
                  <FilterChip label={t.binderNeverOpened} onRemove={onHasNeverOpenedToggle} />
               )}
               {activeCount >= 2 && (
                  <button
                     type="button"
                     onClick={onClearFilters}
                     className="text-xs text-muted hover:text-text underline-offset-2 hover:underline cursor-pointer"
                  >
                     {t.binderClearFilters}
                  </button>
               )}
            </div>
         )}
      </div>
   )
}
