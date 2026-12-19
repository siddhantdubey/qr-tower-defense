// Shared terser options. Build flags become compile-time constants (global_defs), so disabled features
// are removed as dead code. Targets: oneclick (the QR edition), purist (data: URI), full (everything).
export const TARGETS = {
  full: { SOUND: 1, FX: 1, DECO: 1, TINT: 1 },
  oneclick: { SOUND: 0, FX: 1, DECO: 1, TINT: 0 },
  purist: { SOUND: 0, FX: 1, DECO: 0, TINT: 0 },
};
export const flagsFromEnv = () => {
  const f = { ...TARGETS[process.env.TARGET || 'oneclick'] };
  for (const kv of (process.env.FLAGS || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); f[k] = +v; }
  return f;
};
export const terserOptsFor = flags => ({
  ecma: 2020, toplevel: true, module: false,
  compress: { passes: 5, unsafe: true, unsafe_arrows: true, unsafe_math: true, unsafe_methods: true,
    pure_getters: true, booleans_as_integers: true, hoist_funs: true, keep_fargs: false, drop_console: true,
    global_defs: flags },
  mangle: { toplevel: true },
  format: { ecma: 2020, wrap_func_args: false },
});
export const terserOpts = terserOptsFor(flagsFromEnv());
