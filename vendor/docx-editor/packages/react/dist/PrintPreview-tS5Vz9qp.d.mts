import * as react_jsx_runtime from 'react/jsx-runtime';
import React__default, { CSSProperties, ReactNode } from 'react';
import { ParagraphAlignment, ColorValue, Style, Theme } from '@eigenpal/docx-editor-core/types/document';
import { FontOption } from '@eigenpal/docx-editor-core/utils/fontOptions';
import { ListState } from '@eigenpal/docx-editor-core/utils/listState';
import { c as TableAction } from './TableToolbar-BG42aJhy.mjs';

/**
 * Current formatting state of the selection
 */
interface SelectionFormatting {
    /** Whether selected text is bold */
    bold?: boolean;
    /** Whether selected text is italic */
    italic?: boolean;
    /** Whether selected text is underlined */
    underline?: boolean;
    /** Whether selected text has strikethrough */
    strike?: boolean;
    /** Whether selected text is superscript */
    superscript?: boolean;
    /** Whether selected text is subscript */
    subscript?: boolean;
    /** Font family of selected text */
    fontFamily?: string;
    /** Font size of selected text (in half-points) */
    fontSize?: number;
    /** Text color */
    color?: string;
    /** Highlight color */
    highlight?: string;
    /** Paragraph alignment */
    alignment?: ParagraphAlignment;
    /** List state of the current paragraph */
    listState?: ListState;
    /** Line spacing in twips (OOXML value, 240 = single spacing) */
    lineSpacing?: number;
    /** Paragraph style ID */
    styleId?: string;
    /** Paragraph left indentation in twips */
    indentLeft?: number;
    /** Whether the paragraph is RTL (bidi) */
    bidi?: boolean;
}
/**
 * Formatting action types
 */
type FormattingAction = 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript' | 'clearFormatting' | 'bulletList' | 'numberedList' | 'indent' | 'outdent' | 'insertLink' | 'setRtl' | 'setLtr' | {
    type: 'fontFamily';
    value: string;
} | {
    type: 'fontSize';
    value: number;
} | {
    type: 'textColor';
    value: ColorValue | string;
} | {
    type: 'highlightColor';
    value: string;
} | {
    type: 'alignment';
    value: ParagraphAlignment;
} | {
    type: 'lineSpacing';
    value: number;
} | {
    type: 'applyStyle';
    value: string;
};
/**
 * Props for the Toolbar (formatting rail) component
 */
interface ToolbarProps {
    /** Current formatting of the selection */
    currentFormatting?: SelectionFormatting;
    /** Callback when a formatting action is triggered */
    onFormat?: (action: FormattingAction) => void;
    /** Callback for undo action */
    onUndo?: () => void;
    /** Callback for redo action */
    onRedo?: () => void;
    /** Whether undo is available */
    canUndo?: boolean;
    /** Whether redo is available */
    canRedo?: boolean;
    /** Whether the toolbar is disabled */
    disabled?: boolean;
    /** Additional CSS class name */
    className?: string;
    /** Additional inline styles */
    style?: CSSProperties;
    /** Whether to enable keyboard shortcuts (default: true) */
    enableShortcuts?: boolean;
    /** Ref to the editor container for keyboard events */
    editorRef?: React__default.RefObject<HTMLElement>;
    /** Custom toolbar items to render at the end */
    children?: ReactNode;
    /** When true, renders with display:contents so children flow in the parent flex container */
    inline?: boolean;
    /** Whether to show font family picker (default: true) */
    showFontPicker?: boolean;
    /**
     * Custom list of fonts in the toolbar dropdown. When omitted, the built-in
     * 12-font default is used. Strings render in the "Other" group; pass
     * `FontOption[]` for category grouping and CSS fallback chains.
     * An empty array renders an empty (but enabled) dropdown.
     */
    fontFamilies?: ReadonlyArray<string | FontOption>;
    /** Whether to show font size picker (default: true) */
    showFontSizePicker?: boolean;
    /** Whether to show text color picker (default: true) */
    showTextColorPicker?: boolean;
    /** Whether to show highlight color picker (default: true) */
    showHighlightColorPicker?: boolean;
    /** Whether to show alignment buttons (default: true) */
    showAlignmentButtons?: boolean;
    /** Whether to show list buttons (default: true) */
    showListButtons?: boolean;
    /** Whether to show line spacing picker (default: true) */
    showLineSpacingPicker?: boolean;
    /** Whether to show style picker (default: true) */
    showStylePicker?: boolean;
    /** Document styles for the style picker */
    documentStyles?: Style[];
    /** Theme for the style picker / color picker theme matrix */
    theme?: Theme | null;
    /** Callback for print action. Set to enable the File > Print menu entry. */
    onPrint?: () => void;
    /** Callback to open/import a DOCX file (File → Open) */
    onOpen?: () => void;
    /** Callback to save/download the current DOCX (File → Save) */
    onSave?: () => void;
    /** Whether to show zoom control (default: true) */
    showZoomControl?: boolean;
    /** Current zoom level (1.0 = 100%) */
    zoom?: number;
    /** Callback when zoom changes */
    onZoomChange?: (zoom: number) => void;
    /** Callback to refocus the editor after toolbar interactions */
    onRefocusEditor?: () => void;
    /** Callback when a table should be inserted */
    onInsertTable?: (rows: number, columns: number) => void;
    /** Whether to show table insert button (default: true) */
    showTableInsert?: boolean;
    /** Callback when user wants to insert an image */
    onInsertImage?: () => void;
    /** Callback when user wants to insert a page break */
    onInsertPageBreak?: () => void;
    /** Callback when user wants to insert a table of contents */
    onInsertTOC?: () => void;
    /** Callback when user wants to insert a shape */
    onInsertShape?: (data: {
        shapeType: string;
        width: number;
        height: number;
        fillColor?: string;
        fillType?: string;
        outlineWidth?: number;
        outlineColor?: string;
    }) => void;
    /** Image context when an image is selected */
    imageContext?: {
        wrapType: string;
        displayMode: string;
        cssFloat: string | null;
    } | null;
    /** Callback when image wrap type changes */
    onImageWrapType?: (wrapType: string) => void;
    /** Callback for image transform (rotate/flip) */
    onImageTransform?: (action: 'rotateCW' | 'rotateCCW' | 'flipH' | 'flipV') => void;
    /** Callback to open image properties dialog (alt text + border) */
    onOpenImageProperties?: () => void;
    /** Callback to open page setup dialog */
    onPageSetup?: () => void;
    /** Table context when cursor is in a table */
    tableContext?: {
        isInTable: boolean;
        rowCount?: number;
        columnCount?: number;
        canSplitCell?: boolean;
        hasMultiCellSelection?: boolean;
        cellBorderColor?: ColorValue;
        cellBackgroundColor?: string;
    } | null;
    /** Callback when a table action is triggered */
    onTableAction?: (action: TableAction) => void;
}
/**
 * Props for individual toolbar buttons
 */
interface ToolbarButtonProps {
    /** Whether the button is in active/pressed state */
    active?: boolean;
    /** Whether the button is disabled */
    disabled?: boolean;
    /** Button title/tooltip */
    title?: string;
    /** Click handler */
    onClick?: () => void;
    /** Button content */
    children: ReactNode;
    /** Additional CSS class name */
    className?: string;
    /** ARIA label for accessibility */
    ariaLabel?: string;
}
/**
 * Props for toolbar button groups
 */
interface ToolbarGroupProps {
    /** Group label for accessibility */
    label?: string;
    /** Group content */
    children: ReactNode;
    /** Additional CSS class name */
    className?: string;
}
/**
 * Individual toolbar button with shadcn styling
 */
declare function ToolbarButton({ active, disabled, title, onClick, children, className, ariaLabel, }: ToolbarButtonProps): react_jsx_runtime.JSX.Element;
/**
 * Toolbar button group with modern styling
 */
declare function ToolbarGroup({ label, children, className }: ToolbarGroupProps): react_jsx_runtime.JSX.Element;
/**
 * Toolbar separator
 */
declare function ToolbarSeparator(): react_jsx_runtime.JSX.Element;
/**
 * Icon-based formatting toolbar — undo/redo, zoom, styles, fonts,
 * bold/italic/underline, colors, alignment, lists, table/image context, clear formatting.
 */
declare function Toolbar(explicitProps: ToolbarProps): react_jsx_runtime.JSX.Element;

/**
 * Print Utilities
 *
 * Provides print functionality with:
 * - Print button component for toolbar
 * - Print-specific CSS styles
 * - Browser print dialog trigger
 * - Page range utilities
 */

/**
 * Print options
 */
interface PrintOptions {
    /** Whether to include headers */
    includeHeaders?: boolean;
    /** Whether to include footers */
    includeFooters?: boolean;
    /** Whether to include page numbers */
    includePageNumbers?: boolean;
    /** Page range to print (null = all) */
    pageRange?: {
        start: number;
        end: number;
    } | null;
    /** Scale factor for printing (1.0 = 100%) */
    scale?: number;
    /** Whether to show background colors */
    printBackground?: boolean;
    /** Margins mode */
    margins?: 'default' | 'none' | 'minimum';
}
/**
 * PrintButton props
 */
interface PrintButtonProps {
    /** Callback when print is triggered */
    onPrint: () => void;
    /** Whether the button is disabled */
    disabled?: boolean;
    /** Button label */
    label?: string;
    /** Additional CSS class */
    className?: string;
    /** Additional inline styles */
    style?: CSSProperties;
    /** Show icon */
    showIcon?: boolean;
    /** Compact mode */
    compact?: boolean;
}
/**
 * PrintButton - Standalone print button for toolbar
 */
declare function PrintButton({ onPrint, disabled, label: labelProp, className, style, showIcon, compact, }: PrintButtonProps): React__default.ReactElement;
/**
 * PrintStyles - Injects print-specific CSS
 */
declare function PrintStyles(): React__default.ReactElement;
/**
 * Trigger browser print dialog for the current document
 */
declare function triggerPrint(): void;
/**
 * Create print-optimized document view in a new window
 */
declare function openPrintWindow(title: string | undefined, content: string): Window | null;
/**
 * Get default print options
 */
declare function getDefaultPrintOptions(): PrintOptions;
/**
 * Create page range from string (e.g., "1-5", "3", "1,3,5")
 */
declare function parsePageRange(input: string, maxPages: number): {
    start: number;
    end: number;
} | null;
/**
 * Format page range for display
 */
declare function formatPageRange(range: {
    start: number;
    end: number;
} | null, totalPages: number): string;
/**
 * Check if browser supports good print functionality
 */
declare function isPrintSupported(): boolean;

export { type FormattingAction as F, type PrintOptions as P, type SelectionFormatting as S, type ToolbarProps as T, Toolbar as a, PrintButton as b, type PrintButtonProps as c, PrintStyles as d, ToolbarButton as e, ToolbarGroup as f, ToolbarSeparator as g, formatPageRange as h, getDefaultPrintOptions as i, isPrintSupported as j, openPrintWindow as o, parsePageRange as p, triggerPrint as t };
