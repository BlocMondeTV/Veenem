/// <reference types="vite/client" />

declare module "*?worker&url" {
  const src: string;
  export default src;
}

declare const __VEENEM_VERSION__: string;
declare const __VEENEM_DISPLAY_VERSION__: string;
declare const __VEENEM_BUILD_ID__: string;
declare const __VEENEM_RELEASE_DATE__: string;

