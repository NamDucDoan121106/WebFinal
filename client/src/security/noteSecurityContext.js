import { createContext, useContext } from "react";

export const NoteSecurityContext = createContext(null);

export function useNoteSecurity() {
    const context = useContext(NoteSecurityContext);

    if (!context) throw new Error("useNoteSecurity must be used inside NoteSecurityProvider.");

    return context;
}
