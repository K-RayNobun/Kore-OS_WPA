/// <reference types="vite/client" />

// Vite side-effect imports (CSS etc.) — declares the module shape so tsc
// --noEmit passes in environments without vite/client types installed.
declare module '*.css';
