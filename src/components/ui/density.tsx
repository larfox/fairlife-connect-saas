import * as React from "react";

const DensityContext = React.createContext(false);

export const DensityProvider = ({ children }: { children: React.ReactNode }) => (
  <DensityContext.Provider value={true}>{children}</DensityContext.Provider>
);

export const useCompactDensity = () => React.useContext(DensityContext);
