// ==========================================
// MEMBER C - SEARCH + LABEL FILTER STATE FOR THE LAYOUT
// ==========================================
//
// Header search box and sidebar labels write here;
// Member B's notes page reads it:
//
//   const { keyword, labelIds } = useNoteFilters();
//   const { notes, loading, error, refresh } =
//       useNoteSearch({ keyword, labelIds });   // Member A hook

import { createContext, useContext, useMemo, useState } from "react";

const NoteFiltersContext = createContext(null);

export function NoteFiltersProvider({ children }) {
    const [keyword, setKeyword] = useState("");
    const [labelIds, setLabelIds] = useState([]);

    const value = useMemo(() => ({
        keyword,
        setKeyword,
        labelIds,
        setLabelIds,
        clearFilters: () => {
            setKeyword("");
            setLabelIds([]);
        }
    }), [keyword, labelIds]);

    return (
        <NoteFiltersContext.Provider value={value}>
            {children}
        </NoteFiltersContext.Provider>
    );
}

export function useNoteFilters() {
    const context = useContext(NoteFiltersContext);

    if (!context) throw new Error("useNoteFilters must be used inside NoteFiltersProvider.");

    return context;
}
