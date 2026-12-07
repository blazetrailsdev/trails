/**
 * ruby-compat's `Kernel#load` (`rb_f_load`, vendor/ruby/v3.3.11/load.c:903),
 * which is a call to Ruby's `load`, and `rbProcCall`, Ruby's
 * `callable.call(*args)` (`rb_proc_call`, vendor/ruby/v3.3.11/proc.c:990),
 * which is a call to Ruby's `call`, `rbFSystem`, Ruby's `system`, and
 * `rbAryInitialize`, Ruby's `Array.new(size, val)` (`rb_ary_initialize`,
 * vendor/ruby/v3.3.11/array.c:1085).
 */
export const KERNEL_CALLEES = new Map([
  ["rbFLoad", "load"],
  ["rbProcCall", "call"],
  ["rbFSystem", "system"],
  ["rbAryInitialize", "constructor"],
]);
