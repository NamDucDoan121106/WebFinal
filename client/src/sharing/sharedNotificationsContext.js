import { createContext, useContext } from "react";

export const SharedContext = createContext({ unseen: 0, clearUnseen: () => {} });

export function useSharedNotifications() {
    return useContext(SharedContext);
}
