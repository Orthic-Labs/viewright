import { FindMatch, FindOptions } from '@eigenpal/docx-editor-core/utils/findReplace';

/**
 * useFindReplace Hook
 *
 * React hook for managing find/replace dialog state.
 * Extracted from FindReplaceDialog.tsx.
 */

/**
 * Options for the useFindReplace hook
 */
interface FindReplaceOptions {
    /** Whether to show replace functionality initially */
    initialReplaceMode?: boolean;
    /** Callback when matches change */
    onMatchesChange?: (matches: FindMatch[]) => void;
    /** Callback when current match changes */
    onCurrentMatchChange?: (match: FindMatch | null, index: number) => void;
}
/**
 * State for the find/replace hook
 */
interface FindReplaceState {
    /** Whether the dialog is open */
    isOpen: boolean;
    /** Current search text */
    searchText: string;
    /** Current replace text */
    replaceText: string;
    /** Find options */
    options: FindOptions;
    /** All matches found */
    matches: FindMatch[];
    /** Current match index */
    currentIndex: number;
    /** Whether in replace mode */
    replaceMode: boolean;
}
/**
 * Return type for the useFindReplace hook
 */
interface UseFindReplaceReturn {
    /** Current state */
    state: FindReplaceState;
    /** Open the find dialog */
    openFind: (selectedText?: string) => void;
    /** Open the replace dialog */
    openReplace: (selectedText?: string) => void;
    /** Close the dialog */
    close: () => void;
    /** Toggle dialog visibility */
    toggle: () => void;
    /** Update search text */
    setSearchText: (text: string) => void;
    /** Update replace text */
    setReplaceText: (text: string) => void;
    /** Update find options */
    setOptions: (options: Partial<FindOptions>) => void;
    /** Set search results */
    setMatches: (matches: FindMatch[], currentIndex?: number) => void;
    /** Go to next match */
    goToNextMatch: () => number;
    /** Go to previous match */
    goToPreviousMatch: () => number;
    /** Go to a specific match by index */
    goToMatch: (index: number) => void;
    /** Get current match */
    getCurrentMatch: () => FindMatch | null;
    /** Check if has matches */
    hasMatches: () => boolean;
}
/**
 * Hook for managing find/replace dialog state
 */
declare function useFindReplace(hookOptions?: FindReplaceOptions): UseFindReplaceReturn;

export { type FindReplaceOptions as F, type UseFindReplaceReturn as U, type FindReplaceState as a, useFindReplace as u };
