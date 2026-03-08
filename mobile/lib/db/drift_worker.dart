/// Web worker entry point for Drift's WASM-based SQLite.
///
/// Compile with:
///   dart compile js -O2 -o web/drift_worker.js lib/db/drift_worker.dart
import 'package:drift/wasm.dart';

void main() {
  WasmDatabase.workerMainForOpen();
}
