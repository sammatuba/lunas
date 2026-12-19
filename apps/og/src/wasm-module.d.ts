// Wrangler esbuild binary imports: `?module` imports a WebAssembly.Module.
declare module '*?module' {
  const wasmModule: WebAssembly.Module
  export default wasmModule
}
