# Sourced by the other scripts. WebAssembly output of Blood 0.0.19 needs Clang 19 (18 rejects it).
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PATH=$("$root/scripts/toolchain.sh"):$PATH
export PATH BLOOD_CC=${BLOOD_CC:-clang-19} BLOOD_WASM_LD=${BLOOD_WASM_LD:-$(command -v wasm-ld-19 || command -v wasm-ld)}
# The model check takes longer than the default 30 s on a slow or busy machine.
export BLOOD_TEST_TIMEOUT_MS=${BLOOD_TEST_TIMEOUT_MS:-300000}
# The packages in package.lock, checked against its hashes. Blood does not fetch them by itself.
# It keeps where they came from in the home folder, which may be another one than the last time.
[ -d "$root/.blood/pkgs" ] && [ -d "${XDG_CACHE_HOME:-$HOME/.cache}/blood/pkgs" ] || (cd "$root" && blood pkg fetch >&2)
