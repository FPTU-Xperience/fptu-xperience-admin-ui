import { createContext, useContext } from 'react';

export const EmbeddedPageContext = createContext(false);
export const useEmbeddedPage = () => useContext(EmbeddedPageContext);
