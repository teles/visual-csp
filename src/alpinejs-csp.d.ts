// @alpinejs/csp ships without types; it exposes the same API as alpinejs.
declare module '@alpinejs/csp' {
  import type { Alpine } from 'alpinejs';
  const alpine: Alpine;
  export default alpine;
}

// @alpinejs/collapse ships without types; it is a plugin for Alpine.plugin().
declare module '@alpinejs/collapse' {
  import type { PluginCallback } from 'alpinejs';
  const collapse: PluginCallback;
  export default collapse;
}
