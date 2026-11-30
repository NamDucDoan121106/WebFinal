import { createContext, useContext } from "react";

export const NoteFiltersContext = createContext(null);

export function useNoteFilters() {
    const context = useContext(NoteFiltersContext);

    if (!context) throw new Error("useNoteFilters must be used inside NoteFiltersProvider.");

    return context;
}
