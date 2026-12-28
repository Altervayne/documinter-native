import { X, ArrowUp, ArrowDown, SlidersHorizontal, Square, CheckSquare, PencilLine, FolderOpen, CalendarPlus, ArrowDownAZ, GripVertical, LayoutGrid, List } from 'lucide-react'
import { SegmentedIconToggle } from '../../atoms/SegmentedIconToggle'
import { CountDigits } from '../../atoms/CountDigits'
import { DOCUMENT_DATE_FIELDS } from '../../lib/binderSearch'
import type { BinderViewMode } from '../../lib/appSettings'
import type { DocumentSortBy, DocumentDateField, DateFilter } from '../../lib/binderSearch'
import { useLang } from '../../contexts/LangContext'
import { DateField } from '../../molecules/DateField'
import { SelectMenu, type SelectMenuOption } from '../../molecules/SelectMenu'
import { StripSearch } from '../MainMenu/SectionParts'
import { countActiveCriteria, dateDraftToFilter } from './searchFilters'
import type { BinderFilterState, DateFilterMode, DateFilterDraft, SearchScope } from './searchFilters'

// ##########
// # TYPES  #
// ##########

// ###########
// # STRIP   #
// ###########

interface BinderStripControlsProps {
   search:           string
   onSearchChange:   (value: string) => void
   sortBy:           DocumentSortBy
   onSortByChange:   (value: DocumentSortBy) => void
   sortDir:          'asc' | 'desc'
   onSortDirToggle:  () => void
   viewMode:         BinderViewMode
   onViewModeChange: (mode: BinderViewMode) => void
   filtersOpen:      boolean
   onFiltersToggle:  () => void
   /** The number of active advanced criteria, shown on the Filters button even while the panel is closed. */
   activeCount:      number
}

/**
 * What the Binder's white strip holds: the search field, the sort (a menu and its direction), the Filters button and
 * the cards / list switch. The advanced panel opens under the strip (BinderFilters), because a 46 px strip has no
 * room for it. State lives in the Binder session, not persisted, except the view mode.
 */
export function BinderStripControls({
   search, onSearchChange, sortBy, onSortByChange, sortDir, onSortDirToggle, viewMode, onViewModeChange,
   filtersOpen, onFiltersToggle, activeCount,
}: BinderStripControlsProps) {
   const { t } = useLang()
   const isManual = sortBy === 'manual'

   const sortOptions: SelectMenuOption<DocumentSortBy>[] = [
      { value: 'updatedAt',    label: t.binderSortUpdated, icon: <PencilLine size={13} /> },
      { value: 'lastOpenedAt', label: t.binderSortOpened,  icon: <FolderOpen size={13} /> },
      { value: 'createdAt',    label: t.binderSortCreated, icon: <CalendarPlus size={13} /> },
      { value: 'title',        label: t.binderSortTitle,   icon: <ArrowDownAZ size={13} /> },
      { value: 'manual',       label: t.binderSortManual,  icon: <GripVertical size={13} /> },
   ]

   return (
      <>
         <StripSearch value={search} onChange={onSearchChange} placeholder={t.binderSearchPlaceholder} />

         <span className="flex-1" />

         <span className="shrink-0">{t.binderSortBy}</span>
         <div className="w-[150px] shrink-0">
            <SelectMenu<DocumentSortBy>
               ariaLabel={t.binderSortBy}
               value={sortBy}
               onChange={onSortByChange}
               options={sortOptions}
               className="h-7 w-full rounded-md border border-transparent bg-transparent pl-2 pr-7 text-[12.5px] font-medium text-text hover:bg-hover focus-visible:border-accent-fill"
            />
         </div>

         <button
            type="button"
            onClick={onSortDirToggle}
            disabled={isManual}
            aria-label="Toggle sort direction"
            className="shrink-0 grid h-7 w-7 place-items-center rounded-md text-muted hover:text-text hover:bg-hover transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
         >
            {sortDir === 'asc' ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
         </button>

         <button
            type="button"
            onClick={onFiltersToggle}
            aria-expanded={filtersOpen}
            className={`shrink-0 flex h-7 items-center gap-1.5 rounded-md border px-2 text-[12.5px] transition-colors cursor-pointer ${
               filtersOpen || activeCount > 0 ? 'border-accent-fill/50 bg-accent-fill/14 text-accent-text' : 'border-transparent text-muted hover:text-text hover:bg-hover'
            }`}
         >
            <SlidersHorizontal size={13} />
            {t.binderFilters}
            {activeCount > 0 && (
               <span className="inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full bg-accent-fill text-on-accent text-[10px] font-semibold leading-none">
                  <CountDigits value={activeCount} fontSize={10} />
               </span>
            )}
         </button>

         <SegmentedIconToggle<BinderViewMode>
            ariaLabel={t.binderViewLabel}
            value={viewMode}
            onChange={onViewModeChange}
            iconOnly
            options={[
               { value: 'cards', label: t.binderViewCards, icon: <LayoutGrid size={14} /> },
               { value: 'list',  label: t.binderViewList,  icon: <List size={14} /> },
            ]}
         />
      </>
   )
}

// ##########
// # PANEL  #
// ##########

function FilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
   return (
      <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full border border-border bg-raised text-text text-xs">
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

interface BinderFiltersProps extends BinderFilterState {
   open:                   boolean
   onDateFilterChange:     (field: DocumentDateField, next: DateFilterDraft) => void
   onHasNeverOpenedToggle: () => void
   onScopeChange:          (scope: SearchScope) => void
   onClearFilters:         () => void
}

/**
 * The advanced criteria under the strip: the panel the Filters button opens (search scope, one row per date field,
 * "never opened"), and, even while it is closed, the active criteria as dismissable chips.
 */
export function BinderFilters({
   open, dateFilters, onDateFilterChange, hasNeverOpened, onHasNeverOpenedToggle, scope, onScopeChange, onClearFilters,
}: BinderFiltersProps) {
   const { t } = useLang()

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

   const activeDateFields = DOCUMENT_DATE_FIELDS
      .map(field => ({ field, bounds: dateDraftToFilter(dateFilters[field]) }))
      .filter((entry): entry is { field: DocumentDateField; bounds: DateFilter } => entry.bounds !== undefined)

   const scopeActive = scope === 'current'
   const activeCount = countActiveCriteria({ dateFilters, hasNeverOpened, scope })
   if (!open && activeCount === 0) return null

   const scopeButtonClass = (value: SearchScope) =>
      `px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
         scope === value ? 'bg-raised text-text shadow-[inset_0_0_0_1px_var(--color-accent-fill)]' : 'bg-raised text-muted hover:text-text hover:bg-hover'
      }`

   return (
      <div data-binder-filters="" className="flex shrink-0 flex-col gap-2.5 border-b border-border bg-panel-head px-6 py-3">
         {open && (
            <div className="flex flex-col gap-3 rounded-md border border-border bg-panel p-3">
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
