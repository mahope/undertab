# Sourced by the other scripts. WebAssembly output of Blood needs Clang 19 (18 rejects it).
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PATH=$("$root/scripts/toolchain.sh"):$PATH
export PATH BLOOD_CC=${BLOOD_CC:-clang-19} BLOOD_WASM_LD=${BLOOD_WASM_LD:-$(command -v wasm-ld-19 || command -v wasm-ld)}
# The model check takes longer than the default 30 s on a slow or busy machine.
export BLOOD_TEST_TIMEOUT_MS=${BLOOD_TEST_TIMEOUT_MS:-300000}
# The packages in package.lock, checked against its hashes. Blood does not fetch them by itself. They are kept in
# its cache in the home folder, also those of other projects, so this asks every time. It takes no time when all are there.
(cd "$root" && blood pkg fetch >&2)
